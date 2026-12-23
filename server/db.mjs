import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const SYSTEM_ICT_TAGS = [
  { name: 'MSS', category: 'Structure', description: 'Market Structure Shift' },
  { name: 'BOS', category: 'Structure', description: 'Break of Structure' },
  { name: 'CHoCH', category: 'Structure', description: 'Change of Character' },
  { name: 'FVG', category: 'PD Array', description: 'Fair Value Gap' },
  { name: 'OB', category: 'PD Array', description: 'Order Block' },
  { name: 'BB', category: 'PD Array', description: 'Breaker Block' },
  { name: 'OTE', category: 'Execution', description: 'Optimal Trade Entry (0.618–0.786)' },
  { name: 'Liquidity Sweep', category: 'Liquidity', description: 'Stop-run / Liquidity Sweep' },
  { name: 'Premium/Discount', category: 'Context', description: 'Dealing Range Premium or Discount' },
  { name: 'PDH/PDL', category: 'Liquidity', description: 'Previous Day High / Low' },
  { name: 'Asian Session', category: 'Session', description: 'Tokyo / Asian Range' },
  { name: 'London Session', category: 'Session', description: 'London Killzone' },
  { name: 'New York Session', category: 'Session', description: 'New York Killzone' },
];

export function openDatabase(dbPath = path.resolve(process.cwd(), 'data', 'kilajo.sqlite')) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  runMigrations(db);
  return db;
}

