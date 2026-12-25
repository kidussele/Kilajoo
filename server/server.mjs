import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { URL } from 'node:url';
import { createDbAdapter, ensureUserAndDefaultsAsync } from './dbClient.mjs';
import { createRateLimiter, generateCredentials, verifyEaSignature } from './security.mjs';
import { processMt5Event, calculatePips, calculateRMultiple } from './tradeProcessor.mjs';
import { computeAnalytics, evaluatePropFirmProgress } from './analyticsEngine.mjs';
import { seedDemoEnvironment } from './demoSeed.mjs';

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readRawBody(req, maxBytes = 1024 * 1024) {
  // Vercel may pre-parse req.body; handle both raw stream and pre-parsed body
  if (typeof req.rawBody === 'string') return Promise.resolve(req.rawBody);
  if (req.body !== undefined && req.readableEnded) {
    return Promise.resolve(typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function getUserId(req) {
  const raw = req.headers['x-user-id'];
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw.trim().slice(0, 128);
  }
  return null;
}

async function logAudit(db, { userId, action, resourceType, resourceId = null, details = null, ip = null }) {
  await db.run(
    'INSERT INTO audit_logs (user_id, action, resource_type, resource_id, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [userId, action, resourceType, resourceId, details, ip, new Date().toISOString()]
  );
}

export async function handleApiRequest(req, res, db, rateLimit) {
  const ip =
    (typeof req.headers['x-forwarded-for'] === 'string' && req.headers['x-forwarded-for'].split(',')[0].trim()) ||
    req.socket?.remoteAddress ||
    'unknown';

  if (rateLimit && !rateLimit(ip)) {
    return sendJson(res, 429, { error: 'Rate limit exceeded. Try again shortly.' });
  }

  const url = new URL(req.url || '/', 'http://localhost');
  const pathname = url.pathname;
  const method = (req.method || 'GET').toUpperCase();

  try {
    // Health check
    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, {
        status: 'ok',
        service: 'kilajo-api',
        database: db.isPostgres ? 'postgres' : db.isTurso ? 'turso' : 'sqlite',
        timestamp: new Date().toISOString(),
      });
    }

    // Serve built frontend (dist/) for non-API GET requests when running standalone server
    if (method === 'GET' && !pathname.startsWith('/api/')) {
      const distDir = path.resolve(process.cwd(), 'dist');
      const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      let filePath = path.join(distDir, safeRel);
      if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      if (fs.existsSync(filePath)) {
        const ext = path.extname(filePath).toLowerCase();
        const mimeTypes = {
          '.html': 'text/html; charset=utf-8',
          '.js': 'application/javascript; charset=utf-8',
          '.css': 'text/css; charset=utf-8',
          '.png': 'image/png',
          '.svg': 'image/svg+xml',
          '.json': 'application/json; charset=utf-8',
        };
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream' });
        return fs.createReadStream(filePath).pipe(res);
      }
    }

    const rawBody = ['POST', 'PUT', 'PATCH'].includes(method) ? await readRawBody(req) : '';
    let body = {};
    if (rawBody) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body' });
      }
    }

    // =========================================================================
    // MT5 EXPERT ADVISOR ENDPOINTS (Per-Account Token + HMAC Signature Auth)
    // =========================================================================
    if (pathname.startsWith('/api/mt5/')) {
      const accountId = String(req.headers['x-kilajo-account'] || '');
      const tokenHeader = String(req.headers['x-kilajo-token'] || '');
      const timestampHeader = String(req.headers['x-kilajo-timestamp'] || '');
      const nonceHeader = String(req.headers['x-kilajo-nonce'] || '');
      const signatureHeader = String(req.headers['x-kilajo-signature'] || '');

      const authResult = await verifyEaSignature({
        db,
        accountId,
        tokenHeader,
        timestampHeader,
        nonceHeader,
        signatureHeader,
        rawBody,
      });

      if (!authResult.ok) {
        return sendJson(res, authResult.status, { error: authResult.error });
      }

      const account = await db.get('SELECT * FROM trading_accounts WHERE id = ?', [accountId]);
      if (!account) {
        return sendJson(res, 404, { error: 'Trading account not found' });
      }

      if (body.accountNumber != null && String(body.accountNumber).trim() !== '') {
        const incomingAccNum = String(body.accountNumber).trim();
        if (incomingAccNum !== String(account.account_number).trim()) {
          const msg = `Account mismatch: MT5 is logged into #${incomingAccNum}, but credentials belong to #${account.account_number}.`;
          await db.run(
            'INSERT INTO mt5_sync_logs (account_id, event_type, status, message, deals_processed, created_at) VALUES (?, ?, ?, ?, 0, ?)',
            [account.id, 'auth_guard', 'error', msg, new Date().toISOString()]
          );
          return sendJson(res, 403, { error: msg });
        }
      }

      if (method === 'POST' && pathname === '/api/mt5/heartbeat') {
        const now = new Date().toISOString();
        const bal = Number.isFinite(Number(body.balance)) ? Number(body.balance) : account.current_balance;
        const eq = Number.isFinite(Number(body.equity)) ? Number(body.equity) : account.current_equity;
        await db.run(
          `UPDATE trading_accounts
           SET current_balance = ?, current_equity = ?, status = 'connected', last_sync_at = ?, last_error = NULL
           WHERE id = ?`,
          [bal, eq, now, account.id]
        );
        await db.run(
          'INSERT INTO mt5_sync_logs (account_id, event_type, status, message, deals_processed, created_at) VALUES (?, ?, ?, ?, 0, ?)',
          [account.id, 'heartbeat', 'success', `Heartbeat OK (Balance: ${bal}, Equity: ${eq})`, now]
        );
        return sendJson(res, 200, { ok: true, accountId: account.id, serverTime: now });
      }

      if (method === 'POST' && (pathname === '/api/mt5/sync-event' || pathname === '/api/mt5/sync-history')) {
        const result = await processMt5Event(db, account, {
          ...body,
          eventType: pathname === '/api/mt5/sync-history' ? 'historical_reconciliation' : 'trade_transaction',
        });
        return sendJson(res, 200, result);
      }

      if (method === 'POST' && pathname === '/api/mt5/screenshot') {
        const kind = body.kind === 'after' ? 'after' : 'before';
        const positionId = body.positionId != null ? String(body.positionId) : '';
        const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
        if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > 3_500_000) {
          return sendJson(res, 400, { error: 'Invalid or oversized imageDataUrl' });
        }
        const trade = positionId
          ? await db.get(
              'SELECT id, screenshot_before, screenshot_after FROM trades WHERE account_id = ? AND external_position_id = ? LIMIT 1',
              [account.id, positionId]
            )
          : await db.get(
              'SELECT id, screenshot_before, screenshot_after FROM trades WHERE account_id = ? ORDER BY updated_at DESC LIMIT 1',
              [account.id]
            );
        if (!trade) {
          return sendJson(res, 404, { error: 'Target trade not found for screenshot' });
        }
        const col = kind === 'after' ? 'screenshot_after' : 'screenshot_before';
        const mt5Col = kind === 'after' ? 'mt5_screenshot_after' : 'mt5_screenshot_before';
        const existingVal = kind === 'after' ? trade.screenshot_after : trade.screenshot_before;
        const now = new Date().toISOString();
        // Always save to mt5_screenshot_*, and also populate screenshot_* if empty
        if (!existingVal || body.overwrite === true) {
          await db.run(`UPDATE trades SET ${mt5Col} = ?, ${col} = ?, updated_at = ? WHERE id = ?`, [
            imageDataUrl,
            imageDataUrl,
            now,
            trade.id,
          ]);
        } else {
          await db.run(`UPDATE trades SET ${mt5Col} = ?, updated_at = ? WHERE id = ?`, [
            imageDataUrl,
            now,
            trade.id,
          ]);
        }
        return sendJson(res, 200, { ok: true, tradeId: trade.id, kind });
      }

      return sendJson(res, 404, { error: 'Unknown MT5 endpoint' });
    }

    // =========================================================================
    // USER SESSION BOOTSTRAP
    // =========================================================================
    if (method === 'POST' && pathname === '/api/auth/session') {
      const { id, email, name, picture, provider } = body;
      if (!id || !email) {
        return sendJson(res, 400, { error: 'id and email are required' });
      }
      const user = await ensureUserAndDefaultsAsync(db, {
        id: String(id),
        email: String(email),
        name: String(name || email.split('@')[0]),
        picture: picture ? String(picture) : null,
        provider: provider === 'google' ? 'google' : 'email',
      });
      await logAudit(db, { userId: user.id, action: 'SESSION_SYNC', resourceType: 'user', resourceId: user.id, ip });
      return sendJson(res, 200, { user });
    }

    const userId = getUserId(req);
    if (!userId) {
      return sendJson(res, 401, { error: 'Unauthorized: X-User-Id header required' });
    }

    const userRow = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
    if (!userRow) {
      return sendJson(res, 401, { error: 'Unknown user session. Sync session first.' });
    }

    // =========================================================================
    // DEMO ENVIRONMENT (Strictly Separated)
    // =========================================================================
    if (method === 'POST' && pathname === '/api/demo/seed') {
      await seedDemoEnvironment(db, userRow);
      return sendJson(res, 200, { ok: true, message: 'Demo environment seeded' });
    }

    if (method === 'DELETE' && pathname === '/api/demo/clear') {
      await db.run('DELETE FROM trades WHERE user_id = ? AND is_demo = 1', [userId]);
      await db.run('DELETE FROM prop_firm_configs WHERE user_id = ? AND is_demo = 1', [userId]);
      await db.run('DELETE FROM trading_accounts WHERE user_id = ? AND is_demo = 1', [userId]);
      return sendJson(res, 200, { ok: true, message: 'Demo data cleared' });
    }

    // =========================================================================
    // TRADING ACCOUNTS & MT5 CREDENTIALS
    // =========================================================================
    if (method === 'GET' && pathname === '/api/accounts') {
      const accounts = await db.all(
        'SELECT * FROM trading_accounts WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return sendJson(res, 200, { accounts });
    }

    if (method === 'POST' && pathname === '/api/accounts') {
      const { label, brokerName, serverName, accountNumber, accountType, currency, leverage, initialBalance } = body;
      if (!brokerName || !serverName || !accountNumber) {
        return sendJson(res, 400, { error: 'brokerName, serverName, and accountNumber are required' });
      }
      const accId = `acc_${crypto.randomBytes(8).toString('hex')}`;
      const now = new Date().toISOString();
      const bal = Number(initialBalance || 0);

      await db.run(
        `INSERT INTO trading_accounts (
          id, user_id, label, broker_name, server_name, account_number, account_type,
          currency, leverage, initial_balance, current_balance, current_equity,
          status, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_ea', 0, ?)`,
        [
          accId,
          userId,
          String(label || `${brokerName} #${accountNumber}`),
          String(brokerName),
          String(serverName),
          String(accountNumber),
          String(accountType || 'Personal'),
          String(currency || 'USD'),
          Number(leverage || 100),
          bal,
          bal,
          bal,
          now,
        ]
      );

      const creds = generateCredentials();
      await db.run(
        `INSERT INTO mt5_credentials (id, account_id, token_id, token_hash, signing_secret, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [`cred_${crypto.randomBytes(6).toString('hex')}`, accId, creds.tokenId, creds.tokenHash, creds.signingSecret, now]
      );

      await logAudit(db, {
        userId,
        action: 'ACCOUNT_REGISTERED',
        resourceType: 'trading_account',
        resourceId: accId,
        details: `${brokerName} (${serverName}) #${accountNumber}`,
        ip,
      });

      const account = await db.get('SELECT * FROM trading_accounts WHERE id = ?', [accId]);

      if (String(accountType || '').toLowerCase().includes('prop')) {
        const lowerLabel = String(label || '').toLowerCase();
        const isStep2 = lowerLabel.includes('step 2') || lowerLabel.includes('step two') || lowerLabel.includes('phase 2');
        const isFunded = lowerLabel.includes('funded') && !lowerLabel.includes('fundednext');
        const phaseVal = isFunded ? 'Funded' : isStep2 ? 'Verification Phase 2' : 'Evaluation Phase 1';
        const targetPct = isFunded ? 10 : isStep2 ? 5 : 8;
        await db.run(
          `INSERT INTO prop_firm_configs (
            id, user_id, account_id, firm_name, account_label, phase, account_size,
            profit_target_pct, daily_loss_limit_pct, max_drawdown_pct, min_trading_days,
            consistency_rule_pct, expiry_date, status, is_demo, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, 10, 4, NULL, NULL, 'active', 0, ?)`,
          [
            `pf_${crypto.randomBytes(8).toString('hex')}`,
            userId,
            accId,
            String(brokerName || 'Prop Firm'),
            String(label || `${brokerName} #${accountNumber}`),
            phaseVal,
            bal > 0 ? bal : 10000,
            targetPct,
            now,
          ]
        );
      }

      return sendJson(res, 201, {
        account,
        eaCredentials: {
          accountId: accId,
          apiToken: creds.rawToken,
          signingSecret: creds.signingSecret,
        },
      });
    }

    const rotateMatch = pathname.match(/^\/api\/accounts\/([^/]+)\/rotate-token$/);
    if (method === 'POST' && rotateMatch) {
      const accId = rotateMatch[1];
      const acc = await db.get('SELECT * FROM trading_accounts WHERE id = ? AND user_id = ?', [accId, userId]);
      if (!acc) return sendJson(res, 404, { error: 'Account not found' });

      const creds = generateCredentials();
      const now = new Date().toISOString();
      await db.run('UPDATE mt5_credentials SET is_active = 0, rotated_at = ? WHERE account_id = ?', [now, accId]);
      await db.run(
        `INSERT INTO mt5_credentials (id, account_id, token_id, token_hash, signing_secret, is_active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`,
        [`cred_${crypto.randomBytes(6).toString('hex')}`, accId, creds.tokenId, creds.tokenHash, creds.signingSecret, now]
      );
      await logAudit(db, { userId, action: 'ROTATE_EA_TOKEN', resourceType: 'trading_account', resourceId: accId, ip });
      return sendJson(res, 200, {
        eaCredentials: { accountId: accId, apiToken: creds.rawToken, signingSecret: creds.signingSecret },
      });
    }

    const logsMatch = pathname.match(/^\/api\/accounts\/([^/]+)\/logs$/);
    if (method === 'GET' && logsMatch) {
      const accId = logsMatch[1];
      const acc = await db.get('SELECT id FROM trading_accounts WHERE id = ? AND user_id = ?', [accId, userId]);
      if (!acc) return sendJson(res, 404, { error: 'Account not found' });
      const logs = await db.all(
        'SELECT * FROM mt5_sync_logs WHERE account_id = ? ORDER BY id DESC LIMIT 50',
        [accId]
      );
      return sendJson(res, 200, { logs });
    }

    const disconnectMatch = pathname.match(/^\/api\/accounts\/([^/]+)\/disconnect$/);
    if (method === 'POST' && disconnectMatch) {
      const accId = disconnectMatch[1];
      const acc = await db.get('SELECT id FROM trading_accounts WHERE id = ? AND user_id = ?', [accId, userId]);
      if (!acc) return sendJson(res, 404, { error: 'Account not found' });
      await db.run("UPDATE trading_accounts SET status = 'disconnected' WHERE id = ? AND user_id = ?", [accId, userId]);
      await db.run('UPDATE mt5_credentials SET is_active = 0 WHERE account_id = ?', [accId]);
      await logAudit(db, { userId, action: 'ACCOUNT_DISCONNECTED', resourceType: 'trading_account', resourceId: accId, ip });
      return sendJson(res, 200, { ok: true });
    }

    const reconnectMatch = pathname.match(/^\/api\/accounts\/([^/]+)\/reconnect$/);
    if (method === 'POST' && reconnectMatch) {
      const accId = reconnectMatch[1];
      const acc = await db.get('SELECT id FROM trading_accounts WHERE id = ? AND user_id = ?', [accId, userId]);
      if (!acc) return sendJson(res, 404, { error: 'Account not found' });
      await db.run("UPDATE trading_accounts SET status = 'pending_ea' WHERE id = ? AND user_id = ?", [accId, userId]);
      await db.run(
        'UPDATE mt5_credentials SET is_active = 1 WHERE id = (SELECT id FROM mt5_credentials WHERE account_id = ? ORDER BY created_at DESC LIMIT 1)',
        [accId]
      );
      await logAudit(db, { userId, action: 'ACCOUNT_RECONNECTED', resourceType: 'trading_account', resourceId: accId, ip });
      return sendJson(res, 200, { ok: true });
    }

    const accDeleteMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
    if (method === 'DELETE' && accDeleteMatch) {
      const accId = accDeleteMatch[1];
      const resDel = await db.run('DELETE FROM trading_accounts WHERE id = ? AND user_id = ?', [accId, userId]);
      if (resDel.changes === 0) return sendJson(res, 404, { error: 'Account not found' });
      await logAudit(db, { userId, action: 'ACCOUNT_DELETED', resourceType: 'trading_account', resourceId: accId, ip });
      return sendJson(res, 200, { ok: true });
    }

    // =========================================================================
    // TRADES & ANALYTICS
    // =========================================================================
    if (method === 'GET' && pathname === '/api/trades') {
      const accountIdFilter = url.searchParams.get('accountId');
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');

      let sql = 'SELECT * FROM trades WHERE user_id = ?';
      const params = [userId];
      if (accountIdFilter && accountIdFilter !== 'ALL') {
        sql += ' AND account_id = ?';
        params.push(accountIdFilter);
      }
      if (from) {
        sql += ' AND opened_at >= ?';
        params.push(from);
      }
      if (to) {
        sql += ' AND opened_at <= ?';
        params.push(to);
      }
      sql += ' ORDER BY opened_at DESC';

      const trades = await db.all(sql, params);
      const enriched = [];
      for (const t of trades) {
        const tags = await db.all(
          `SELECT st.id, st.name, st.category
           FROM strategy_tags st
           JOIN trade_strategy_tags tst ON tst.tag_id = st.id
           WHERE tst.trade_id = ?`,
          [t.id]
        );
        enriched.push({ ...t, tags });
      }
      return sendJson(res, 200, { trades: enriched });
    }

    if (method === 'POST' && pathname === '/api/trades') {
      const {
        accountId,
        symbol,
        direction,
        session = 'London',
        timeframe = 'M15',
        volume = 1.0,
        entryPrice,
        exitPrice = null,
        stopLoss = null,
        takeProfit = null,
        commission = 0,
        swap = 0,
        netPnl = 0,
        rMultiple,
        openedAt,
        closedAt,
        setupName = '',
        mindset = 'Calm',
        notes = '',
        screenshotBefore = '',
        screenshotAfter = '',
        tagIds = [],
      } = body;

      if (!symbol || !direction || !Number.isFinite(Number(entryPrice))) {
        return sendJson(res, 400, { error: 'symbol, direction, and entryPrice are required' });
      }

      const dir = String(direction).toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
      const entryNum = Number(entryPrice);
      const exitNum = exitPrice != null && exitPrice !== '' ? Number(exitPrice) : null;
      const slNum = stopLoss != null && stopLoss !== '' && Number(stopLoss) > 0 ? Number(stopLoss) : null;
      const tpNum = takeProfit != null && takeProfit !== '' && Number(takeProfit) > 0 ? Number(takeProfit) : null;
      const commNum = Number(commission || 0);
      const swapNum = Number(swap || 0);
      const netNum = Number(netPnl || 0);
      const grossNum = Number((netNum - commNum - swapNum).toFixed(2));
      const pips = exitNum != null ? calculatePips(symbol, dir, entryNum, exitNum) : 0;
      const calcR =
        exitNum != null && slNum != null
          ? calculateRMultiple(dir, entryNum, exitNum, slNum)
          : exitNum == null && slNum != null && tpNum != null
          ? calculateRMultiple(dir, entryNum, tpNum, slNum)
          : rMultiple != null && rMultiple !== ''
          ? Number(rMultiple)
          : 0;

      const now = new Date().toISOString();
      const openTs = openedAt || now;
      const closeTs = closedAt || (exitNum != null ? now : null);
      const holdingMinutes =
        closeTs && openTs
          ? Math.max(0, Math.round((new Date(closeTs).getTime() - new Date(openTs).getTime()) / 60000))
          : 0;

      const tradeId = `trd_man_${crypto.randomBytes(8).toString('hex')}`;
      await db.run(
        `INSERT INTO trades (
          id, user_id, account_id, source, symbol, direction, session, timeframe, volume,
          entry_price, exit_price, stop_loss, take_profit, commission, swap, gross_pnl, net_pnl,
          r_multiple, pips, status, opened_at, closed_at, holding_minutes, setup_name, mindset,
          notes, screenshot_before, screenshot_after, is_demo, created_at, updated_at
        ) VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          tradeId,
          userId,
          accountId || null,
          String(symbol).toUpperCase(),
          dir,
          String(session),
          String(timeframe),
          Number(volume || 1),
          entryNum,
          exitNum,
          slNum,
          tpNum,
          commNum,
          swapNum,
          grossNum,
          netNum,
          calcR,
          pips,
          exitNum != null ? 'closed' : 'open',
          openTs,
          closeTs,
          holdingMinutes,
          String(setupName),
          String(mindset),
          String(notes),
          String(screenshotBefore),
          String(screenshotAfter),
          now,
          now,
        ]
      );

      if (Array.isArray(tagIds)) {
        for (const tid of tagIds) {
          await db.run('INSERT OR IGNORE INTO trade_strategy_tags (trade_id, tag_id) VALUES (?, ?)', [
            tradeId,
            String(tid),
          ]);
        }
      }

      const created = await db.get('SELECT * FROM trades WHERE id = ?', [tradeId]);
      return sendJson(res, 201, { trade: created });
    }

    const tradeMatch = pathname.match(/^\/api\/trades\/([^/]+)$/);
    if (tradeMatch) {
      const tradeId = tradeMatch[1];
      const existing = await db.get('SELECT * FROM trades WHERE id = ? AND user_id = ?', [tradeId, userId]);
      if (!existing) return sendJson(res, 404, { error: 'Trade not found' });

      if (method === 'PUT') {
        const {
          symbol = existing.symbol,
          direction = existing.direction,
          session = existing.session,
          timeframe = existing.timeframe,
          volume = existing.volume,
          entryPrice = existing.entry_price,
          exitPrice = existing.exit_price,
          stopLoss = existing.stop_loss,
          takeProfit = existing.take_profit,
          commission = existing.commission,
          swap = existing.swap,
          netPnl = existing.net_pnl,
          rMultiple = existing.r_multiple,
          setupName = existing.setup_name,
          mindset = existing.mindset,
          notes = existing.notes,
          screenshotBefore = existing.screenshot_before,
          screenshotAfter = existing.screenshot_after,
          tagIds,
        } = body;

        const dir = String(direction).toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG';
        const entryNum = Number(entryPrice);
        const exitNum = exitPrice != null && exitPrice !== '' ? Number(exitPrice) : null;
        const slNum = stopLoss != null && stopLoss !== '' && Number(stopLoss) > 0 ? Number(stopLoss) : null;
        const tpNum = takeProfit != null && takeProfit !== '' && Number(takeProfit) > 0 ? Number(takeProfit) : null;
        const pips = exitNum != null ? calculatePips(symbol, dir, entryNum, exitNum) : existing.pips;
        const computedR =
          exitNum != null && slNum != null
            ? calculateRMultiple(dir, entryNum, exitNum, slNum)
            : exitNum == null && slNum != null && tpNum != null
            ? calculateRMultiple(dir, entryNum, tpNum, slNum)
            : Number(rMultiple);
        const now = new Date().toISOString();

        await db.run(
          `UPDATE trades SET
            symbol = ?, direction = ?, session = ?, timeframe = ?, volume = ?,
            entry_price = ?, exit_price = ?, stop_loss = ?, take_profit = ?,
            commission = ?, swap = ?, net_pnl = ?, r_multiple = ?, pips = ?,
            setup_name = ?, mindset = ?, notes = ?, screenshot_before = ?, screenshot_after = ?,
            updated_at = ?
           WHERE id = ? AND user_id = ?`,
          [
            String(symbol).toUpperCase(),
            dir,
            String(session),
            String(timeframe),
            Number(volume),
            entryNum,
            exitNum,
            slNum,
            tpNum,
            Number(commission),
            Number(swap),
            Number(netPnl),
            computedR,
            pips,
            String(setupName),
            String(mindset),
            String(notes),
            String(screenshotBefore),
            String(screenshotAfter),
            now,
            tradeId,
            userId,
          ]
        );

        if (Array.isArray(tagIds)) {
          await db.run('DELETE FROM trade_strategy_tags WHERE trade_id = ?', [tradeId]);
          for (const tid of tagIds) {
            await db.run('INSERT OR IGNORE INTO trade_strategy_tags (trade_id, tag_id) VALUES (?, ?)', [
              tradeId,
              String(tid),
            ]);
          }
        }
        const updated = await db.get('SELECT * FROM trades WHERE id = ?', [tradeId]);
        return sendJson(res, 200, { trade: updated });
      }

      if (method === 'DELETE') {
        await db.run('DELETE FROM trades WHERE id = ? AND user_id = ?', [tradeId, userId]);
        return sendJson(res, 200, { ok: true });
      }
    }

    const screenshotMatch = pathname.match(/^\/api\/trades\/([^/]+)\/screenshot$/);
    if (screenshotMatch && method === 'POST') {
      const tradeId = decodeURIComponent(screenshotMatch[1]);
      const existing = await db.get('SELECT id FROM trades WHERE id = ? AND user_id = ?', [tradeId, userId]);
      if (!existing) return sendJson(res, 404, { error: 'Trade not found' });

      const kind = body.kind === 'after' ? 'after' : 'before';
      const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
      if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > 3_500_000) {
        return sendJson(res, 400, { error: 'Invalid or oversized imageDataUrl' });
      }
      const col = kind === 'after' ? 'screenshot_after' : 'screenshot_before';
      const now = new Date().toISOString();
      await db.run(`UPDATE trades SET ${col} = ?, updated_at = ? WHERE id = ? AND user_id = ?`, [
        imageDataUrl,
        now,
        tradeId,
        userId,
      ]);
      return sendJson(res, 200, { ok: true, tradeId, kind });
    }

    if (method === 'GET' && pathname === '/api/analytics') {
      const accountIdFilter = url.searchParams.get('accountId');
      const symbolFilter = url.searchParams.get('symbol');
      const sessionFilter = url.searchParams.get('session');
      const setupFilter = url.searchParams.get('setup');
      const from = url.searchParams.get('from');
      const to = url.searchParams.get('to');

      let sql = 'SELECT * FROM trades WHERE user_id = ?';
      const params = [userId];
      if (accountIdFilter && accountIdFilter !== 'ALL') {
        sql += ' AND account_id = ?';
        params.push(accountIdFilter);
      }
      if (symbolFilter && symbolFilter !== 'ALL') {
        sql += ' AND symbol = ?';
        params.push(symbolFilter);
      }
      if (sessionFilter && sessionFilter !== 'ALL') {
        sql += ' AND session = ?';
        params.push(sessionFilter);
      }
      if (setupFilter && setupFilter !== 'ALL') {
        if (setupFilter === 'Untagged') {
          sql += " AND (setup_name IS NULL OR setup_name = '')";
        } else {
          sql += ' AND setup_name = ?';
          params.push(setupFilter);
        }
      }
      if (from) {
        sql += ' AND opened_at >= ?';
        params.push(from);
      }
      if (to) {
        sql += ' AND opened_at <= ?';
        params.push(to);
      }
      const trades = await db.all(sql, params);
      let accSql = 'SELECT * FROM trading_accounts WHERE user_id = ?';
      const accParams = [userId];
      if (accountIdFilter && accountIdFilter !== 'ALL') {
        accSql += ' AND id = ?';
        accParams.push(accountIdFilter);
      }
      const accounts = await db.all(accSql, accParams);
      const startingBalance =
        accounts.length > 0
          ? accounts.reduce((s, a) => s + Number(a.initial_balance || 0), 0) || 100000
          : 100000;
      const analytics = computeAnalytics(trades, startingBalance);
      return sendJson(res, 200, analytics);
    }

    // =========================================================================
    // PROP FIRM CONFIGS & PROGRESS
    // =========================================================================
    if (method === 'GET' && pathname === '/api/prop-firms') {
      const accountIdFilter = url.searchParams.get('accountId');
      const accounts = await db.all('SELECT * FROM trading_accounts WHERE user_id = ?', [userId]);
      const existingCfgs = await db.all('SELECT account_id FROM prop_firm_configs WHERE user_id = ?', [userId]);
      const configuredAccountIds = new Set(existingCfgs.map((c) => c.account_id).filter(Boolean));

      // Auto-provision prop firm config rows for any trading_accounts marked as Prop Firm
      for (const acc of accounts) {
        if (
          String(acc.account_type || '').toLowerCase().includes('prop') &&
          !configuredAccountIds.has(acc.id)
        ) {
          const lowerLabel = String(acc.label || '').toLowerCase();
          const isStep2 = lowerLabel.includes('step 2') || lowerLabel.includes('step two') || lowerLabel.includes('phase 2');
          const phaseVal = isStep2 ? 'Verification Phase 2' : 'Evaluation Phase 1';
          const targetPct = isStep2 ? 5 : 8;
          const accSize = Number(acc.initial_balance) > 0 ? Number(acc.initial_balance) : Number(acc.current_balance) || 10000;
          await db.run(
            `INSERT INTO prop_firm_configs (
              id, user_id, account_id, firm_name, account_label, phase, account_size,
              profit_target_pct, daily_loss_limit_pct, max_drawdown_pct, min_trading_days,
              consistency_rule_pct, expiry_date, status, is_demo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 5, 10, 4, NULL, NULL, 'active', ?, ?)`,
            [
              `pf_${crypto.randomBytes(8).toString('hex')}`,
              userId,
              acc.id,
              String(acc.broker_name || 'Prop Firm'),
              String(acc.label || `${acc.broker_name} #${acc.account_number}`),
              phaseVal,
              accSize,
              targetPct,
              acc.is_demo ? 1 : 0,
              new Date().toISOString(),
            ]
          );
          configuredAccountIds.add(acc.id);
        }
      }

      let cfgSql = 'SELECT * FROM prop_firm_configs WHERE user_id = ?';
      const cfgParams = [userId];
      if (accountIdFilter && accountIdFilter !== 'ALL') {
        cfgSql += ' AND account_id = ?';
        cfgParams.push(accountIdFilter);
      }
      cfgSql += ' ORDER BY created_at DESC';
      const configs = await db.all(cfgSql, cfgParams);
      const trades = await db.all('SELECT * FROM trades WHERE user_id = ?', [userId]);
      const accMap = new Map(accounts.map((a) => [a.id, a]));

      const evaluated = configs.map((c) =>
        evaluatePropFirmProgress(c, trades, accMap.get(c.account_id)?.current_balance)
      );
      return sendJson(res, 200, { propFirms: evaluated });
    }

    if (method === 'POST' && pathname === '/api/prop-firms') {
      const {
        accountId = null,
        firmName,
        accountLabel,
        phase = 'Evaluation Phase 1',
        accountSize = 100000,
        profitTargetPct = 10,
        dailyLossLimitPct = 5,
        maxDrawdownPct = 10,
        minTradingDays = 4,
        consistencyRulePct = null,
        expiryDate = null,
      } = body;
      if (!firmName || !accountLabel) {
        return sendJson(res, 400, { error: 'firmName and accountLabel are required' });
      }
      if (accountId) {
        const existingForAcc = await db.get(
          'SELECT id FROM prop_firm_configs WHERE user_id = ? AND account_id = ?',
          [userId, accountId]
        );
        if (existingForAcc) {
          await db.run(
            `UPDATE prop_firm_configs SET
              firm_name = ?, account_label = ?, phase = ?, account_size = ?,
              profit_target_pct = ?, daily_loss_limit_pct = ?, max_drawdown_pct = ?, min_trading_days = ?,
              consistency_rule_pct = ?, expiry_date = ?
             WHERE id = ? AND user_id = ?`,
            [
              String(firmName),
              String(accountLabel),
              String(phase),
              Number(accountSize),
              Number(profitTargetPct),
              Number(dailyLossLimitPct),
              Number(maxDrawdownPct),
              Number(minTradingDays),
              consistencyRulePct != null ? Number(consistencyRulePct) : null,
              expiryDate,
              existingForAcc.id,
              userId,
            ]
          );
          const updated = await db.get('SELECT * FROM prop_firm_configs WHERE id = ?', [existingForAcc.id]);
          return sendJson(res, 201, { propFirm: updated });
        }
      }
      const id = `pf_${crypto.randomBytes(8).toString('hex')}`;
      await db.run(
        `INSERT INTO prop_firm_configs (
          id, user_id, account_id, firm_name, account_label, phase, account_size,
          profit_target_pct, daily_loss_limit_pct, max_drawdown_pct, min_trading_days,
          consistency_rule_pct, expiry_date, status, is_demo, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?)`,
        [
          id,
          userId,
          accountId,
          String(firmName),
          String(accountLabel),
          String(phase),
          Number(accountSize),
          Number(profitTargetPct),
          Number(dailyLossLimitPct),
          Number(maxDrawdownPct),
          Number(minTradingDays),
          consistencyRulePct != null ? Number(consistencyRulePct) : null,
          expiryDate,
          new Date().toISOString(),
        ]
      );
      const created = await db.get('SELECT * FROM prop_firm_configs WHERE id = ?', [id]);
      return sendJson(res, 201, { propFirm: created });
    }

    const pfDelMatch = pathname.match(/^\/api\/prop-firms\/([^/]+)$/);
    if (pfDelMatch && method === 'PUT') {
      const existing = await db.get('SELECT * FROM prop_firm_configs WHERE id = ? AND user_id = ?', [pfDelMatch[1], userId]);
      if (!existing) return sendJson(res, 404, { error: 'Prop firm config not found' });
      await db.run(
        `UPDATE prop_firm_configs SET
          firm_name = ?, account_label = ?, phase = ?, account_size = ?,
          profit_target_pct = ?, daily_loss_limit_pct = ?, max_drawdown_pct = ?, min_trading_days = ?
         WHERE id = ? AND user_id = ?`,
        [
          String(body.firmName ?? existing.firm_name),
          String(body.accountLabel ?? existing.account_label),
          String(body.phase ?? existing.phase),
          Number(body.accountSize ?? existing.account_size),
          Number(body.profitTargetPct ?? existing.profit_target_pct),
          Number(body.dailyLossLimitPct ?? existing.daily_loss_limit_pct),
          Number(body.maxDrawdownPct ?? existing.max_drawdown_pct),
          Number(body.minTradingDays ?? existing.min_trading_days),
          pfDelMatch[1],
          userId,
        ]
      );
      const updated = await db.get('SELECT * FROM prop_firm_configs WHERE id = ?', [pfDelMatch[1]]);
      return sendJson(res, 200, { propFirm: updated });
    }

    if (method === 'DELETE' && pfDelMatch) {
      const resDel = await db.run('DELETE FROM prop_firm_configs WHERE id = ? AND user_id = ?', [pfDelMatch[1], userId]);
      if (resDel.changes === 0) return sendJson(res, 404, { error: 'Prop firm config not found' });
      return sendJson(res, 200, { ok: true });
    }

    // =========================================================================
    // RISK PROFILE, STRATEGIES, PSYCHOLOGY, BACKTESTING, CALENDAR, REPORTS
    // =========================================================================
    if (method === 'GET' && pathname === '/api/risk-profile') {
      const profile = await db.get('SELECT * FROM risk_profiles WHERE user_id = ?', [userId]);
      return sendJson(res, 200, { profile });
    }

    if (method === 'PUT' && pathname === '/api/auth/profile') {
      const name = String(body.name || '').trim();
      if (!name) return sendJson(res, 400, { error: 'Display name is required' });
      await db.run('UPDATE users SET name = ? WHERE id = ?', [name, userId]);
      await logAudit(db, { userId, action: 'PROFILE_UPDATED', resourceType: 'user', resourceId: userId, ip });
      return sendJson(res, 200, { user: await db.get('SELECT * FROM users WHERE id = ?', [userId]) });
    }

    if (method === 'POST' && pathname === '/api/settings/purge-logs') {
      const userAccounts = await db.all('SELECT id FROM trading_accounts WHERE user_id = ?', [userId]);
      for (const acc of userAccounts) {
        await db.run('DELETE FROM mt5_sync_logs WHERE account_id = ?', [acc.id]);
        await db.run("UPDATE trading_accounts SET status = 'disconnected' WHERE id = ?", [acc.id]);
        await db.run('UPDATE mt5_credentials SET is_active = 0 WHERE account_id = ?', [acc.id]);
      }
      await logAudit(db, { userId, action: 'PURGE_MT5_LOGS', resourceType: 'user', resourceId: userId, ip });
      return sendJson(res, 200, { ok: true, accountsDisconnected: userAccounts.length });
    }

    if (method === 'PUT' && pathname === '/api/risk-profile') {
      const cur = await db.get('SELECT * FROM risk_profiles WHERE user_id = ?', [userId]);
      if (!cur) return sendJson(res, 404, { error: 'Risk profile not found' });
      await db.run(
        `UPDATE risk_profiles SET
          default_risk_pct = ?, max_daily_loss_pct = ?, max_weekly_loss_pct = ?,
          max_drawdown_pct = ?, max_consecutive_losses = ?, max_open_risk_pct = ?,
          daily_loss_alert_pct = ?, require_mindset_review = ?, updated_at = ?
         WHERE user_id = ?`,
        [
          Number(body.default_risk_pct ?? cur.default_risk_pct),
          Number(body.max_daily_loss_pct ?? cur.max_daily_loss_pct),
          Number(body.max_weekly_loss_pct ?? cur.max_weekly_loss_pct),
          Number(body.max_drawdown_pct ?? cur.max_drawdown_pct),
          Number(body.max_consecutive_losses ?? cur.max_consecutive_losses),
          Number(body.max_open_risk_pct ?? cur.max_open_risk_pct),
          Number(body.daily_loss_alert_pct ?? cur.daily_loss_alert_pct),
          body.require_mindset_review != null ? (body.require_mindset_review ? 1 : 0) : cur.require_mindset_review,
          new Date().toISOString(),
          userId,
        ]
      );
      return sendJson(res, 200, {
        profile: await db.get('SELECT * FROM risk_profiles WHERE user_id = ?', [userId]),
      });
    }

    if (method === 'GET' && pathname === '/api/strategies') {
      const tags = await db.all(
        'SELECT * FROM strategy_tags WHERE user_id = ? ORDER BY is_system DESC, name ASC',
        [userId]
      );
      return sendJson(res, 200, { tags });
    }

    if (method === 'POST' && pathname === '/api/strategies/analyze-screenshot') {
      const imageDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
      if (!imageDataUrl.startsWith('data:image/')) {
        return sendJson(res, 400, { error: 'A valid base64 imageDataUrl is required.' });
      }
      const apiKey = process.env.GEMINI_API_KEY || '';
      if (!apiKey) {
        return sendJson(res, 503, {
          ok: false,
          needsApiKey: true,
          error:
            'GEMINI_API_KEY is not configured yet. Add GEMINI_API_KEY to your Vercel Environment Variables (and local .env) to enable automatic AI TradingView screenshot recognition. You can still select and edit concepts manually below.',
        });
      }

      const match = imageDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (!match) {
        return sendJson(res, 400, { error: 'Invalid base64 image data URL format.' });
      }
      const mimeType = match[1];
      const base64Data = match[2];

      const hasLinkedTrade = Boolean(body.tradeId);
      const symbol = hasLinkedTrade ? String(body.symbol || '') : '';
      const direction = hasLinkedTrade ? String(body.direction || '') : '';
      const session = hasLinkedTrade ? String(body.session || '') : '';
      const timeframe = hasLinkedTrade ? String(body.timeframe || '') : '';

      const contextLine = hasLinkedTrade
        ? `Linked trade metadata from journal (use only to verify against the chart): ${direction} ${symbol}, session ${session}, timeframe ${timeframe}.`
        : `No journal trade is linked. Do NOT assume a trade, direction, pair, or session unless it is VISUALLY visible in the screenshot.`;

      const prompt = `You are a strict, factual TradingView chart verifier and ICT/SMC analyst.
${contextLine}

CRITICAL RULES (ZERO HALLUCINATION):
1. First inspect whether an ACTUAL trade exists in the image: look for a TradingView Long/Short Position Tool (green/red profit/stop box), entry/SL/TP horizontal order lines, or Buy/Sell execution arrows/markers.
   - A plain gray rectangle, trendline, or empty chart is NOT a trade!
   - If NO Long/Short position tool and NO execution markers exist on the chart, you MUST set:
     "tradeDetected": false
     "detectedDirection": "NONE"
     "setupName": "No Trade Detected"
     "concepts": []
     "entryReason": "No executed trade or Long/Short position tool is visible in this chart screenshot."
2. Do NOT speculate, predict future price, or give probability advice (never say "high-probability long entry" or "would provide a setup").
3. Report ONLY what is literally visible in the screenshot (visible pair header, visible timeframe, visible drawn boxes/zones, visible price movement).
4. Include a concept in "concepts" ONLY if it is clearly and unmistakably visible on the chart. Do NOT add sessions (London/New York/Asian) unless the exact timestamps on the bottom axis confirm it.

Return ONLY valid JSON (no markdown fences) with this exact schema:
{
  "tradeDetected": true | false,
  "detectedDirection": "LONG | SHORT | NONE",
  "setupName": "concise factual setup name or 'No Trade Detected'",
  "concepts": ["strictly visible items only from: MSS, BOS, CHoCH, FVG, OB, BB, OTE, Liquidity Sweep, PDH/PDL, Premium/Discount, Asian Session, London Session, New York Session"],
  "bias": "Bullish | Bearish | Neutral",
  "session": "London | New York | Tokyo | Unknown",
  "timeframe": "exact timeframe visible in chart header (e.g. M5, M15, H1) or Unknown",
  "entryReason": "factual statement of entry visible on chart, or explicitly state no trade is visible",
  "notes": "objective visual observations of what IS visible on the chart (pair, timeframe, drawn zones, candles) — NO fake executed trades",
  "corrections": ["1-3 specific things to correct in chart markup, risk/SL placement, or journaling based ONLY on what is visible"],
  "additions": ["1-3 specific missing labels, levels, or confluences to add next time (e.g. Long/Short tool, PDH/PDL, session box, clear SL/TP, labeled FVG/OB)"],
  "nextTradeAdvice": ["1-3 actionable discipline/execution recommendations for the next trade/screenshot"],
  "confidence": "High | Medium | Low"
}`;

      try {
        const models = ['gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash'];
        const payloadBody = JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
          },
        });

        let aiRes = null;
        let modelUsed = models[0];
        let lastErr = '';

        for (const model of models) {
          modelUsed = model;
          aiRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payloadBody,
            }
          );
          if (aiRes.ok) break;
          lastErr = await aiRes.text().catch(() => '');
          if (![404, 429, 500, 503].includes(aiRes.status)) break;
        }

        if (!aiRes || !aiRes.ok) {
          const statusCode = aiRes ? aiRes.status : 502;
          return sendJson(res, 502, {
            error: `Gemini Vision API temporarily busy (${statusCode}). Please wait a moment and click Detect Concepts again. ${lastErr.slice(0, 140)}`,
          });
        }

        const aiJson = await aiRes.json();
        const rawText = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
        const cleaned = rawText.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/i, '').trim();
        const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : cleaned);
        const tradeDetected = Boolean(parsed.tradeDetected);

        return sendJson(res, 200, {
          ok: true,
          mode: 'gemini_vision',
          modelUsed,
          analysis: {
            tradeDetected,
            detectedDirection: tradeDetected ? String(parsed.detectedDirection || 'NONE') : 'NONE',
            setupName: tradeDetected ? String(parsed.setupName || 'Unclassified Setup') : 'No Trade Detected',
            concepts: tradeDetected && Array.isArray(parsed.concepts) ? parsed.concepts.map(String) : [],
            bias: String(parsed.bias || 'Neutral'),
            session: String(parsed.session || 'Unknown'),
            timeframe: String(parsed.timeframe || 'Unknown'),
            entryReason: String(
              parsed.entryReason ||
                (tradeDetected ? '' : 'No executed trade or Long/Short position tool is visible in this chart screenshot.')
            ),
            notes: String(parsed.notes || ''),
            corrections: Array.isArray(parsed.corrections) ? parsed.corrections.map(String) : [],
            additions: Array.isArray(parsed.additions) ? parsed.additions.map(String) : [],
            nextTradeAdvice: Array.isArray(parsed.nextTradeAdvice) ? parsed.nextTradeAdvice.map(String) : [],
            confidence: String(parsed.confidence || 'Medium'),
          },
        });
      } catch (err) {
        return sendJson(res, 502, {
          error: `Could not analyze screenshot: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    // =========================================================================
    // AI TRADE Q&A COACH (Grounded strictly in user's recorded trades)
    // =========================================================================
    if (method === 'POST' && pathname === '/api/analytics/ask') {
      const question = String(body.question || '').trim();
      if (!question) return sendJson(res, 400, { error: 'Question is required' });
      const accountIdFilter = body.accountId ? String(body.accountId) : 'ALL';

      const apiKey = process.env.GEMINI_API_KEY || '';
      if (!apiKey) {
        return sendJson(res, 503, {
          error: 'GEMINI_API_KEY is not configured yet. Add GEMINI_API_KEY to Vercel/.env to use AI Trade Q&A.',
        });
      }

      let sql = 'SELECT * FROM trades WHERE user_id = ?';
      const params = [userId];
      if (accountIdFilter && accountIdFilter !== 'ALL') {
        sql += ' AND account_id = ?';
        params.push(accountIdFilter);
      }
      const userTrades = await db.all(sql, params);
      const userAccounts = await db.all(
        accountIdFilter !== 'ALL'
          ? 'SELECT * FROM trading_accounts WHERE user_id = ? AND id = ?'
          : 'SELECT * FROM trading_accounts WHERE user_id = ?',
        accountIdFilter !== 'ALL' ? [userId, accountIdFilter] : [userId]
      );
      const startingBalance =
        userAccounts.length > 0
          ? userAccounts.reduce((s, a) => s + Number(a.initial_balance || 0), 0) || 100000
          : 100000;

      const stats = computeAnalytics(userTrades, startingBalance);
      const recentCompact = userTrades
        .slice(0, 20)
        .map(
          (t) =>
            `${(t.opened_at || '').slice(0, 10)} ${t.symbol} ${t.direction} ${t.session} ${t.timeframe} lots=${t.volume} pnl=${t.net_pnl} R=${t.r_multiple} setup=${t.setup_name || 'Untagged'} mindset=${t.mindset || 'Calm'} SL=${t.stop_loss || 'none'} TP=${t.take_profit || 'none'}`
        )
        .join('\n');

      const prompt = `You are KILAJO's quantitative Forex trading coach.
Answer the trader's question strictly using ONLY the real trading data provided below.
Cite exact numbers from the data. Never invent trades or stats. Keep your answer clear, structured, concise, and actionable (max 220 words).

SUMMARY STATS:
${JSON.stringify(stats.summary)}

BY PAIR: ${JSON.stringify(stats.byPair)}
BY SESSION: ${JSON.stringify(stats.bySession)}
BY DIRECTION: ${JSON.stringify(stats.byDirection)}
BY DAY: ${JSON.stringify(stats.byDayOfWeek)}
BY SETUP: ${JSON.stringify(stats.bySetupDetailed)}
RISK INTEL: ${JSON.stringify(stats.riskIntelligence)}
BEHAVIORAL: ${JSON.stringify(stats.behavioral)}
FEE BREAKDOWN: ${JSON.stringify(stats.feeBreakdown)}
R BENCHMARK: ${JSON.stringify(stats.rBenchmark)}

RECENT TRADES (up to 20):
${recentCompact || 'No trades recorded yet.'}

TRADER QUESTION: ${question}`;

      try {
        const models = ['gemini-3.8-flash', 'gemini-3.8-flash-lite', 'gemini-2.5-flash'];
        const payloadBody = JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.25, maxOutputTokens: 2048 },
        });
        let aiRes = null;
        let modelUsed = models[0];
        let lastErr = '';
        for (const model of models) {
          modelUsed = model;
          aiRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: payloadBody,
            }
          );
          if (aiRes.ok) break;
          lastErr = await aiRes.text().catch(() => '');
          if (![404, 429, 500, 503].includes(aiRes.status)) break;
        }
        if (!aiRes || !aiRes.ok) {
          return sendJson(res, 502, {
            error: `AI Coach temporarily busy (${aiRes ? aiRes.status : 502}). Please try again shortly. ${lastErr.slice(0, 120)}`,
          });
        }
        const aiJson = await aiRes.json();
        const answer = aiJson?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
        return sendJson(res, 200, { ok: true, answer, modelUsed });
      } catch (err) {
        return sendJson(res, 502, {
          error: `AI Coach error: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }

    if (method === 'POST' && pathname === '/api/strategies') {
      const { name, category = 'Custom', description = '' } = body;
      if (!name) return sendJson(res, 400, { error: 'Strategy tag name is required' });
      const cleanName = String(name).trim();
      const existingTag = await db.get(
        'SELECT * FROM strategy_tags WHERE user_id = ? AND name = ?',
        [userId, cleanName]
      );
      if (existingTag) {
        await db.run(
          'UPDATE strategy_tags SET category = ?, description = ?, is_system = 0 WHERE id = ? AND user_id = ?',
          [String(category), String(description || existingTag.description || ''), existingTag.id, userId]
        );
        return sendJson(res, 200, { tag: await db.get('SELECT * FROM strategy_tags WHERE id = ?', [existingTag.id]) });
      }
      const id = `tag_${crypto.randomBytes(6).toString('hex')}`;
      await db.run(
        'INSERT INTO strategy_tags (id, user_id, name, category, description, is_system) VALUES (?, ?, ?, ?, ?, 0)',
        [id, userId, cleanName, String(category), String(description)]
      );
      return sendJson(res, 201, { tag: await db.get('SELECT * FROM strategy_tags WHERE id = ?', [id]) });
    }

    const tagDelMatch = pathname.match(/^\/api\/strategies\/([^/]+)$/);
    if (method === 'DELETE' && tagDelMatch) {
      await db.run('DELETE FROM strategy_tags WHERE id = ? AND user_id = ?', [tagDelMatch[1], userId]);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/psychology') {
      const records = await db.all(
        'SELECT * FROM psychology_records WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return sendJson(res, 200, { records });
    }

    if (method === 'POST' && pathname === '/api/psychology') {
      const id = `psy_${crypto.randomBytes(8).toString('hex')}`;
      await db.run(
        `INSERT INTO psychology_records (
          id, user_id, trade_id, pre_trade_checklist_json, emotional_state, discipline_score,
          fomo_flag, revenge_flag, overtrading_flag, fear_greed_score, mistake_category, review_notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          userId,
          body.tradeId || null,
          JSON.stringify(body.checklist || {}),
          String(body.emotionalState || 'Calm'),
          Number(body.disciplineScore ?? 85),
          body.fomoFlag ? 1 : 0,
          body.revengeFlag ? 1 : 0,
          body.overtradingFlag ? 1 : 0,
          Number(body.fearGreedScore ?? 50),
          String(body.mistakeCategory || 'None'),
          String(body.reviewNotes || ''),
          new Date().toISOString(),
        ]
      );
      return sendJson(res, 201, { record: await db.get('SELECT * FROM psychology_records WHERE id = ?', [id]) });
    }

    if (method === 'GET' && pathname === '/api/backtesting') {
      const sessions = await db.all(
        'SELECT * FROM backtesting_sessions WHERE user_id = ? ORDER BY created_at DESC',
        [userId]
      );
      return sendJson(res, 200, { sessions });
    }

    if (method === 'POST' && pathname === '/api/backtesting') {
      const {
        name,
        symbol,
        timeframe = 'M15',
        strategyTag = 'MSS',
        marketCondition = 'Trending',
        entryPrice = null,
        exitPrice = null,
        stopLoss = null,
        takeProfit = null,
        totalTrades = 0,
        wins = 0,
        netR = 0,
        netPnl = 0,
        notes = '',
        screenshotUrl = '',
      } = body;
      if (!name || !symbol) return sendJson(res, 400, { error: 'name and symbol are required' });
      const id = `bt_${crypto.randomBytes(8).toString('hex')}`;
      await db.run(
        `INSERT INTO backtesting_sessions (
          id, user_id, name, symbol, timeframe, strategy_tag, market_condition,
          entry_price, exit_price, stop_loss, take_profit, total_trades, wins,
          net_r, net_pnl, notes, screenshot_url, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          userId,
          String(name),
          String(symbol).toUpperCase(),
          String(timeframe),
          String(strategyTag),
          String(marketCondition),
          entryPrice != null ? Number(entryPrice) : null,
          exitPrice != null ? Number(exitPrice) : null,
          stopLoss != null ? Number(stopLoss) : null,
          takeProfit != null ? Number(takeProfit) : null,
          Number(totalTrades),
          Number(wins),
          Number(netR),
          Number(netPnl),
          String(notes),
          String(screenshotUrl),
          new Date().toISOString(),
        ]
      );
      return sendJson(res, 201, { session: await db.get('SELECT * FROM backtesting_sessions WHERE id = ?', [id]) });
    }

    if (method === 'GET' && pathname === '/api/daily-journals') {
      const journals = await db.all(
        'SELECT * FROM daily_journals WHERE user_id = ? ORDER BY journal_date DESC',
        [userId]
      );
      return sendJson(res, 200, { journals });
    }

    if (method === 'PUT' && pathname === '/api/daily-journals') {
      const { journalDate, bias = 'Neutral', marketNotes = '', lessonsLearned = '', mood = 'Focused' } = body;
      if (!journalDate) return sendJson(res, 400, { error: 'journalDate is required' });
      const id = `dj_${userId}_${journalDate}`;
      await db.run(
        `INSERT INTO daily_journals (id, user_id, journal_date, bias, market_notes, lessons_learned, mood, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, journal_date) DO UPDATE SET
           bias = excluded.bias,
           market_notes = excluded.market_notes,
           lessons_learned = excluded.lessons_learned,
           mood = excluded.mood,
           updated_at = excluded.updated_at`,
        [id, userId, String(journalDate), String(bias), String(marketNotes), String(lessonsLearned), String(mood), new Date().toISOString()]
      );
      return sendJson(res, 200, { journal: await db.get('SELECT * FROM daily_journals WHERE id = ?', [id]) });
    }

    if (method === 'GET' && pathname === '/api/reports/export') {
      const accountIdFilter = url.searchParams.get('accountId');
      let expSql = 'SELECT * FROM trades WHERE user_id = ?';
      const expParams = [userId];
      if (accountIdFilter && accountIdFilter !== 'ALL') {
        expSql += ' AND account_id = ?';
        expParams.push(accountIdFilter);
      }
      expSql += ' ORDER BY opened_at DESC';
      const trades = await db.all(expSql, expParams);
      const header = 'ID,Date,Symbol,Direction,Session,Timeframe,Volume,Entry,Exit,SL,TP,Commission,Swap,NetPnL,RMultiple,Pips,Setup,Mindset,Status\n';
      const rows = trades
        .map((t) =>
          [
            t.id,
            t.opened_at,
            t.symbol,
            t.direction,
            t.session,
            t.timeframe,
            t.volume,
            t.entry_price,
            t.exit_price ?? '',
            t.stop_loss ?? '',
            t.take_profit ?? '',
            t.commission,
            t.swap,
            t.net_pnl,
            t.r_multiple,
            t.pips,
            `"${String(t.setup_name || '').replace(/"/g, '""')}"`,
            `"${String(t.mindset || '').replace(/"/g, '""')}"`,
            t.status,
          ].join(',')
        )
        .join('\n');
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="kilajo-trades-report.csv"',
      });
      return res.end(header + rows);
    }

    return sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('API Error:', err);
    return sendJson(res, 500, { error: 'Internal server error' });
  }
}

export function createKilajoApp(dbPath) {
  const db = createDbAdapter(dbPath);
  const rateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 240 });

  const server = http.createServer((req, res) => {
    void handleApiRequest(req, res, db, rateLimit);
  });

  return { server, db };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('server.mjs')) {
  try {
    process.loadEnvFile?.();
  } catch {
    // .env optional
  }
  const port = Number(process.env.PORT || 4000);
  const { server } = createKilajoApp();
  server.listen(port, () => {
    console.log(`KILAJO API listening on http://localhost:${port}`);
  });
}
