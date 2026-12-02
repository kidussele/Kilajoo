import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { URL } from 'node:url';
import { openDatabase, ensureUserAndDefaults } from './db.mjs';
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

function logAudit(db, { userId, action, resourceType, resourceId = null, details = null, ip = null }) {
  db.prepare(
    'INSERT INTO audit_logs (user_id, action, resource_type, resource_id, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(userId, action, resourceType, resourceId, details, ip, new Date().toISOString());
}

export function createKilajoApp(dbPath) {
  const db = openDatabase(dbPath);
  const rateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 240 });

  const server = http.createServer(async (req, res) => {
    const ip = req.socket.remoteAddress || 'unknown';
    if (!rateLimit(ip)) {
      return sendJson(res, 429, { error: 'Rate limit exceeded. Try again shortly.' });
    }

    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = url.pathname;
    const method = (req.method || 'GET').toUpperCase();

    try {
      // Health check
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, { status: 'ok', service: 'kilajo-api', timestamp: new Date().toISOString() });
      }

      // Serve built frontend (dist/) for non-API GET requests when available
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

        const authResult = verifyEaSignature({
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

        const account = db.prepare('SELECT * FROM trading_accounts WHERE id = ?').get(accountId);
        if (!account) {
          return sendJson(res, 404, { error: 'Trading account not found' });
        }

        if (method === 'POST' && pathname === '/api/mt5/heartbeat') {
          const now = new Date().toISOString();
          const bal = Number.isFinite(Number(body.balance)) ? Number(body.balance) : account.current_balance;
          const eq = Number.isFinite(Number(body.equity)) ? Number(body.equity) : account.current_equity;
          db.prepare(
            `UPDATE trading_accounts
             SET current_balance = ?, current_equity = ?, status = 'connected', last_sync_at = ?, last_error = NULL
             WHERE id = ?`
          ).run(bal, eq, now, account.id);
          db.prepare(
            'INSERT INTO mt5_sync_logs (account_id, event_type, status, message, deals_processed, created_at) VALUES (?, ?, ?, ?, 0, ?)'
          ).run(account.id, 'heartbeat', 'success', `Heartbeat OK (Balance: ${bal}, Equity: ${eq})`, now);
          return sendJson(res, 200, { ok: true, accountId: account.id, serverTime: now });
        }

        if (method === 'POST' && (pathname === '/api/mt5/sync-event' || pathname === '/api/mt5/sync-history')) {
          const result = processMt5Event(db, account, {
            ...body,
            eventType: pathname === '/api/mt5/sync-history' ? 'historical_reconciliation' : 'trade_transaction',
          });
          return sendJson(res, 200, result);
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
        const user = ensureUserAndDefaults(db, {
          id: String(id),
          email: String(email),
          name: String(name || email.split('@')[0]),
          picture: picture ? String(picture) : null,
          provider: provider === 'google' ? 'google' : 'email',
        });
        logAudit(db, { userId: user.id, action: 'SESSION_SYNC', resourceType: 'user', resourceId: user.id, ip });
        return sendJson(res, 200, { user });
      }

      // All remaining endpoints require X-User-Id isolation
      const userId = getUserId(req);
      if (!userId) {
        return sendJson(res, 401, { error: 'Unauthorized: X-User-Id header required' });
      }

      const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
      if (!userRow) {
        return sendJson(res, 401, { error: 'Unknown user session. Sync session first.' });
      }

      // =========================================================================
      // DEMO ENVIRONMENT (Strictly Separated)
      // =========================================================================
      if (method === 'POST' && pathname === '/api/demo/seed') {
        seedDemoEnvironment(db, userRow);
        return sendJson(res, 200, { ok: true, message: 'Demo environment seeded' });
      }

      if (method === 'DELETE' && pathname === '/api/demo/clear') {
        db.prepare('DELETE FROM trades WHERE user_id = ? AND is_demo = 1').run(userId);
        db.prepare('DELETE FROM prop_firm_configs WHERE user_id = ? AND is_demo = 1').run(userId);
        db.prepare('DELETE FROM trading_accounts WHERE user_id = ? AND is_demo = 1').run(userId);
        return sendJson(res, 200, { ok: true, message: 'Demo data cleared' });
      }

      // =========================================================================
      // TRADING ACCOUNTS & MT5 CREDENTIALS
      // =========================================================================
      if (method === 'GET' && pathname === '/api/accounts') {
        const accounts = db
          .prepare('SELECT * FROM trading_accounts WHERE user_id = ? ORDER BY created_at DESC')
          .all(userId);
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
        db.exec('BEGIN IMMEDIATE;');
        try {
          db.prepare(
            `INSERT INTO trading_accounts (
              id, user_id, label, broker_name, server_name, account_number, account_type,
              currency, leverage, initial_balance, current_balance, current_equity,
              status, is_demo, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_ea', 0, ?)`
          ).run(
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
            now
          );

          const creds = generateCredentials();
          db.prepare(
            `INSERT INTO mt5_credentials (id, account_id, token_id, token_hash, signing_secret, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, 1, ?)`
          ).run(`cred_${crypto.randomBytes(6).toString('hex')}`, accId, creds.tokenId, creds.tokenHash, creds.signingSecret, now);

          logAudit(db, {
            userId,
            action: 'ACCOUNT_REGISTERED',
            resourceType: 'trading_account',
            resourceId: accId,
            details: `${brokerName} (${serverName}) #${accountNumber}`,
            ip,
          });
          db.exec('COMMIT;');

          const account = db.prepare('SELECT * FROM trading_accounts WHERE id = ?').get(accId);
          return sendJson(res, 201, {
            account,
            eaCredentials: {
              accountId: accId,
              apiToken: creds.rawToken,
              signingSecret: creds.signingSecret,
            },
          });
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
      }

      const rotateMatch = pathname.match(/^\/api\/accounts\/([^/]+)\/rotate-token$/);
      if (method === 'POST' && rotateMatch) {
        const accId = rotateMatch[1];
        const acc = db.prepare('SELECT * FROM trading_accounts WHERE id = ? AND user_id = ?').get(accId, userId);
        if (!acc) return sendJson(res, 404, { error: 'Account not found' });

        const creds = generateCredentials();
        const now = new Date().toISOString();
        db.exec('BEGIN IMMEDIATE;');
        try {
          db.prepare('UPDATE mt5_credentials SET is_active = 0, rotated_at = ? WHERE account_id = ?').run(now, accId);
          db.prepare(
            `INSERT INTO mt5_credentials (id, account_id, token_id, token_hash, signing_secret, is_active, created_at)
             VALUES (?, ?, ?, ?, ?, 1, ?)`
          ).run(`cred_${crypto.randomBytes(6).toString('hex')}`, accId, creds.tokenId, creds.tokenHash, creds.signingSecret, now);
          logAudit(db, { userId, action: 'ROTATE_EA_TOKEN', resourceType: 'trading_account', resourceId: accId, ip });
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }
        return sendJson(res, 200, {
          eaCredentials: { accountId: accId, apiToken: creds.rawToken, signingSecret: creds.signingSecret },
        });
      }

      const logsMatch = pathname.match(/^\/api\/accounts\/([^/]+)\/logs$/);
      if (method === 'GET' && logsMatch) {
        const accId = logsMatch[1];
        const acc = db.prepare('SELECT id FROM trading_accounts WHERE id = ? AND user_id = ?').get(accId, userId);
        if (!acc) return sendJson(res, 404, { error: 'Account not found' });
        const logs = db
          .prepare('SELECT * FROM mt5_sync_logs WHERE account_id = ? ORDER BY id DESC LIMIT 50')
          .all(accId);
        return sendJson(res, 200, { logs });
      }

      const accDeleteMatch = pathname.match(/^\/api\/accounts\/([^/]+)$/);
      if (method === 'DELETE' && accDeleteMatch) {
        const accId = accDeleteMatch[1];
        const resDel = db.prepare('DELETE FROM trading_accounts WHERE id = ? AND user_id = ?').run(accId, userId);
        if (resDel.changes === 0) return sendJson(res, 404, { error: 'Account not found' });
        logAudit(db, { userId, action: 'ACCOUNT_DELETED', resourceType: 'trading_account', resourceId: accId, ip });
        return sendJson(res, 200, { ok: true });
      }

      // =========================================================================
      // TRADES (Manual + MT5 Auto-Synced) & ANALYTICS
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

        const trades = db.prepare(sql).all(...params);
        const tagStmt = db.prepare(
          `SELECT st.id, st.name, st.category
           FROM strategy_tags st
           JOIN trade_strategy_tags tst ON tst.tag_id = st.id
           WHERE tst.trade_id = ?`
        );
        const enriched = trades.map((t) => ({
          ...t,
          tags: tagStmt.all(t.id),
        }));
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
        const slNum = stopLoss != null && stopLoss !== '' ? Number(stopLoss) : null;
        const tpNum = takeProfit != null && takeProfit !== '' ? Number(takeProfit) : null;
        const commNum = Number(commission || 0);
        const swapNum = Number(swap || 0);
        const netNum = Number(netPnl || 0);
        const grossNum = Number((netNum - commNum - swapNum).toFixed(2));
        const pips = exitNum != null ? calculatePips(symbol, dir, entryNum, exitNum) : 0;
        const calcR =
          rMultiple != null && rMultiple !== ''
            ? Number(rMultiple)
            : exitNum != null && slNum != null
            ? calculateRMultiple(dir, entryNum, exitNum, slNum)
            : 0;

        const now = new Date().toISOString();
        const openTs = openedAt || now;
        const closeTs = closedAt || (exitNum != null ? now : null);
        const holdingMinutes =
          closeTs && openTs
            ? Math.max(0, Math.round((new Date(closeTs).getTime() - new Date(openTs).getTime()) / 60000))
            : 0;

        const tradeId = `trd_man_${crypto.randomBytes(8).toString('hex')}`;
        db.exec('BEGIN IMMEDIATE;');
        try {
          db.prepare(
            `INSERT INTO trades (
              id, user_id, account_id, source, symbol, direction, session, timeframe, volume,
              entry_price, exit_price, stop_loss, take_profit, commission, swap, gross_pnl, net_pnl,
              r_multiple, pips, status, opened_at, closed_at, holding_minutes, setup_name, mindset,
              notes, screenshot_before, screenshot_after, is_demo, created_at, updated_at
            ) VALUES (?, ?, ?, 'manual', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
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
            now
          );

          if (Array.isArray(tagIds)) {
            const insertTag = db.prepare('INSERT OR IGNORE INTO trade_strategy_tags (trade_id, tag_id) VALUES (?, ?)');
            for (const tid of tagIds) {
              insertTag.run(tradeId, String(tid));
            }
          }
          db.exec('COMMIT;');
        } catch (err) {
          db.exec('ROLLBACK;');
          throw err;
        }

        const created = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);
        return sendJson(res, 201, { trade: created });
      }

      const tradeMatch = pathname.match(/^\/api\/trades\/([^/]+)$/);
      if (tradeMatch) {
        const tradeId = tradeMatch[1];
        const existing = db.prepare('SELECT * FROM trades WHERE id = ? AND user_id = ?').get(tradeId, userId);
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
          const exitNum = exitPrice != null ? Number(exitPrice) : null;
          const pips = exitNum != null ? calculatePips(symbol, dir, entryNum, exitNum) : existing.pips;
          const now = new Date().toISOString();

          db.exec('BEGIN IMMEDIATE;');
          try {
            db.prepare(
              `UPDATE trades SET
                symbol = ?, direction = ?, session = ?, timeframe = ?, volume = ?,
                entry_price = ?, exit_price = ?, stop_loss = ?, take_profit = ?,
                commission = ?, swap = ?, net_pnl = ?, r_multiple = ?, pips = ?,
                setup_name = ?, mindset = ?, notes = ?, screenshot_before = ?, screenshot_after = ?,
                updated_at = ?
               WHERE id = ? AND user_id = ?`
            ).run(
              String(symbol).toUpperCase(),
              dir,
              String(session),
              String(timeframe),
              Number(volume),
              entryNum,
              exitNum,
              stopLoss != null ? Number(stopLoss) : null,
              takeProfit != null ? Number(takeProfit) : null,
              Number(commission),
              Number(swap),
              Number(netPnl),
              Number(rMultiple),
              pips,
              String(setupName),
              String(mindset),
              String(notes),
              String(screenshotBefore),
              String(screenshotAfter),
              now,
              tradeId,
              userId
            );

            if (Array.isArray(tagIds)) {
              db.prepare('DELETE FROM trade_strategy_tags WHERE trade_id = ?').run(tradeId);
              const insertTag = db.prepare('INSERT OR IGNORE INTO trade_strategy_tags (trade_id, tag_id) VALUES (?, ?)');
              for (const tid of tagIds) {
                insertTag.run(tradeId, String(tid));
              }
            }
            db.exec('COMMIT;');
          } catch (err) {
            db.exec('ROLLBACK;');
            throw err;
          }
          const updated = db.prepare('SELECT * FROM trades WHERE id = ?').get(tradeId);
          return sendJson(res, 200, { trade: updated });
        }

        if (method === 'DELETE') {
          db.prepare('DELETE FROM trades WHERE id = ? AND user_id = ?').run(tradeId, userId);
          return sendJson(res, 200, { ok: true });
        }
      }

      if (method === 'GET' && pathname === '/api/analytics') {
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
        const trades = db.prepare(sql).all(...params);
        const accounts = db.prepare('SELECT * FROM trading_accounts WHERE user_id = ?').all(userId);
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
        const configs = db
          .prepare('SELECT * FROM prop_firm_configs WHERE user_id = ? ORDER BY created_at DESC')
          .all(userId);
        const trades = db.prepare('SELECT * FROM trades WHERE user_id = ?').all(userId);
        const accounts = db.prepare('SELECT * FROM trading_accounts WHERE user_id = ?').all(userId);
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
        const id = `pf_${crypto.randomBytes(8).toString('hex')}`;
        db.prepare(
          `INSERT INTO prop_firm_configs (
            id, user_id, account_id, firm_name, account_label, phase, account_size,
            profit_target_pct, daily_loss_limit_pct, max_drawdown_pct, min_trading_days,
            consistency_rule_pct, expiry_date, status, is_demo, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, ?)`
        ).run(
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
          new Date().toISOString()
        );
        const created = db.prepare('SELECT * FROM prop_firm_configs WHERE id = ?').get(id);
        return sendJson(res, 201, { propFirm: created });
      }

      const pfDelMatch = pathname.match(/^\/api\/prop-firms\/([^/]+)$/);
      if (method === 'DELETE' && pfDelMatch) {
        const resDel = db.prepare('DELETE FROM prop_firm_configs WHERE id = ? AND user_id = ?').run(pfDelMatch[1], userId);
        if (resDel.changes === 0) return sendJson(res, 404, { error: 'Prop firm config not found' });
        return sendJson(res, 200, { ok: true });
      }

      // =========================================================================
      // RISK PROFILE, STRATEGIES, PSYCHOLOGY, BACKTESTING, CALENDAR, REPORTS
      // =========================================================================
      if (method === 'GET' && pathname === '/api/risk-profile') {
        const profile = db.prepare('SELECT * FROM risk_profiles WHERE user_id = ?').get(userId);
        return sendJson(res, 200, { profile });
      }

      if (method === 'PUT' && pathname === '/api/risk-profile') {
        const cur = db.prepare('SELECT * FROM risk_profiles WHERE user_id = ?').get(userId);
        if (!cur) return sendJson(res, 404, { error: 'Risk profile not found' });
        db.prepare(
          `UPDATE risk_profiles SET
            default_risk_pct = ?, max_daily_loss_pct = ?, max_weekly_loss_pct = ?,
            max_drawdown_pct = ?, max_consecutive_losses = ?, max_open_risk_pct = ?,
            daily_loss_alert_pct = ?, require_mindset_review = ?, updated_at = ?
           WHERE user_id = ?`
        ).run(
          Number(body.default_risk_pct ?? cur.default_risk_pct),
          Number(body.max_daily_loss_pct ?? cur.max_daily_loss_pct),
          Number(body.max_weekly_loss_pct ?? cur.max_weekly_loss_pct),
          Number(body.max_drawdown_pct ?? cur.max_drawdown_pct),
          Number(body.max_consecutive_losses ?? cur.max_consecutive_losses),
          Number(body.max_open_risk_pct ?? cur.max_open_risk_pct),
          Number(body.daily_loss_alert_pct ?? cur.daily_loss_alert_pct),
          body.require_mindset_review != null ? (body.require_mindset_review ? 1 : 0) : cur.require_mindset_review,
          new Date().toISOString(),
          userId
        );
        return sendJson(res, 200, { profile: db.prepare('SELECT * FROM risk_profiles WHERE user_id = ?').get(userId) });
      }

      if (method === 'GET' && pathname === '/api/strategies') {
        const tags = db
          .prepare('SELECT * FROM strategy_tags WHERE user_id = ? ORDER BY is_system DESC, name ASC')
          .all(userId);
        return sendJson(res, 200, { tags });
      }

      if (method === 'POST' && pathname === '/api/strategies') {
        const { name, category = 'Custom', description = '' } = body;
        if (!name) return sendJson(res, 400, { error: 'Strategy tag name is required' });
        const id = `tag_${crypto.randomBytes(6).toString('hex')}`;
        db.prepare(
          'INSERT INTO strategy_tags (id, user_id, name, category, description, is_system) VALUES (?, ?, ?, ?, ?, 0)'
        ).run(id, userId, String(name).trim(), String(category), String(description));
        return sendJson(res, 201, { tag: db.prepare('SELECT * FROM strategy_tags WHERE id = ?').get(id) });
      }

      if (method === 'GET' && pathname === '/api/psychology') {
        const records = db
          .prepare('SELECT * FROM psychology_records WHERE user_id = ? ORDER BY created_at DESC')
          .all(userId);
        return sendJson(res, 200, { records });
      }

      if (method === 'POST' && pathname === '/api/psychology') {
        const id = `psy_${crypto.randomBytes(8).toString('hex')}`;
        db.prepare(
          `INSERT INTO psychology_records (
            id, user_id, trade_id, pre_trade_checklist_json, emotional_state, discipline_score,
            fomo_flag, revenge_flag, overtrading_flag, fear_greed_score, mistake_category, review_notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
          new Date().toISOString()
        );
        return sendJson(res, 201, { record: db.prepare('SELECT * FROM psychology_records WHERE id = ?').get(id) });
      }

      if (method === 'GET' && pathname === '/api/backtesting') {
        const sessions = db
          .prepare('SELECT * FROM backtesting_sessions WHERE user_id = ? ORDER BY created_at DESC')
          .all(userId);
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
        db.prepare(
          `INSERT INTO backtesting_sessions (
            id, user_id, name, symbol, timeframe, strategy_tag, market_condition,
            entry_price, exit_price, stop_loss, take_profit, total_trades, wins,
            net_r, net_pnl, notes, screenshot_url, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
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
          new Date().toISOString()
        );
        return sendJson(res, 201, { session: db.prepare('SELECT * FROM backtesting_sessions WHERE id = ?').get(id) });
      }

      if (method === 'GET' && pathname === '/api/daily-journals') {
        const journals = db
          .prepare('SELECT * FROM daily_journals WHERE user_id = ? ORDER BY journal_date DESC')
          .all(userId);
        return sendJson(res, 200, { journals });
      }

      if (method === 'PUT' && pathname === '/api/daily-journals') {
        const { journalDate, bias = 'Neutral', marketNotes = '', lessonsLearned = '', mood = 'Focused' } = body;
        if (!journalDate) return sendJson(res, 400, { error: 'journalDate is required' });
        const id = `dj_${userId}_${journalDate}`;
        db.prepare(
          `INSERT INTO daily_journals (id, user_id, journal_date, bias, market_notes, lessons_learned, mood, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(user_id, journal_date) DO UPDATE SET
             bias = excluded.bias,
             market_notes = excluded.market_notes,
             lessons_learned = excluded.lessons_learned,
             mood = excluded.mood,
             updated_at = excluded.updated_at`
        ).run(id, userId, String(journalDate), String(bias), String(marketNotes), String(lessonsLearned), String(mood), new Date().toISOString());
        return sendJson(res, 200, { journal: db.prepare('SELECT * FROM daily_journals WHERE id = ?').get(id) });
      }

      if (method === 'GET' && pathname === '/api/reports/export') {
        const trades = db.prepare('SELECT * FROM trades WHERE user_id = ? ORDER BY opened_at DESC').all(userId);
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
  });

  return { server, db };
}

// Start standalone server when executed directly
if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('server.mjs')) {
  const port = Number(process.env.PORT || 4000);
  const { server } = createKilajoApp();
  server.listen(port, () => {
    console.log(`KILAJO API listening on http://localhost:${port}`);
  });
}
