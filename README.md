# KILAJO — Forex Trading Management, Auto-Journaling & Analytics Platform

KILAJO is a broker-independent Forex trading journal, quantitative analytics engine, risk manager, prop firm monitor, and MetaTrader 5 automatic trade synchronization platform.

## Architecture

- **Frontend (`src/`):** React 19, TypeScript, Tailwind CSS, Vite 6.
  - Organized workspace modules: Overview Dashboard (`/dashboard`), Trade Journal (`/journal`), Performance Analytics (`/analytics`), Risk Management (`/risk`), Prop Firm Manager (`/prop-guard`), ICT/SMC Strategies (`/strategies`), Trading Psychology (`/psychology`), Trading Calendar (`/calendar`), Backtesting Journal (`/backtesting`), Reports & Export (`/reports`), MT5 Integrations (`/connect`), and Settings (`/settings`).
  - Supports Light & Dark themes and responsive desktop/tablet/mobile layouts.
- **Backend (`server/`):** Node.js 24 REST API (`server/server.mjs`) backed by relational SQLite (`node:sqlite` in `server/db.mjs`) with versioned migrations, WAL mode, transaction safety, rate limiting, user isolation, and audit logging.
- **MT5 Expert Advisor (`mt5/KILAJO_Sync_EA.mq5`):** MQL5 EA using `OnTradeTransaction()`, `OnTimer()` heartbeats, and `HistorySelect()` historical reconciliation with per-account HMAC-SHA256 request signing and replay protection.

## Setup & Running Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Start the backend API server (port `4000`):**
   ```bash
   npm run server
   ```
3. **Start the frontend dev server (proxies `/api` to `localhost:4000`):**
   ```bash
   npm run dev
   ```
4. **Run automated tests:**
   ```bash
   npm test
   ```
5. **Build for production:**
   ```bash
   npm run build
   ```

## MT5 Expert Advisor Setup

1. Open **MT5 Integrations** (`/connect`) at `https://kilajo.vercel.app/connect` and register your MT5 account to generate your per-account `InpAccountId`, `InpApiToken`, and `InpSigningSecret`.
2. Copy `mt5/KILAJO_Sync_EA.mq5` into your MetaTrader 5 `MQL5/Experts/` folder and compile it in MetaEditor.
3. In MT5 **Tools → Options → Expert Advisors**, allow WebRequest for `https://kilajo.vercel.app`.
4. Attach `KILAJO_Sync_EA` to any chart and enter `InpApiBaseUrl = https://kilajo.vercel.app` along with your generated credentials.
