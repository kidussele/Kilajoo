import { createClient } from '@libsql/client';
import pg from 'pg';
import { openDatabase, SYSTEM_ICT_TAGS } from './db.mjs';

export function toPostgresSchema(sql) {
  return sql
    .replace(/INTEGER PRIMARY KEY(\s+AUTOINCREMENT)?/gi, 'BIGSERIAL PRIMARY KEY')
    .replace(/\bREAL\b/g, 'DOUBLE PRECISION');
}

export function toPostgresSql(sql) {
  let out = sql;
  const hasInsertIgnore = /^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(out);
  if (hasInsertIgnore) {
    out = out.replace(/^\s*INSERT\s+OR\s+IGNORE\s+INTO\b/i, 'INSERT INTO');
  }

  // Replace ? placeholders outside single-quoted literals with $1, $2, ...
  let idx = 0;
  let inSingleQuote = false;
  let converted = '';
  for (let i = 0; i < out.length; i += 1) {
    const ch = out[i];
    if (ch === "'") {
      if (inSingleQuote && out[i + 1] === "'") {
        converted += "''";
        i += 1;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      converted += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      converted += `$${idx}`;
    } else {
      converted += ch;
    }
  }

  if (hasInsertIgnore && !/\bON\s+CONFLICT\b/i.test(converted)) {
    converted = `${converted.trimEnd()} ON CONFLICT DO NOTHING`;
  }
  return converted;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS migrations (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    applied_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    picture TEXT,
    provider TEXT NOT NULL DEFAULT 'email',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS trading_accounts (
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
  )`,
  `CREATE TABLE IF NOT EXISTS mt5_credentials (
    id TEXT PRIMARY KEY,
    account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    token_id TEXT NOT NULL UNIQUE,
    token_hash TEXT NOT NULL,
    signing_secret TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    rotated_at TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS mt5_sync_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    account_id TEXT NOT NULL REFERENCES trading_accounts(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT NOT NULL,
    deals_processed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS used_nonces (
    account_id TEXT NOT NULL,
    nonce TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (account_id, nonce)
  )`,
  `CREATE TABLE IF NOT EXISTS prop_firm_configs (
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
  )`,
  `CREATE TABLE IF NOT EXISTS orders (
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
  )`,
  `CREATE TABLE IF NOT EXISTS positions (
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
  )`,
  `CREATE TABLE IF NOT EXISTS deals (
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
  )`,
  `CREATE TABLE IF NOT EXISTS trades (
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
    mt5_screenshot_before TEXT DEFAULT '',
    mt5_screenshot_after TEXT DEFAULT '',
    is_demo INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(account_id, external_position_id)
  )`,
  `CREATE TABLE IF NOT EXISTS trade_executions (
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
  )`,
  `CREATE TABLE IF NOT EXISTS strategy_tags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Custom',
    description TEXT DEFAULT '',
    is_system INTEGER NOT NULL DEFAULT 0,
    UNIQUE(user_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS trade_strategy_tags (
    trade_id TEXT NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
    tag_id TEXT NOT NULL REFERENCES strategy_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (trade_id, tag_id)
  )`,
  `CREATE TABLE IF NOT EXISTS psychology_records (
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
  )`,
  `CREATE TABLE IF NOT EXISTS risk_profiles (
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
  )`,
  `CREATE TABLE IF NOT EXISTS backtesting_sessions (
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
  )`,
  `CREATE TABLE IF NOT EXISTS daily_journals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    journal_date TEXT NOT NULL,
    bias TEXT DEFAULT 'Neutral',
    market_notes TEXT DEFAULT '',
    lessons_learned TEXT DEFAULT '',
    mood TEXT DEFAULT 'Focused',
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, journal_date)
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    details TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL
  )`,
];

export function createDbAdapter(dbPathOverride) {
  const rawPgUrl =
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    '';
  const usePostgres =
    /^postgres(ql)?:\/\//i.test(rawPgUrl) && dbPathOverride !== ':memory:';

  if (usePostgres) {
    // Strip sslmode from URL so explicit ssl: { rejectUnauthorized: false } works with Supabase/Vercel poolers
    const cleanPgUrl = rawPgUrl.replace(/([?&])sslmode=[^&]*(&?)/i, (_, p1, p2) => (p1 === '?' && p2 ? '?' : p2 ? p1 : ''));
    const isLocalPg = cleanPgUrl.includes('localhost') || cleanPgUrl.includes('127.0.0.1');
    const pool = new pg.Pool({
      connectionString: cleanPgUrl,
      ssl: isLocalPg ? false : { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
    });

    let initPromise = null;
    const ensureReady = async () => {
      if (!initPromise) {
        initPromise = (async () => {
          const client = await pool.connect();
          try {
            // Fast path: skip DDL statements if schema + latest migration are initialized
            try {
              const mig = await client.query("SELECT name FROM migrations WHERE name = '002_mt5_screenshots' LIMIT 1");
              if (mig.rows.length > 0) return;
            } catch {
              // migrations table does not exist yet — run full schema init
            }
            for (const stmt of SCHEMA_STATEMENTS) {
              await client.query(toPostgresSchema(stmt));
            }
            await client.query("ALTER TABLE trades ADD COLUMN IF NOT EXISTS mt5_screenshot_before TEXT DEFAULT ''");
            await client.query("ALTER TABLE trades ADD COLUMN IF NOT EXISTS mt5_screenshot_after TEXT DEFAULT ''");
            await client.query(
              'INSERT INTO migrations (id, name, applied_at) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING',
              [1, '001_initial_schema', new Date().toISOString()]
            );
            await client.query(
              'INSERT INTO migrations (id, name, applied_at) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING',
              [2, '002_mt5_screenshots', new Date().toISOString()]
            );
          } finally {
            client.release();
          }
        })().catch((err) => {
          initPromise = null;
          throw err;
        });
      }
      return initPromise;
    };

    return {
      isPostgres: true,
      isTurso: false,
      async get(sql, args = []) {
        await ensureReady();
        const res = await pool.query(toPostgresSql(sql), args);
        return res.rows[0] ?? undefined;
      },
      async all(sql, args = []) {
        await ensureReady();
        const res = await pool.query(toPostgresSql(sql), args);
        return res.rows;
      },
      async run(sql, args = []) {
        await ensureReady();
        const res = await pool.query(toPostgresSql(sql), args);
        return { changes: res.rowCount ?? 0 };
      },
      async close() {
        await pool.end();
      },
    };
  }

  const useTurso =
    Boolean(process.env.TURSO_DATABASE_URL) && dbPathOverride !== ':memory:';

  if (useTurso) {
    const client = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });

    let initPromise = null;
    const ensureReady = async () => {
      if (!initPromise) {
        initPromise = (async () => {
          await client.batch(SCHEMA_STATEMENTS, 'write');
          await client.execute({
            sql: 'INSERT OR IGNORE INTO migrations (name, applied_at) VALUES (?, ?)',
            args: ['001_initial_schema', new Date().toISOString()],
          });
        })();
      }
      return initPromise;
    };

    return {
      isTurso: true,
      async get(sql, args = []) {
        await ensureReady();
        const res = await client.execute({ sql, args });
        return res.rows[0] ?? undefined;
      },
      async all(sql, args = []) {
        await ensureReady();
        const res = await client.execute({ sql, args });
        return res.rows;
      },
      async run(sql, args = []) {
        await ensureReady();
        const res = await client.execute({ sql, args });
        return { changes: res.rowsAffected ?? 0 };
      },
      async close() {
        client.close();
      },
    };
  }

  // Local SQLite (node:sqlite) for local dev and in-memory tests
  const sqlite = openDatabase(dbPathOverride);
  return {
    isTurso: false,
    sqlite,
    async get(sql, args = []) {
      return sqlite.prepare(sql).get(...args);
    },
    async all(sql, args = []) {
      return sqlite.prepare(sql).all(...args);
    },
    async run(sql, args = []) {
      const info = sqlite.prepare(sql).run(...args);
      return { changes: info.changes ?? 0 };
    },
    async close() {
      sqlite.close();
    },
  };
}

export async function ensureUserAndDefaultsAsync(
  db,
  { id, email, name, picture = null, provider = 'email' }
) {
  const now = new Date().toISOString();
  const existing = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  if (!existing) {
    await db.run(
      'INSERT INTO users (id, email, name, picture, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [id, email, name, picture, provider, now]
    );
  } else {
    await db.run('UPDATE users SET name = ?, email = ?, picture = ? WHERE id = ?', [
      name,
      email,
      picture,
      id,
    ]);
  }

  const profile = await db.get('SELECT id FROM risk_profiles WHERE user_id = ?', [id]);
  if (!profile) {
    await db.run(
      `INSERT INTO risk_profiles (
        id, user_id, name, default_risk_pct, max_daily_loss_pct, max_weekly_loss_pct,
        max_drawdown_pct, max_consecutive_losses, max_open_risk_pct, daily_loss_alert_pct,
        require_mindset_review, updated_at
      ) VALUES (?, ?, ?, 0.5, 5.0, 8.0, 10.0, 3, 2.0, 75.0, 1, ?)`,
      [`rp_${id}`, id, 'Default Risk Profile', now]
    );
  }

  for (const tag of SYSTEM_ICT_TAGS) {
    const slug = tag.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    await db.run(
      'INSERT OR IGNORE INTO strategy_tags (id, user_id, name, category, description, is_system) VALUES (?, ?, ?, ?, ?, 1)',
      [`tag_${id}_${slug}`, id, tag.name, tag.category, tag.description]
    );
  }

  return db.get('SELECT * FROM users WHERE id = ?', [id]);
}