export function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    db.prepare('SELECT name FROM migrations').all().map((row) => row.name)
  );

  const migrations = [
    {
      name: '001_initial_schema',
      sql: `
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          picture TEXT,
          provider TEXT NOT NULL DEFAULT 'email',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS trading_accounts (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          label TEXT NOT NULL,
          broker_name TEXT NOT NULL,
          server_name TEXT NOT NULL,
          account_number TEXT NOT NULL,
          account_type TEXT NOT NULL DEFAULT 'Personal',
          currency TEXT NOT NULL DEFAULT 'USD',
          leverage INTEGER NOT NULL DEFAULT 100,
          initial_balance REAL NOT NULL DEFAULT 0,
          current_balance REAL NOT NULL DEFAULT 0,
          current_equity REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'disconnected',
          last_sync_at TEXT,
          last_error TEXT,
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          UNIQUE(user_id, server_name, account_number)
        );

        CREATE TABLE IF NOT EXISTS mt5_credentials (
          id TEXT PRIMARY KEY,
          account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
          token_id TEXT NOT NULL UNIQUE,
          token_hash TEXT NOT NULL,
          signing_secret TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          rotated_at TEXT
        );

        CREATE TABLE IF NOT EXISTS mt5_sync_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
          event_type TEXT NOT NULL,
          status TEXT NOT NULL,
          message TEXT NOT NULL,
          deals_processed INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS used_nonces (
          account_id TEXT NOT NULL,
          nonce TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          PRIMARY KEY (account_id, nonce)
        );

        CREATE TABLE IF NOT EXISTS prop_firm_configs (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          account_id TEXT REFERENCES trading_accounts(id) ON DELETE SET NULL,
          firm_name TEXT NOT NULL,
          account_label TEXT NOT NULL,
          phase TEXT NOT NULL DEFAULT 'Evaluation Phase 1',
          account_size REAL NOT NULL,
          profit_target_pct REAL NOT NULL DEFAULT 10,
          daily_loss_limit_pct REAL NOT NULL DEFAULT 5,
          max_drawdown_pct REAL NOT NULL DEFAULT 10,
          min_trading_days INTEGER NOT NULL DEFAULT 4,
          consistency_rule_pct REAL,
          expiry_date TEXT,
          status TEXT NOT NULL DEFAULT 'active',
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS orders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
          ticket TEXT NOT NULL,
          symbol TEXT NOT NULL,
          order_type TEXT NOT NULL,
          state TEXT NOT NULL,
          volume REAL NOT NULL,
          price_open REAL NOT NULL,
          sl REAL,
          tp REAL,
          placed_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(account_id, ticket)
        );

        CREATE TABLE IF NOT EXISTS positions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
          position_id TEXT NOT NULL,
          symbol TEXT NOT NULL,
          direction TEXT NOT NULL,
          volume_open REAL NOT NULL,
          volume_closed REAL NOT NULL DEFAULT 0,
          open_price REAL NOT NULL,
          close_price REAL,
          sl REAL,
          tp REAL,
          status TEXT NOT NULL DEFAULT 'open',
          opened_at TEXT NOT NULL,
          closed_at TEXT,
          UNIQUE(account_id, position_id)
        );

        CREATE TABLE IF NOT EXISTS deals (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
          deal_ticket TEXT NOT NULL,
          position_id TEXT NOT NULL,
          order_ticket TEXT,
          symbol TEXT NOT NULL,
          direction TEXT NOT NULL,
          entry_type TEXT NOT NULL,
          volume REAL NOT NULL,
          price REAL NOT NULL,
          commission REAL NOT NULL DEFAULT 0,
          swap REAL NOT NULL DEFAULT 0,
          profit REAL NOT NULL DEFAULT 0,
          executed_at TEXT NOT NULL,
          raw_json TEXT,
          UNIQUE(account_id, deal_ticket)
        );

        CREATE TABLE IF NOT EXISTS trades (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          account_id TEXT REFERENCES trading_accounts(id) ON DELETE SET NULL,
          source TEXT NOT NULL DEFAULT 'manual',
          external_position_id TEXT,
          symbol TEXT NOT NULL,
          direction TEXT NOT NULL,
          session TEXT NOT NULL DEFAULT 'London',
          timeframe TEXT NOT NULL DEFAULT 'M15',
          volume REAL NOT NULL DEFAULT 1.0,
          entry_price REAL NOT NULL,
          exit_price REAL,
          stop_loss REAL,
          take_profit REAL,
          commission REAL NOT NULL DEFAULT 0,
          swap REAL NOT NULL DEFAULT 0,
          gross_pnl REAL NOT NULL DEFAULT 0,
          net_pnl REAL NOT NULL DEFAULT 0,
          r_multiple REAL NOT NULL DEFAULT 0,
          pips REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'closed',
          opened_at TEXT NOT NULL,
          closed_at TEXT,
          holding_minutes INTEGER NOT NULL DEFAULT 0,
          setup_name TEXT DEFAULT '',
          mindset TEXT DEFAULT 'Calm',
          notes TEXT DEFAULT '',
          screenshot_before TEXT DEFAULT '',
          screenshot_after TEXT DEFAULT '',
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(account_id, external_position_id)
        );

        CREATE TABLE IF NOT EXISTS trade_executions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
          deal_ticket TEXT NOT NULL,
          execution_type TEXT NOT NULL,
          volume REAL NOT NULL,
          price REAL NOT NULL,
          commission REAL NOT NULL DEFAULT 0,
          swap REAL NOT NULL DEFAULT 0,
          profit REAL NOT NULL DEFAULT 0,
          executed_at TEXT NOT NULL,
          UNIQUE(trade_id, deal_ticket)
        );

        CREATE TABLE IF NOT EXISTS strategy_tags (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Custom',
          description TEXT DEFAULT '',
          is_system INTEGER NOT NULL DEFAULT 0,
          UNIQUE(user_id, name)
        );

        CREATE TABLE IF NOT EXISTS trade_strategy_tags (
          trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES strategy_tags(id) ON DELETE CASCADE,
          PRIMARY KEY (trade_id, tag_id)
        );

        CREATE TABLE IF NOT EXISTS psychology_records (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          trade_id TEXT REFERENCES trades(id) ON DELETE CASCADE,
          pre_trade_checklist_json TEXT DEFAULT '{}',
          emotional_state TEXT NOT NULL DEFAULT 'Calm',
          discipline_score INTEGER NOT NULL DEFAULT 80,
          fomo_flag INTEGER NOT NULL DEFAULT 0,
          revenge_flag INTEGER NOT NULL DEFAULT 0,
          overtrading_flag INTEGER NOT NULL DEFAULT 0,
          fear_greed_score INTEGER NOT NULL DEFAULT 50,
          mistake_category TEXT DEFAULT 'None',
          review_notes TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS risk_profiles (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL DEFAULT 'Default Risk Profile',
          default_risk_pct REAL NOT NULL DEFAULT 0.5,
          max_daily_loss_pct REAL NOT NULL DEFAULT 5.0,
          max_weekly_loss_pct REAL NOT NULL DEFAULT 8.0,
          max_drawdown_pct REAL NOT NULL DEFAULT 10.0,
          max_consecutive_losses INTEGER NOT NULL DEFAULT 3,
          max_open_risk_pct REAL NOT NULL DEFAULT 2.0,
          daily_loss_alert_pct REAL NOT NULL DEFAULT 75.0,
          require_mindset_review INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL,
          UNIQUE(user_id)
        );

        CREATE TABLE IF NOT EXISTS backtesting_sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          symbol TEXT NOT NULL,
          timeframe TEXT NOT NULL,
          strategy_tag TEXT NOT NULL,
          market_condition TEXT NOT NULL DEFAULT 'Trending',
          entry_price REAL,
          exit_price REAL,
          stop_loss REAL,
          take_profit REAL,
          total_trades INTEGER NOT NULL DEFAULT 0,
          wins INTEGER NOT NULL DEFAULT 0,
          net_r REAL NOT NULL DEFAULT 0,
          net_pnl REAL NOT NULL DEFAULT 0,
          notes TEXT DEFAULT '',
          screenshot_url TEXT DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS daily_journals (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          journal_date TEXT NOT NULL,
          bias TEXT DEFAULT 'Neutral',
          market_notes TEXT DEFAULT '',
          lessons_learned TEXT DEFAULT '',
          mood TEXT DEFAULT 'Focused',
          updated_at TEXT NOT NULL,
          UNIQUE(user_id, journal_date)
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT,
          action TEXT NOT NULL,
          resource_type TEXT NOT NULL,
          resource_id TEXT,
          details TEXT,
          ip_address TEXT,
          created_at TEXT NOT NULL
        );
      `,
    },
    {
      name: '002_mt5_screenshots',
      sql: `
        ALTER TABLE trades ADD COLUMN mt5_screenshot_before TEXT DEFAULT '';
        ALTER TABLE trades ADD COLUMN mt5_screenshot_after TEXT DEFAULT '';
      `,
    },
  ];

  for (const m of migrations) {
    if (!applied.has(m.name)) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(m.sql);
        db.prepare('INSERT INTO migrations (name, applied_at) VALUES (?, ?)').run(
          m.name,
          new Date().toISOString()
        );
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }
}

