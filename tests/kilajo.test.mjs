import test from 'node:test';
import assert from 'node:assert/strict';
import { createKilajoApp } from '../server/server.mjs';
import { signPayload } from '../server/security.mjs';
import { toPostgresSchema, toPostgresSql } from '../server/dbClient.mjs';

async function startTestServer() {
  const { server, db } = createKilajoApp(':memory:');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  return {
    baseUrl,
    db,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          db.close();
          resolve();
        });
      }),
  };
}

function makeEaHeaders(accountId, apiToken, signingSecret, bodyObj, nonce = `n_${Math.random()}`) {
  const rawBody = JSON.stringify(bodyObj);
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = signPayload(signingSecret, ts, nonce, rawBody);
  return {
    rawBody,
    headers: {
      'Content-Type': 'application/json',
      'X-Kilajo-Account': accountId,
      'X-Kilajo-Token': apiToken,
      'X-Kilajo-Timestamp': ts,
      'X-Kilajo-Nonce': nonce,
      'X-Kilajo-Signature': sig,
    },
  };
}

test('Full KILAJO workflow: MT5 EA sync, partial close aggregation, idempotency, security & analytics', async () => {
  const app = await startTestServer();
  try {
    // 1. Bootstrap User A and User B sessions
    const resUserA = await fetch(`${app.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'user_a', email: 'a@kilajo.test', name: 'Trader A' }),
    });
    assert.equal(resUserA.status, 200);

    const resUserB = await fetch(`${app.baseUrl}/api/auth/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'user_b', email: 'b@kilajo.test', name: 'Trader B' }),
    });
    assert.equal(resUserB.status, 200);

    // 2. Register MT5 account for User A
    const regRes = await fetch(`${app.baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'user_a' },
      body: JSON.stringify({
        label: 'FTMO 100K',
        brokerName: 'FTMO',
        serverName: 'FTMO-Server3',
        accountNumber: '482910',
        accountType: 'Prop Firm',
        initialBalance: 100000,
      }),
    });
    assert.equal(regRes.status, 201);
    const { account, eaCredentials } = await regRes.json();
    assert.ok(eaCredentials.apiToken);
    assert.ok(eaCredentials.signingSecret);

    // 3. Reject unsigned / invalid EA request
    const badEa = await fetch(`${app.baseUrl}/api/mt5/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ balance: 100000, equity: 100000 }),
    });
    assert.equal(badEa.status, 401);

    // 4. Valid EA heartbeat & replay protection
    const hb = makeEaHeaders(account.id, eaCredentials.apiToken, eaCredentials.signingSecret, {
      balance: 100000,
      equity: 100000,
      currency: 'USD',
      leverage: 100,
    }, 'nonce_hb_1');
    const hbRes = await fetch(`${app.baseUrl}/api/mt5/heartbeat`, {
      method: 'POST',
      headers: hb.headers,
      body: hb.rawBody,
    });
    assert.equal(hbRes.status, 200);

    const replayRes = await fetch(`${app.baseUrl}/api/mt5/heartbeat`, {
      method: 'POST',
      headers: hb.headers,
      body: hb.rawBody,
    });
    assert.equal(replayRes.status, 409);

    // 5. Partial close & multiple deal aggregation + rejected order filtering
    const dealsPayload = {
      balance: 101486,
      equity: 101486,
      orders: [
        { ticket: '9001', symbol: 'EURUSD', orderType: 'BUY_LIMIT', state: 'REJECTED', volume: 2.0, priceOpen: 1.08 },
      ],
      positions: [
        { positionId: '55001', symbol: 'EURUSD', direction: 'LONG', volume: 2.0, openPrice: 1.084, sl: 1.082, tp: 1.089, status: 'open' },
      ],
      deals: [
        { dealTicket: '7001', positionId: '55001', orderTicket: '8001', symbol: 'EURUSD', direction: 'LONG', entryType: 'IN', volume: 2.0, price: 1.084, commission: -7.0, swap: 0, profit: 0, executedAt: '2026-12-01T08:00:00Z' },
        { dealTicket: '7002', positionId: '55001', orderTicket: '8002', symbol: 'EURUSD', direction: 'LONG', entryType: 'OUT', volume: 1.0, price: 1.087, commission: -3.5, swap: 0, profit: 300, executedAt: '2026-12-01T09:00:00Z' },
        { dealTicket: '7003', positionId: '55001', orderTicket: '8003', symbol: 'EURUSD', direction: 'LONG', entryType: 'OUT', volume: 1.0, price: 1.090, commission: -3.5, swap: -2.0, profit: 1202, executedAt: '2026-12-01T10:30:00Z' },
      ],
    };

    const sync1 = makeEaHeaders(account.id, eaCredentials.apiToken, eaCredentials.signingSecret, dealsPayload);
    const sync1Res = await fetch(`${app.baseUrl}/api/mt5/sync-event`, {
      method: 'POST',
      headers: sync1.headers,
      body: sync1.rawBody,
    });
    assert.equal(sync1Res.status, 200);
    const sync1Json = await sync1Res.json();
    assert.equal(sync1Json.dealsProcessed, 3);

    // Historical reconciliation with the exact same deals must prevent duplicates
    const syncDup = makeEaHeaders(account.id, eaCredentials.apiToken, eaCredentials.signingSecret, dealsPayload);
    const syncDupRes = await fetch(`${app.baseUrl}/api/mt5/sync-history`, {
      method: 'POST',
      headers: syncDup.headers,
      body: syncDup.rawBody,
    });
    assert.equal(syncDupRes.status, 200);
    const syncDupJson = await syncDupRes.json();
    assert.equal(syncDupJson.dealsProcessed, 0);

    // Verify aggregated trade record (1 trade, closed, net_pnl = 1502 - 14 - 2 = 1486)
    const tradesRes = await fetch(`${app.baseUrl}/api/trades`, {
      headers: { 'X-User-Id': 'user_a' },
    });
    const { trades } = await tradesRes.json();
    assert.equal(trades.length, 1);
    assert.equal(trades[0].status, 'closed');
    assert.equal(trades[0].net_pnl, 1486);
    assert.equal(trades[0].commission, -14);
    assert.equal(trades[0].swap, -2);

    // 6. User data isolation: User B sees 0 trades and cannot access User A's logs
    const userBTrades = await fetch(`${app.baseUrl}/api/trades`, {
      headers: { 'X-User-Id': 'user_b' },
    });
    const userBJson = await userBTrades.json();
    assert.equal(userBJson.trades.length, 0);

    const userBLogs = await fetch(`${app.baseUrl}/api/accounts/${account.id}/logs`, {
      headers: { 'X-User-Id': 'user_b' },
    });
    assert.equal(userBLogs.status, 404);

    // 7. Manual trade entry + Analytics accuracy
    const manRes = await fetch(`${app.baseUrl}/api/trades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'user_a' },
      body: JSON.stringify({
        accountId: account.id,
        symbol: 'GBP/JPY',
        direction: 'SHORT',
        entryPrice: 191.5,
        exitPrice: 192.0,
        stopLoss: 192.0,
        netPnl: -500,
        rMultiple: -1.0,
        setupName: 'MSS + FVG',
      }),
    });
    assert.equal(manRes.status, 201);

    const anaRes = await fetch(`${app.baseUrl}/api/analytics`, {
      headers: { 'X-User-Id': 'user_a' },
    });
    const ana = await anaRes.json();
    assert.equal(ana.summary.totalTrades, 2);
    assert.equal(ana.summary.winRate, 50);
    assert.equal(ana.summary.netPnl, 986);
    assert.equal(ana.summary.profitFactor, 2.97);

    // 8. Prop firm evaluation
    const pfCreate = await fetch(`${app.baseUrl}/api/prop-firms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'user_a' },
      body: JSON.stringify({
        accountId: account.id,
        firmName: 'FTMO',
        accountLabel: 'FTMO 100K',
        accountSize: 100000,
        profitTargetPct: 10,
        dailyLossLimitPct: 5,
        maxDrawdownPct: 10,
        minTradingDays: 4,
      }),
    });
    assert.equal(pfCreate.status, 201);

    const pfList = await fetch(`${app.baseUrl}/api/prop-firms`, {
      headers: { 'X-User-Id': 'user_a' },
    });
    const { propFirms } = await pfList.json();
    assert.equal(propFirms.length, 1);
    assert.equal(propFirms[0].netPnl, 986);
    assert.equal(propFirms[0].computedStatus, 'On Track');

    // 9. Token rotation invalidates old token
    const rotRes = await fetch(`${app.baseUrl}/api/accounts/${account.id}/rotate-token`, {
      method: 'POST',
      headers: { 'X-User-Id': 'user_a' },
    });
    assert.equal(rotRes.status, 200);

    const oldTokenHb = makeEaHeaders(account.id, eaCredentials.apiToken, eaCredentials.signingSecret, {
      balance: 101486,
      equity: 101486,
    });
    const oldTokenRes = await fetch(`${app.baseUrl}/api/mt5/heartbeat`, {
      method: 'POST',
      headers: oldTokenHb.headers,
      body: oldTokenHb.rawBody,
    });
    assert.equal(oldTokenRes.status, 401);

    // 10. Separated accounts isolation & R:R calculation accuracy
    const regAcc2 = await fetch(`${app.baseUrl}/api/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'user_a' },
      body: JSON.stringify({
        label: 'Personal 10K',
        brokerName: 'ICMarkets',
        serverName: 'ICMarkets-Live',
        accountNumber: '998877',
        accountType: 'Personal',
        initialBalance: 10000,
      }),
    });
    assert.equal(regAcc2.status, 201);
    const { account: acc2, eaCredentials: acc2Creds } = await regAcc2.json();

    // Log a manual trade on Account 2 with Entry=1.0840, Exit=1.0880, SL=1.0820 -> exact 2.00R
    // Even if stale rMultiple=9.99 is passed, server computes exact 2.00R from Entry/Exit/SL
    const acc2Trade = await fetch(`${app.baseUrl}/api/trades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'user_a' },
      body: JSON.stringify({
        accountId: acc2.id,
        symbol: 'EUR/USD',
        direction: 'LONG',
        entryPrice: 1.084,
        exitPrice: 1.088,
        stopLoss: 1.082,
        netPnl: 400,
        rMultiple: 9.99,
      }),
    });
    assert.equal(acc2Trade.status, 201);
    const { trade: createdAcc2Trade } = await acc2Trade.json();
    assert.equal(createdAcc2Trade.r_multiple, 2);

    // Analytics filtered to Account 2 must ONLY include Account 2's startingBalance (10000) & trade (400)
    const anaAcc2Res = await fetch(`${app.baseUrl}/api/analytics?accountId=${acc2.id}`, {
      headers: { 'X-User-Id': 'user_a' },
    });
    const anaAcc2 = await anaAcc2Res.json();
    assert.equal(anaAcc2.summary.startingBalance, 10000);
    assert.equal(anaAcc2.summary.totalTrades, 1);
    assert.equal(anaAcc2.summary.netPnl, 400);
    assert.equal(anaAcc2.summary.returnPct, 4);

    // Analytics filtered to Account 1 must still only include Account 1's startingBalance (100000) & 2 trades
    const anaAcc1Res = await fetch(`${app.baseUrl}/api/analytics?accountId=${account.id}`, {
      headers: { 'X-User-Id': 'user_a' },
    });
    const anaAcc1 = await anaAcc1Res.json();
    assert.equal(anaAcc1.summary.startingBalance, 100000);
    assert.equal(anaAcc1.summary.totalTrades, 2);
    assert.equal(anaAcc1.summary.netPnl, 986);

    // 11. MT5 historical deals carrying SL and TP directly (without open position entry) save SL/TP and compute R:R
    const histDealWithSlTp = makeEaHeaders(acc2.id, acc2Creds.apiToken, acc2Creds.signingSecret, {
      balance: 102086,
      equity: 102086,
      deals: [
        { dealTicket: '7101', positionId: '56001', orderTicket: '8101', symbol: 'EURUSD', direction: 'LONG', entryType: 'IN', volume: 1.0, price: 1.085, sl: 1.084, tp: 1.088, commission: 0, swap: 0, profit: 0, executedAt: '2026-12-02T08:00:00Z' },
        { dealTicket: '7102', positionId: '56001', orderTicket: '8102', symbol: 'EURUSD', direction: 'LONG', entryType: 'OUT', volume: 1.0, price: 1.088, sl: 1.084, tp: 1.088, commission: 0, swap: 0, profit: 600, executedAt: '2026-12-02T09:00:00Z' },
      ],
    });
    const histRes = await fetch(`${app.baseUrl}/api/mt5/sync-history`, {
      method: 'POST',
      headers: histDealWithSlTp.headers,
      body: histDealWithSlTp.rawBody,
    });
    assert.equal(histRes.status, 200);
    const tradesAfterHist = await (await fetch(`${app.baseUrl}/api/trades?accountId=${acc2.id}`, {
      headers: { 'X-User-Id': 'user_a' },
    })).json();
    const mt5HistTrade = tradesAfterHist.trades.find((t) => t.external_position_id === '56001');
    assert.ok(mt5HistTrade);
    assert.equal(mt5HistTrade.stop_loss, 1.084);
    assert.equal(mt5HistTrade.take_profit, 1.088);
    assert.equal(mt5HistTrade.r_multiple, 3);

    // 12. Account login mismatch guard rejects cross-account sync with 403
    const mismatchHb = makeEaHeaders(acc2.id, acc2Creds.apiToken, acc2Creds.signingSecret, {
      accountNumber: '111111',
      balance: 999999,
      equity: 999999,
    });
    const mismatchRes = await fetch(`${app.baseUrl}/api/mt5/heartbeat`, {
      method: 'POST',
      headers: mismatchHb.headers,
      body: mismatchHb.rawBody,
    });
    assert.equal(mismatchRes.status, 403);

    // 13. PostgreSQL SQL/Schema translator checks & trailed SL R:R guard
    assert.match(toPostgresSchema('id INTEGER PRIMARY KEY AUTOINCREMENT, bal REAL'), /BIGSERIAL PRIMARY KEY.*DOUBLE PRECISION/);
    assert.equal(
      toPostgresSql('INSERT OR IGNORE INTO strategy_tags (id, name) VALUES (?, ?)'),
      'INSERT INTO strategy_tags (id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING'
    );

    // Trailed SL above entry on LONG (e.g. Entry=1.06729, SL=1.06734, Exit=1.0704) must NOT inflate R to 62.20
    const trailedRes = await fetch(`${app.baseUrl}/api/trades`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': 'user_a' },
      body: JSON.stringify({
        accountId: acc2.id,
        symbol: 'EURUSD',
        direction: 'LONG',
        entryPrice: 1.06729,
        exitPrice: 1.0704,
        stopLoss: 1.06734,
        takeProfit: 1.0704,
        netPnl: 306,
      }),
    });
    assert.equal(trailedRes.status, 201);
    const { trade: trailedTrade } = await trailedRes.json();
    assert.equal(trailedTrade.r_multiple, 0);
  } finally {
    await app.close();
  }
});
