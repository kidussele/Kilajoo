import { ensureUserAndDefaults } from './db.mjs';
import { generateCredentials } from './security.mjs';

export function seedDemoEnvironment(db, user) {
  const now = new Date().toISOString();
  ensureUserAndDefaults(db, user);

  db.exec('BEGIN IMMEDIATE;');
  try {
    // Clear any existing demo rows for this user first
    db.prepare('DELETE FROM trades WHERE user_id = ? AND is_demo = 1').run(user.id);
    db.prepare('DELETE FROM prop_firm_configs WHERE user_id = ? AND is_demo = 1').run(user.id);
    db.prepare('DELETE FROM trading_accounts WHERE user_id = ? AND is_demo = 1').run(user.id);

    const accId = `acc_demo_${user.id}`;
    db.prepare(
      `INSERT INTO trading_accounts (
        id, user_id, label, broker_name, server_name, account_number, account_type,
        currency, leverage, initial_balance, current_balance, current_equity,
        status, last_sync_at, is_demo, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'USD', 100, 100000, 106840.50, 106840.50, 'connected', ?, 1, ?)`
    ).run(accId, user.id, 'FTMO $100K Demo', 'FTMO', 'FTMO-Demo', '482910', 'Prop Firm', now, now);

    const creds = generateCredentials();
    db.prepare(
      `INSERT INTO mt5_credentials (id, account_id, token_id, token_hash, signing_secret, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(`cred_demo_${user.id}`, accId, creds.tokenId, creds.tokenHash, creds.signingSecret, now);

    db.prepare(
      `INSERT INTO prop_firm_configs (
        id, user_id, account_id, firm_name, account_label, phase, account_size,
        profit_target_pct, daily_loss_limit_pct, max_drawdown_pct, min_trading_days,
        consistency_rule_pct, status, is_demo, created_at
      ) VALUES (?, ?, ?, 'FTMO', 'FTMO $100K (#482910)', 'Evaluation Phase 1', 100000, 10, 5, 10, 4, NULL, 'active', 1, ?)`
    ).run(`pf_demo_${user.id}`, user.id, accId, now);

    const demoTrades = [
      {
        id: `trd_demo_${user.id}_1`,
        symbol: 'EUR/USD',
        direction: 'LONG',
        session: 'London',
        timeframe: 'M15',
        volume: 2.0,
        entry: 1.0842,
        exit: 1.0895,
        sl: 1.0822,
        tp: 1.0895,
        comm: -17.5,
        gross: 2667.5,
        net: 2650.0,
        r: 2.65,
        pips: 53.0,
        opened: '2026-12-02T08:15:00Z',
        closed: '2026-12-02T11:30:00Z',
        mins: 195,
        setup: 'London Sweep',
        mindset: 'Calm',
        notes: 'Waited for Asian session low sweep at 08:15 London. Entered on 15m displacement close.',
      },
      {
        id: `trd_demo_${user.id}_2`,
        symbol: 'XAU/USD',
        direction: 'SHORT',
        session: 'New York',
        timeframe: 'M15',
        volume: 1.5,
        entry: 2648.5,
        exit: 2630.5,
        sl: 2658.5,
        tp: 2630.5,
        comm: -12.0,
        gross: 1812.0,
        net: 1800.0,
        r: 1.8,
        pips: 180.0,
        opened: '2026-12-01T14:30:00Z',
        closed: '2026-12-01T16:45:00Z',
        mins: 135,
        setup: 'NY Liquidity Grab',
        mindset: 'Patient',
        notes: 'Swept prior day high at NY open, rejected 1H bearish OB cleanly.',
      },
      {
        id: `trd_demo_${user.id}_3`,
        symbol: 'GBP/JPY',
        direction: 'LONG',
        session: 'London',
        timeframe: 'M5',
        volume: 1.0,
        entry: 191.42,
        exit: 190.92,
        sl: 190.92,
        tp: 192.42,
        comm: -10.5,
        gross: -989.5,
        net: -1000.0,
        r: -1.0,
        pips: -50.0,
        opened: '2026-11-30T07:50:00Z',
        closed: '2026-11-30T08:35:00Z',
        mins: 45,
        setup: 'Pre-News Chase',
        mindset: 'FOMO',
        notes: 'Chased breakout 10m before UK CPI release without waiting for 15m close.',
      },
      {
        id: `trd_demo_${user.id}_4`,
        symbol: 'USD/CAD',
        direction: 'SHORT',
        session: 'New York',
        timeframe: 'H1',
        volume: 2.5,
        entry: 1.4065,
        exit: 1.3997,
        sl: 1.4085,
        tp: 1.3997,
        comm: -21.0,
        gross: 3411.5,
        net: 3390.5,
        r: 3.39,
        pips: 68.0,
        opened: '2026-11-29T13:30:00Z',
        closed: '2026-11-29T18:10:00Z',
        mins: 280,
        setup: '4H Structure Break',
        mindset: 'Disciplined',
        notes: '4H MSB confirmed at NY AM open; held full position to daily liquidity target.',
      },
    ];

    const insertTrade = db.prepare(
      `INSERT INTO trades (
        id, user_id, account_id, source, symbol, direction, session, timeframe, volume,
        entry_price, exit_price, stop_loss, take_profit, commission, swap, gross_pnl, net_pnl,
        r_multiple, pips, status, opened_at, closed_at, holding_minutes, setup_name, mindset,
        notes, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, 'demo', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'closed', ?, ?, ?, ?, ?, ?, 1, ?, ?)`
    );

    for (const t of demoTrades) {
      insertTrade.run(
        t.id,
        user.id,
        accId,
        t.symbol,
        t.direction,
        t.session,
        t.timeframe,
        t.volume,
        t.entry,
        t.exit,
        t.sl,
        t.tp,
        t.comm,
        t.gross,
        t.net,
        t.r,
        t.pips,
        t.opened,
        t.closed,
        t.mins,
        t.setup,
        t.mindset,
        t.notes,
        now,
        now
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}