export function ensureUserAndDefaults(db, { id, email, name, picture = null, provider = 'email' }) {
  const now = new Date().toISOString();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) {
    db.prepare(
      'INSERT INTO users (id, email, name, picture, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, email, name, picture, provider, now);
  } else {
    db.prepare('UPDATE users SET name = ?, email = ?, picture = ? WHERE id = ?').run(
      name,
      email,
      picture,
      id
    );
  }

  const profile = db.prepare('SELECT id FROM risk_profiles WHERE user_id = ?').get(id);
  if (!profile) {
    db.prepare(
      `INSERT INTO risk_profiles (
        id, user_id, name, default_risk_pct, max_daily_loss_pct, max_weekly_loss_pct,
        max_drawdown_pct, max_consecutive_losses, max_open_risk_pct, daily_loss_alert_pct,
        require_mindset_review, updated_at
      ) VALUES (?, ?, ?, 0.5, 5.0, 8.0, 10.0, 3, 2.0, 75.0, 1, ?)`
    ).run(`rp_${id}`, id, 'Default Risk Profile', now);
  }

  const insertTag = db.prepare(
    'INSERT OR IGNORE INTO strategy_tags (id, user_id, name, category, description, is_system) VALUES (?, ?, ?, ?, ?, 1)'
  );
  for (const tag of SYSTEM_ICT_TAGS) {
    const slug = tag.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    insertTag.run(`tag_${id}_${slug}`, id, tag.name, tag.category, tag.description);
  }

  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}
