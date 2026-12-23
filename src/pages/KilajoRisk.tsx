import React, { useEffect, useMemo, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { ApiTrade, useTrading } from '../context/TradingContext';

interface RiskProfile {
  default_risk_pct: number;
  max_daily_loss_pct: number;
  max_weekly_loss_pct: number;
  max_drawdown_pct: number;
  max_consecutive_losses: number;
  max_open_risk_pct: number;
}

function getSymbolScale(symbol: string): { pipMult: number; pipValPerLot: number } {
  const s = (symbol || '').toUpperCase();
  if (s.includes('JPY')) return { pipMult: 100, pipValPerLot: 9.2 };
  if (s.includes('XAU') || s.includes('GOLD')) return { pipMult: 10, pipValPerLot: 10 };
  if (s.includes('US30') || s.includes('NAS') || s.includes('SPX') || s.includes('GER')) {
    return { pipMult: 1, pipValPerLot: 1 };
  }
  return { pipMult: 10000, pipValPerLot: 10 };
}

function analyzeTradeRisk(t: ApiTrade, accountBalance: number, targetRiskPct: number) {
  const { pipMult, pipValPerLot } = getSymbolScale(t.symbol);
  const hasSl = t.stop_loss != null && Number(t.stop_loss) > 0;
  const hasTp = t.take_profit != null && Number(t.take_profit) > 0;
  const entry = Number(t.entry_price || 0);
  const sl = Number(t.stop_loss || 0);
  const tp = Number(t.take_profit || 0);
  const lots = Number(t.volume || 0);

  const slDiff = t.direction === 'LONG' ? entry - sl : sl - entry;
  const tpDiff = t.direction === 'LONG' ? tp - entry : entry - tp;
  const slPips = hasSl ? Math.abs(entry - sl) * pipMult : 0;
  const plannedRR = hasSl && hasTp && slDiff > 0 && tpDiff > 0 ? tpDiff / slDiff : null;

  const estRiskDollar = hasSl ? slPips * pipValPerLot * lots : 0;
  const riskPctOfAcc = accountBalance > 0 && hasSl ? (estRiskDollar / accountBalance) * 100 : 0;

  let status: 'PASS' | 'OVER_RISK' | 'NO_SL' = 'PASS';
  let statusReason = `Within ${targetRiskPct}% risk target`;

  if (!hasSl) {
    status = 'NO_SL';
    statusReason = 'No Stop Loss attached — unlimited downside';
  } else if (riskPctOfAcc > targetRiskPct * 1.25) {
    status = 'OVER_RISK';
    statusReason = `Risk ${riskPctOfAcc.toFixed(2)}% exceeds ${targetRiskPct}% target`;
  }

  return {
    trade: t,
    hasSl,
    hasTp,
    slPips,
    plannedRR,
    estRiskDollar,
    riskPctOfAcc,
    status,
    statusReason,
  };
}

export const KilajoRisk: React.FC = () => {
  const { apiFetch, analytics, trades, accounts, selectedAccountId } = useTrading();

  const activeBalance = useMemo(() => {
    const visible =
      selectedAccountId === 'ALL' ? accounts : accounts.filter((a) => a.id === selectedAccountId);
    const sum = visible.reduce((s, a) => s + Number(a.current_balance || a.initial_balance || 0), 0);
    return sum > 0 ? sum : 100000;
  }, [accounts, selectedAccountId]);

  const [balance, setBalance] = useState(activeBalance);
  const [riskPct, setRiskPct] = useState(0.5);
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [pipMultiplier, setPipMultiplier] = useState(10000);
  const [entryPrice, setEntryPrice] = useState(1.085);
  const [stopLoss, setStopLoss] = useState(1.0835);
  const [takeProfit, setTakeProfit] = useState(1.0895);
  const [pipValuePerLot, setPipValuePerLot] = useState(10);
  const [detailView, setDetailView] = useState<'cards' | 'table'>('cards');
  const [profile, setProfile] = useState<RiskProfile>({
    default_risk_pct: 0.5,
    max_daily_loss_pct: 5.0,
    max_weekly_loss_pct: 8.0,
    max_drawdown_pct: 10.0,
    max_consecutive_losses: 3,
    max_open_risk_pct: 2.0,
  });
  const [savedMsg, setSavedMsg] = useState(false);

  useEffect(() => {
    setBalance(Number(activeBalance.toFixed(2)));
  }, [activeBalance]);

  useEffect(() => {
    apiFetch<{ profile: RiskProfile }>('/api/risk-profile')
      .then((res) => {
        if (res.profile) {
          setProfile(res.profile);
          setRiskPct(res.profile.default_risk_pct);
        }
      })
      .catch(() => {});
  }, [apiFetch]);

  const slDiff = direction === 'LONG' ? entryPrice - stopLoss : stopLoss - entryPrice;
  const tpDiff = direction === 'LONG' ? takeProfit - entryPrice : entryPrice - takeProfit;
  const slPips = Math.max(0.1, Math.abs(entryPrice - stopLoss) * pipMultiplier);
  const tpPips = Math.max(0, tpDiff * pipMultiplier);
  const rrValid = slDiff > 0 && tpDiff > 0;
  const rrRatio = slDiff > 0 ? tpDiff / slDiff : 0;
  const riskAmount = Math.max(0, balance) * (Math.max(0, riskPct) / 100);
  const recommendedLots = riskAmount / (slPips * Math.max(0.1, pipValuePerLot));

  const currentLossStreak = analytics?.summary.currentLossStreak ?? 0;
  const maxDdPct = analytics?.summary.maxDrawdownPct ?? 0;
  const openTrades = trades.filter((t) => t.status === 'open');

  // Detailed one-by-one risk audit across every trade
  const tradeAudits = useMemo(
    () => trades.map((t) => analyzeTradeRisk(t, activeBalance, profile.default_risk_pct)),
    [trades, activeBalance, profile.default_risk_pct]
  );

  const openRiskDollar = tradeAudits
    .filter((a) => a.trade.status === 'open')
    .reduce((s, a) => s + a.estRiskDollar, 0);
  const openRiskPct = activeBalance > 0 ? (openRiskDollar / activeBalance) * 100 : 0;

  const todayStr = new Date().toISOString().slice(0, 10);
  const todayPnl = trades
    .filter((t) => (t.closed_at || t.opened_at || '').startsWith(todayStr))
    .reduce((s, t) => s + Number(t.net_pnl || 0), 0);
  const todayLossPct = todayPnl < 0 && activeBalance > 0 ? (Math.abs(todayPnl) / activeBalance) * 100 : 0;

  const passCount = tradeAudits.filter((a) => a.status === 'PASS').length;
  const overRiskCount = tradeAudits.filter((a) => a.status === 'OVER_RISK').length;
  const noSlCount = tradeAudits.filter((a) => a.status === 'NO_SL').length;

  const violations: string[] = [];
  if (currentLossStreak >= profile.max_consecutive_losses) {
    violations.push(`Consecutive loss limit reached (${currentLossStreak}/${profile.max_consecutive_losses}).`);
  }
  if (maxDdPct >= profile.max_drawdown_pct) {
    violations.push(`Max drawdown limit breached (${maxDdPct}% / ${profile.max_drawdown_pct}%).`);
  }
  if (openRiskPct > profile.max_open_risk_pct) {
    violations.push(`Open risk exposure (${openRiskPct.toFixed(2)}%) exceeds ${profile.max_open_risk_pct}% limit.`);
  }
  if (todayLossPct >= profile.max_daily_loss_pct) {
    violations.push(`Daily loss limit breached (-${todayLossPct.toFixed(2)}% / ${profile.max_daily_loss_pct}%).`);
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/risk-profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
    setRiskPct(profile.default_risk_pct);
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
  };

  return (
    <WorkspaceShell title="Risk Management" subtitle="Position Sizing, Real-Time Exposure & Per-Trade Risk Audit">
      {violations.length > 0 && (
        <div className="p-gutter-md rounded-2xl bg-light-error-container text-light-on-error-container border border-light-error/30 flex flex-col gap-1">
          <strong className="font-title text-title-md">Risk Rule Alert</strong>
          {violations.map((v) => (
            <span key={v} className="font-body text-body-sm">{v}</span>
          ))}
        </div>
      )}

      {/* Exposure & Streak Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm">
          <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Open Exposure</span>
          <p className={`font-mono text-mono-lg font-bold mt-1 ${openRiskPct > profile.max_open_risk_pct ? 'text-light-error' : 'text-light-on-surface'}`}>
            {openTrades.length} pos • {openRiskPct.toFixed(2)}%
          </p>
          <span className="font-body text-[11px] text-light-on-surface-variant">
            ${openRiskDollar.toFixed(2)} at risk (Max {profile.max_open_risk_pct}%)
          </span>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm">
          <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Current Loss Streak</span>
          <p className={`font-mono text-mono-lg font-bold mt-1 ${currentLossStreak >= profile.max_consecutive_losses ? 'text-light-error' : 'text-light-on-surface'}`}>
            {currentLossStreak} / {profile.max_consecutive_losses}
          </p>
          <span className="font-body text-[11px] text-light-on-surface-variant">Consecutive loss guardrail</span>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm">
          <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Max Drawdown</span>
          <p className="font-mono text-mono-lg font-bold text-light-error mt-1">-{maxDdPct}% / {profile.max_drawdown_pct}%</p>
          <span className="font-body text-[11px] text-light-on-surface-variant">Today: {todayPnl >= 0 ? '+' : '-'}${Math.abs(todayPnl).toFixed(2)}</span>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm">
          <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Trade Risk Compliance</span>
          <p className="font-mono text-mono-lg font-bold text-success mt-1">
            {passCount}/{tradeAudits.length} <span className="text-[12px] font-medium text-light-on-surface-variant">Pass</span>
          </p>
          <span className="font-body text-[11px] text-light-on-surface-variant">
            {overRiskCount} over-risked • {noSlCount} no SL
          </span>
        </article>
      </div>

      {/* Calculator + Risk Profile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        {/* SL/TP/R:R & Position Size Calculator */}
        <article className="lg:col-span-7 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">Position Size, SL/TP &amp; R:R Calculator</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Direction</span>
              <select value={direction} onChange={(e) => setDirection(e.target.value as 'LONG' | 'SHORT')} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label">
                <option value="LONG">LONG (Buy)</option>
                <option value="SHORT">SHORT (Sell)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">Instrument Scale</span>
              <select value={pipMultiplier} onChange={(e) => setPipMultiplier(Number(e.target.value))} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label">
                <option value={10000}>Forex Standard (0.0001 pip)</option>
                <option value={100}>JPY Pairs (0.01 pip)</option>
                <option value={10}>Gold / XAUUSD (0.1 pip)</option>
                <option value={1}>Indices (1.0 point)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Balance ($)</span>
              <input type="number" value={balance} onChange={(e) => setBalance(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Risk (%)</span>
              <input type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Pip Value ($/lot)</span>
              <input type="number" step="0.5" value={pipValuePerLot} onChange={(e) => setPipValuePerLot(parseFloat(e.target.value) || 10)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Entry Price</span>
              <input type="number" step="0.0001" value={entryPrice} onChange={(e) => setEntryPrice(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Stop Loss</span>
              <input type="number" step="0.0001" value={stopLoss} onChange={(e) => setStopLoss(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Take Profit</span>
              <input type="number" step="0.0001" value={takeProfit} onChange={(e) => setTakeProfit(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
          </div>

          <div className="p-gutter-md rounded-2xl bg-light-surface-container-low border border-light-outline-variant grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">Risk Amount</span>
              <p className="font-mono text-title-md text-light-on-surface">${riskAmount.toFixed(2)}</p>
            </div>
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">SL Distance</span>
              <p className="font-mono text-title-md text-light-on-surface">{slPips.toFixed(1)} pips</p>
            </div>
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">Reward : Risk</span>
              <p className={`font-mono text-title-md ${rrValid ? 'text-light-primary' : 'text-light-error'}`}>
                {rrValid ? `${rrRatio.toFixed(2)} : 1` : 'Invalid SL/TP'}
              </p>
              <span className="font-body text-[10px] text-light-on-surface-variant">{tpPips.toFixed(1)} pips target</span>
            </div>
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">Lot Size</span>
              <p className="font-mono text-title-md text-success">{recommendedLots.toFixed(2)} lots</p>
            </div>
          </div>
        </article>

        {/* Configurable Risk Profile */}
        <article className="lg:col-span-5 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">Configurable Risk Profile</h2>
          <form onSubmit={handleSaveProfile} className="flex flex-col gap-gutter-sm">
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Default Risk (%)</span>
              <input type="number" step="0.1" value={profile.default_risk_pct} onChange={(e) => setProfile({ ...profile, default_risk_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Daily Loss (%)</span>
              <input type="number" step="0.5" value={profile.max_daily_loss_pct} onChange={(e) => setProfile({ ...profile, max_daily_loss_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Weekly Loss (%)</span>
              <input type="number" step="0.5" value={profile.max_weekly_loss_pct} onChange={(e) => setProfile({ ...profile, max_weekly_loss_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Drawdown (%)</span>
              <input type="number" step="0.5" value={profile.max_drawdown_pct} onChange={(e) => setProfile({ ...profile, max_drawdown_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Consecutive Losses</span>
              <input type="number" step="1" value={profile.max_consecutive_losses} onChange={(e) => setProfile({ ...profile, max_consecutive_losses: parseInt(e.target.value, 10) || 1 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Open Risk (%)</span>
              <input type="number" step="0.25" value={profile.max_open_risk_pct} onChange={(e) => setProfile({ ...profile, max_open_risk_pct: parseFloat(e.target.value) || 1 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <button type="submit" className="mt-2 py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              {savedMsg ? 'Risk Profile Saved ✓' : 'Save Risk Rules'}
            </button>
          </form>
        </article>
      </div>

      {/* Per-Trade Risk Analysis & Detailed Status (One by One) */}
      <section className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Per-Trade Risk Analysis ({tradeAudits.length})</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Automatic one-by-one risk audit of every MT5 &amp; manual trade against your {profile.default_risk_pct}% risk target
            </p>
          </div>
          <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
            <button
              type="button"
              onClick={() => setDetailView('cards')}
              className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                detailView === 'cards' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
              }`}
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setDetailView('table')}
              className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                detailView === 'table' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
              }`}
            >
              Table
            </button>
          </div>
        </div>

        {tradeAudits.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            No trades recorded yet. As soon as you open or sync a trade in MT5, its risk status will appear here automatically.
          </div>
        ) : detailView === 'cards' ? (
          <div className="p-gutter-lg grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
            {tradeAudits.map((a) => {
              const t = a.trade;
              const badgeCls =
                a.status === 'PASS'
                  ? 'bg-success-container text-on-success-container'
                  : a.status === 'OVER_RISK'
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-light-error-container text-light-on-error-container';
              const borderCls =
                a.status === 'PASS'
                  ? 'border-l-4 border-l-success'
                  : a.status === 'OVER_RISK'
                  ? 'border-l-4 border-l-warning'
                  : 'border-l-4 border-l-light-error';

              return (
                <article
                  key={t.id}
                  className={`p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant ${borderCls} shadow-sm flex flex-col gap-3`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-title-md font-bold text-light-on-surface">{t.symbol}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full font-label text-[10px] font-semibold ${
                            t.direction === 'LONG'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-error-container text-light-on-error-container'
                          }`}
                        >
                          {t.direction}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-light-on-surface-variant">
                        {t.opened_at.slice(0, 16).replace('T', ' ')} • {t.volume} lots
                      </span>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full font-label text-[10px] font-semibold shrink-0 ${badgeCls}`}>
                      {a.status === 'PASS' ? 'WITHIN RISK' : a.status === 'OVER_RISK' ? 'OVER-RISKED' : 'NO SL'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low text-[11px]">
                    <div>
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Risk ($)</span>
                      <span className="font-mono font-semibold text-light-on-surface">
                        {a.hasSl ? `$${a.estRiskDollar.toFixed(2)}` : 'Unbounded'}
                      </span>
                    </div>
                    <div>
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Risk (%)</span>
                      <span className={`font-mono font-semibold ${a.status === 'PASS' ? 'text-success' : 'text-light-error'}`}>
                        {a.hasSl ? `${a.riskPctOfAcc.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Planned R:R</span>
                      <span className="font-mono font-semibold text-light-primary">
                        {a.plannedRR != null ? `1:${a.plannedRR.toFixed(2)}` : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-body text-light-on-surface-variant truncate">{a.statusReason}</span>
                    <span className={`font-mono font-bold shrink-0 ${t.net_pnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {t.net_pnl >= 0 ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-lg py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Date</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Lots</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">SL Pips</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Risk ($)</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Risk (%)</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Planned R:R</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Status</th>
                  <th className="px-gutter-lg py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {tradeAudits.map((a) => {
                  const t = a.trade;
                  const badgeCls =
                    a.status === 'PASS'
                      ? 'bg-success-container text-on-success-container'
                      : a.status === 'OVER_RISK'
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-light-error-container text-light-on-error-container';
                  return (
                    <tr key={t.id} className="hover:bg-light-surface-container-low">
                      <td className="px-gutter-lg py-2.5 font-mono text-[12px] text-light-on-surface-variant">{t.opened_at.slice(0, 10)}</td>
                      <td className="px-gutter-md py-2.5 font-mono font-semibold text-light-on-surface">{t.symbol}</td>
                      <td className="px-gutter-md py-2.5 font-mono">{t.volume}</td>
                      <td className="px-gutter-md py-2.5 font-mono text-right">{a.hasSl ? a.slPips.toFixed(1) : '—'}</td>
                      <td className="px-gutter-md py-2.5 font-mono text-right">{a.hasSl ? `$${a.estRiskDollar.toFixed(2)}` : '—'}</td>
                      <td className="px-gutter-md py-2.5 font-mono text-right">{a.hasSl ? `${a.riskPctOfAcc.toFixed(2)}%` : '—'}</td>
                      <td className="px-gutter-md py-2.5 font-mono text-right">{a.plannedRR != null ? `1:${a.plannedRR.toFixed(2)}` : '—'}</td>
                      <td className="px-gutter-md py-2.5">
                        <span className={`px-2 py-0.5 rounded-full font-label text-[10px] font-semibold ${badgeCls}`}>
                          {a.status === 'PASS' ? 'WITHIN RISK' : a.status === 'OVER_RISK' ? 'OVER-RISKED' : 'NO SL'}
                        </span>
                      </td>
                      <td className={`px-gutter-lg py-2.5 font-mono font-semibold text-right ${t.net_pnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                        {t.net_pnl >= 0 ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </WorkspaceShell>
  );
};
