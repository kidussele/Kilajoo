import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface PropFirmDashItem {
  id: string;
  account_id: string | null;
  account_label: string;
  netPnl: number;
  profitTargetAmt: number;
  profitProgressPct: number;
  dailyLimitAmt: number;
  dailyLossRemainingAmt: number;
  dailyLossUsedPct: number;
  max_drawdown_pct: number;
  min_trading_days: number;
  tradingDaysCompleted: number;
  computedStatus: string;
}

export const KilajoDashboard: React.FC = () => {
  const { accounts, trades, analytics, apiFetch, apiOnline, seedDemo, clearDemo, selectedAccountId } = useTrading();
  const [dateRange, setDateRange] = useState<'ALL' | '7D' | '30D' | '90D'>('ALL');
  const [chartTab, setChartTab] = useState<'curve' | 'pair' | 'session'>('curve');
  const [activityView, setActivityView] = useState<'cards' | 'table'>('cards');
  const [propFirms, setPropFirms] = useState<PropFirmDashItem[]>([]);
  const [resetCountdown, setResetCountdown] = useState('');
  const [busyDemo, setBusyDemo] = useState(false);

  useEffect(() => {
    apiFetch<{ propFirms: PropFirmDashItem[] }>('/api/prop-firms?accountId=ALL')
      .then((res) => setPropFirms(res.propFirms || []))
      .catch(() => {});
  }, [apiFetch, accounts.length, trades.length]);

  useEffect(() => {
    const updateCountdown = () => {
      const now = new Date();
      const nextUtcMidnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0);
      const diffSec = Math.max(0, Math.floor((nextUtcMidnight - now.getTime()) / 1000));
      const h = Math.floor(diffSec / 3600);
      const m = Math.floor((diffSec % 3600) / 60);
      setResetCountdown(`${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`);
    };
    updateCountdown();
    const id = window.setInterval(updateCountdown, 30000);
    return () => window.clearInterval(id);
  }, []);
  const [cursorHover, setCursorHover] = useState<{
    x: number;
    y: number;
    equity: number;
    drawdownPct: number;
    stepIdx: number;
    label: string;
  } | null>(null);

  const summary = analytics?.summary;
  const visibleAccounts =
    selectedAccountId === 'ALL' ? accounts : accounts.filter((a) => a.id === selectedAccountId);
  const hasDemo = trades.some((t) => t.is_demo === 1) || visibleAccounts.some((a) => a.is_demo === 1);

  const recentTrades = useMemo(() => {
    const now = Date.now();
    const cutoffMs =
      dateRange === '7D'
        ? 7 * 86400000
        : dateRange === '30D'
        ? 30 * 86400000
        : dateRange === '90D'
        ? 90 * 86400000
        : null;

    return trades
      .filter((t) => {
        if (!cutoffMs) return true;
        return now - new Date(t.opened_at).getTime() <= cutoffMs;
      })
      .slice(0, 6);
  }, [trades, dateRange]);

  const totalBalance = visibleAccounts.reduce((s, a) => s + Number(a.current_balance || 0), 0);
  const totalEquity = visibleAccounts.reduce((s, a) => s + Number(a.current_equity || 0), 0);

  const curveGeom = useMemo(() => {
    const pts = analytics?.equityCurve || [];
    if (pts.length < 2) return null;
    const minEq = Math.min(...pts.map((p) => p.equity));
    const maxEq = Math.max(...pts.map((p) => p.equity));
    const span = Math.max(1, maxEq - minEq);
    const coords = pts.map((p, idx) => {
      const x = 58 + (idx / (pts.length - 1)) * 566;
      const y = 170 - ((p.equity - minEq) / span) * 140;
      return { x, y, point: p };
    });
    return {
      pts: coords,
      polyline: coords.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      yLabels: [maxEq, minEq + span * 0.5, minEq].map(
        (v) => `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`
      ),
      minEq,
      maxEq,
      last: pts[pts.length - 1],
    };
  }, [analytics]);

  const winRate = summary?.winRate ?? 0;
  const donutDash = 131.95;
  const donutOffset = donutDash - (donutDash * Math.min(100, winRate)) / 100;

  // Today's Execution & Discipline Telemetry
  const todayStats = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    const todays = trades.filter((t) => (t.closed_at || t.opened_at || '').startsWith(todayStr));
    const dailyPnl = todays.reduce((s, t) => s + Number(t.net_pnl || 0), 0);
    const dailyPct = totalBalance > 0 ? (dailyPnl / totalBalance) * 100 : 0;
    const ruleBreaks = todays.filter((t) => !(t.stop_loss != null && Number(t.stop_loss) > 0)).length;
    const aPlusCount = todays.filter((t) => Boolean(t.setup_name && t.setup_name.trim())).length;
    const adherencePct = todays.length > 0 ? Math.round((aPlusCount / todays.length) * 100) : 100;
    return { count: todays.length, dailyPnl, dailyPct, ruleBreaks, adherencePct };
  }, [trades, totalBalance]);

  const activePropLimitPct = useMemo(() => {
    const matched = propFirms.find((p) => p.account_id === selectedAccountId) || propFirms[0];
    return matched?.max_drawdown_pct ?? 10;
  }, [propFirms, selectedAccountId]);

  const totalFees = Number(((summary?.totalCommission ?? 0) + (summary?.totalSwap ?? 0)).toFixed(2));

  return (
    <WorkspaceShell title="Overview Dashboard" subtitle="Real-time Portfolio, Equity & Performance">
      {/* Demo Environment Banner or Empty State */}
      {hasDemo && (
        <div className="px-gutter-lg py-3 rounded-2xl bg-warning-container text-on-warning-container border border-warning/30 flex flex-wrap items-center justify-between gap-gutter-sm">
          <span className="font-body text-body-sm">
            <strong>Demo Environment Active:</strong> Showing separated sample trades and demo account metrics.
          </span>
          <button
            type="button"
            disabled={busyDemo}
            onClick={async () => {
              setBusyDemo(true);
              await clearDemo();
              setBusyDemo(false);
            }}
            className="px-3 py-1 rounded-full bg-light-surface-container-lowest text-light-on-surface font-label text-[12px] border border-light-outline-variant hover:bg-light-surface-container"
          >
            Clear Demo Data
          </button>
        </div>
      )}

      {trades.length === 0 && accounts.length === 0 && (
        <div className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-md">
          <div className="flex flex-col gap-1">
            <h2 className="font-title text-title-lg text-light-on-surface">Welcome to KILAJO Precision Ledger</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {apiOnline
                ? 'No accounts or trades recorded yet. Connect your MT5 Sync EA, log a trade manually, or load the separated Demo Environment.'
                : 'Start the backend server (npm run server) to persist MT5 trades, analytics, and prop firm rules.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <Link
              to="/connect"
              className="px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
            >
              Connect MT5 EA
            </Link>
            {apiOnline && (
              <button
                type="button"
                disabled={busyDemo}
                onClick={async () => {
                  setBusyDemo(true);
                  await seedDemo();
                  setBusyDemo(false);
                }}
                className="px-4 py-2 rounded-full border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface hover:bg-light-surface-container"
              >
                Load Demo Environment
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm hover:shadow-md transition-shadow flex items-center justify-between gap-3">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Balance / Equity</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">
              ${totalBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <span className="font-mono text-[11px] text-success font-medium tabular-nums">
              Equity: ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">account_balance_wallet</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm hover:shadow-md transition-shadow flex items-center justify-between gap-3">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Total Net P&amp;L</span>
            <p
              className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${
                (summary?.netPnl || 0) >= 0 ? 'text-success' : 'text-light-error'
              }`}
            >
              {(summary?.netPnl || 0) >= 0 ? '+' : '-'}$
              {Math.abs(summary?.netPnl || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Return {(summary?.returnPct || 0) >= 0 ? '+' : ''}
              {summary?.returnPct || 0}% • Max DD -{summary?.maxDrawdownPct || 0}% / -{activePropLimitPct}%
            </span>
          </div>
          <span
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              (summary?.netPnl || 0) >= 0
                ? 'bg-success-container text-success'
                : 'bg-light-error-container text-light-error'
            }`}
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">
              {(summary?.netPnl || 0) >= 0 ? 'trending_up' : 'trending_down'}
            </span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm hover:shadow-md transition-shadow flex items-center justify-between gap-3">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Win Rate &amp; PF</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">
              {winRate}% <span className="text-[13px] font-semibold text-light-primary">• PF {summary?.profitFactor || 0}</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {summary?.winningTrades || 0}W/{summary?.losingTrades || 0}L • Avg ${summary?.avgWin ?? 0} / ${summary?.avgLoss ?? 0}
            </span>
          </div>
          <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0 -rotate-90" aria-hidden="true">
            <circle cx="28" cy="28" r="21" fill="none" stroke="#DCE7F7" strokeWidth="6" />
            <circle
              cx="28"
              cy="28"
              r="21"
              fill="none"
              stroke="#1D6FF2"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={donutDash}
              strokeDashoffset={donutOffset}
            />
          </svg>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm hover:shadow-md transition-shadow flex items-center justify-between gap-3">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Expectancy &amp; Avg R</span>
            <p className="font-mono text-mono-lg font-bold text-light-primary tabular-nums mt-0.5">
              {(summary?.avgR || 0) >= 0 ? '+' : ''}
              {summary?.avgR || 0}R
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              ${summary?.expectancyDollar || 0}/tr • Fees ${totalFees.toFixed(2)}
            </span>
          </div>
          <span className="w-11 h-11 rounded-2xl bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">auto_graph</span>
          </span>
        </article>
      </div>

      {/* Slim Today's Execution & Discipline Strip */}
      <div className="px-gutter-lg py-2.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-wrap items-center justify-between gap-gutter-md text-[12px]">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <span className="font-label text-[11px] uppercase tracking-wider text-light-primary font-bold flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">today</span>
            <span>Today&apos;s Execution</span>
          </span>
          <span className="font-mono">
            Trades:{' '}
            <strong className={todayStats.count >= 3 ? 'text-warning' : 'text-light-on-surface'}>
              {todayStats.count} / 3 max
            </strong>
          </span>
          <span className="font-mono">
            Daily P&amp;L:{' '}
            <strong className={todayStats.dailyPnl >= 0 ? 'text-success' : 'text-light-error'}>
              {todayStats.dailyPnl >= 0 ? '+' : '-'}${Math.abs(todayStats.dailyPnl).toFixed(2)} ({todayStats.dailyPct >= 0 ? '+' : ''}{todayStats.dailyPct.toFixed(2)}%)
            </strong>
          </span>
          <span className="font-mono">
            Rule Breaks:{' '}
            <strong className={todayStats.ruleBreaks > 0 ? 'text-light-error' : 'text-success'}>
              {todayStats.ruleBreaks}
            </strong>
          </span>
          <span className="font-mono hidden sm:inline">
            Tagged Setups:{' '}
            <strong className="text-light-primary">{todayStats.adherencePct}%</strong>
          </span>
        </div>
        <span className="font-mono text-[11px] text-light-on-surface-variant">
          Daily Reset: <strong>{resetCountdown || '--h --m'}</strong>
        </span>
      </div>

      {/* Equity Curve (Tabbed with Pair & Session) + Connected Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="lg:col-span-8 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
                {(
                  [
                    { id: 'curve', label: 'Equity Curve' },
                    { id: 'pair', label: 'By Pair' },
                    { id: 'session', label: 'By Session' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setChartTab(t.id)}
                    className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                      chartTab === t.id ? 'bg-light-primary text-white' : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <span className="hidden sm:inline font-body text-[12px] text-light-on-surface-variant">
                {summary?.totalTrades || 0} closed trade(s)
              </span>
            </div>
            <div className="flex items-center gap-2">
              {chartTab === 'curve' && (
                <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
                  {(['ALL', '7D', '30D', '90D'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setDateRange(r)}
                      className={`px-2.5 py-1 rounded-full font-label text-[11px] transition-colors ${
                        dateRange === r ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              )}
              <Link to="/analytics" className="hidden sm:inline-flex font-label text-[12px] text-light-primary hover:underline">
                Full Analytics →
              </Link>
            </div>
          </div>

          {chartTab === 'curve' ? (
            curveGeom ? (
              <div className="relative w-full">
              <svg
                viewBox="0 0 640 195"
                className="w-full h-56 cursor-crosshair select-none"
                role="img"
                aria-label="Real-time equity curve"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (!rect.width || curveGeom.pts.length < 2) return;
                  const rawX = ((e.clientX - rect.left) / rect.width) * 640;
                  const clampedX = Math.max(58, Math.min(624, rawX));
                  const ratio = (clampedX - 58) / 566;
                  const exactIdx = ratio * (curveGeom.pts.length - 1);
                  const i0 = Math.min(curveGeom.pts.length - 2, Math.max(0, Math.floor(exactIdx)));
                  const i1 = i0 + 1;
                  const frac = exactIdx - i0;
                  const p0 = curveGeom.pts[i0];
                  const p1 = curveGeom.pts[i1];
                  const y = p0.y + (p1.y - p0.y) * frac;
                  const equity = p0.point.equity + (p1.point.equity - p0.point.equity) * frac;
                  const drawdownPct = p0.point.drawdownPct + (p1.point.drawdownPct - p0.point.drawdownPct) * frac;
                  const nearestIdx = Math.round(exactIdx);
                  setCursorHover({
                    x: clampedX,
                    y,
                    equity,
                    drawdownPct,
                    stepIdx: nearestIdx,
                    label: curveGeom.pts[nearestIdx].point.label,
                  });
                }}
                onMouseLeave={() => setCursorHover(null)}
              >
                <defs>
                  <linearGradient id="dashCurveFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#1D6FF2" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#1D6FF2" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[30, 100, 170].map((y, idx) => (
                  <g key={y}>
                    <text x="4" y={y + 4} fill="#64748B" fontSize="10" fontFamily="Red Hat Mono, monospace">
                      {curveGeom.yLabels[idx]}
                    </text>
                    <line x1="58" y1={y} x2="624" y2={y} stroke="#DCE7F7" strokeOpacity="0.7" strokeDasharray="4 4" />
                  </g>
                ))}
                <polygon fill="url(#dashCurveFill)" points={`${curveGeom.polyline} 624,175 58,175`} />
                <polyline
                  fill="none"
                  stroke="#1D6FF2"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={curveGeom.polyline}
                />
                {cursorHover && (
                  <g pointerEvents="none">
                    <line x1={cursorHover.x} y1="24" x2={cursorHover.x} y2="175" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                    <line x1="58" y1={cursorHover.y} x2="624" y2={cursorHover.y} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                    <circle cx={cursorHover.x} cy={cursorHover.y} r="9" fill="#1D6FF2" fillOpacity="0.18" />
                    <circle cx={cursorHover.x} cy={cursorHover.y} r="4.5" fill="#1D6FF2" stroke="#FFFFFF" strokeWidth="2" />
                  </g>
                )}
              </svg>

              {cursorHover && (
                <div
                  className="pointer-events-none absolute z-10 px-3 py-2 rounded-xl bg-light-inverse-surface text-light-inverse-on-surface shadow-lg border border-white/10 text-[11px] font-mono whitespace-nowrap"
                  style={{
                    left: `${Math.min(76, Math.max(10, (cursorHover.x / 640) * 100))}%`,
                    top: `${Math.max(4, (cursorHover.y / 195) * 100 - 26)}%`,
                    transform: 'translate(-50%, -100%)',
                  }}
                >
                  <div className="font-semibold text-[12px]">
                    ${cursorHover.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="opacity-80 text-[10px]">
                    Step #{cursorHover.stepIdx} • {cursorHover.label} • DD -{cursorHover.drawdownPct.toFixed(2)}%
                  </div>
                </div>
              )}
            </div>
            ) : (
              <div className="h-56 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
                Record or sync at least 1 closed trade to plot your live equity curve.
              </div>
            )
          ) : (
            (() => {
              const items = chartTab === 'pair' ? analytics?.byPair || [] : analytics?.bySession || [];
              if (items.length === 0) {
                return (
                  <div className="h-56 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
                    No {chartTab === 'pair' ? 'pair' : 'session'} data recorded yet.
                  </div>
                );
              }
              const maxAbs = Math.max(1, ...items.map((x) => Math.abs(x.netPnl)));
              return (
                <div className="flex flex-col justify-center gap-3 min-h-[224px]">
                  {items.slice(0, 6).map((item) => {
                    const widthPct = Math.max(6, Math.round((Math.abs(item.netPnl) / maxAbs) * 100));
                    return (
                      <div key={item.key} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-label font-semibold text-light-on-surface">
                            {item.key}{' '}
                            <span className="font-mono font-normal text-light-on-surface-variant">
                              ({item.trades} trades • {item.winRate}% WR)
                            </span>
                          </span>
                          <span className={`font-mono font-bold ${item.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                            {item.netPnl >= 0 ? '+' : '-'}${Math.abs(item.netPnl).toFixed(2)}
                          </span>
                        </div>
                        <div className="w-full h-3 rounded-full bg-light-surface-container overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${item.netPnl >= 0 ? 'bg-success' : 'bg-light-error'}`}
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </article>

        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Connected Accounts</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">{visibleAccounts.length} active terminal(s)</p>
            </div>
            <Link
              to="/connect"
              className="px-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-[11px] text-light-primary hover:bg-light-surface-container"
            >
              + Manage
            </Link>
          </div>
          {visibleAccounts.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No MT5 accounts linked yet.
            </p>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {visibleAccounts.map((acc) => {
                const isConnected = acc.status === 'connected';
                const pf = propFirms.find((p) => p.account_id === acc.id);
                const passed = pf && pf.profitProgressPct >= 100;
                return (
                  <div
                    key={acc.id}
                    className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant hover:border-light-primary/40 transition-colors flex flex-col gap-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex items-start gap-2.5">
                        <span
                          className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                            isConnected ? 'bg-success shadow-[0_0_8px_rgba(0,109,48,0.5)]' : 'bg-warning'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="font-label text-label-sm font-semibold text-light-on-surface truncate">{acc.label}</p>
                          <p className="font-mono text-[11px] text-light-on-surface-variant truncate">
                            {acc.broker_name} • #{acc.account_number}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono text-mono-sm font-bold text-success tabular-nums">
                          ${Number(acc.current_equity).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </p>
                        <span className="font-mono text-[10px] uppercase text-light-on-surface-variant">
                          Bal ${Number(acc.current_balance).toLocaleString('en-US', { maximumFractionDigits: 0 })}
                        </span>
                      </div>
                    </div>

                    {pf && (
                      <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant/60 text-[10px] font-mono">
                        {/* Daily DD Left */}
                        <div className="flex flex-col gap-0.5">
                          <div className="flex justify-between text-light-on-surface-variant">
                            <span>Daily DD Left ({resetCountdown || '--'})</span>
                            <strong className="text-light-on-surface">
                              ${pf.dailyLossRemainingAmt.toFixed(0)} / ${pf.dailyLimitAmt.toFixed(0)}
                            </strong>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                            <div
                              className="h-full bg-light-primary rounded-full"
                              style={{ width: `${Math.max(0, 100 - Math.min(100, pf.dailyLossUsedPct))}%` }}
                            />
                          </div>
                        </div>

                        {/* Profit Target */}
                        <div className="flex flex-col gap-0.5">
                          <div className="flex justify-between text-light-on-surface-variant">
                            <span>Profit Target {passed ? '• Passed ✓' : ''}</span>
                            <strong className={pf.netPnl >= 0 ? 'text-success' : 'text-light-error'}>
                              {pf.netPnl >= 0 ? '+' : '-'}${Math.abs(pf.netPnl).toFixed(0)} / ${pf.profitTargetAmt.toFixed(0)} ({pf.profitProgressPct}%)
                            </strong>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                            <div
                              className="h-full bg-success rounded-full"
                              style={{ width: `${Math.min(100, pf.profitProgressPct)}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex justify-between text-light-on-surface-variant pt-0.5">
                          <span>Min Trading Days</span>
                          <strong className="text-light-on-surface">
                            {pf.tradingDaysCompleted} / {pf.min_trading_days} days
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>

      {/* Recent Trading Activity */}
      <article className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Recent Trading Activity ({recentTrades.length})</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">Latest executions across your connected MT5 and manual ledger</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
              <button
                type="button"
                onClick={() => setActivityView('cards')}
                className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                  activityView === 'cards' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                }`}
              >
                Cards
              </button>
              <button
                type="button"
                onClick={() => setActivityView('table')}
                className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                  activityView === 'table' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                }`}
              >
                Table
              </button>
            </div>
            <Link to="/journal" className="font-label text-label-sm text-light-primary hover:underline">
              Open Full Journal →
            </Link>
          </div>
        </div>

        {recentTrades.length === 0 ? (
          <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
            No trading activity in the selected window.
          </div>
        ) : activityView === 'cards' ? (
          <div className="p-gutter-lg grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
            {recentTrades.map((t) => {
              const isWin = t.net_pnl > 0;
              const isLoss = t.net_pnl < 0;
              const accentBorder = isWin
                ? 'border-l-4 border-l-success'
                : isLoss
                ? 'border-l-4 border-l-light-error'
                : 'border-l-4 border-l-light-outline-variant';

              return (
                <div
                  key={t.id}
                  className={`p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant ${accentBorder} shadow-sm hover:shadow-md hover:border-light-primary/40 transition-all flex flex-col gap-3`}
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
                        {t.opened_at.slice(0, 10)} • {t.volume} lots
                      </span>
                    </div>

                    <div className="text-right">
                      <p
                        className={`font-mono text-title-md font-bold tabular-nums ${
                          isWin ? 'text-success' : isLoss ? 'text-light-error' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {t.net_pnl >= 0 ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)}
                      </p>
                      {t.r_multiple !== 0 && (
                        <span
                          className={`inline-block font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                            t.r_multiple > 0
                              ? 'bg-success-container/60 text-on-success-container'
                              : 'bg-light-error-container/60 text-light-on-error-container'
                          }`}
                        >
                          {t.r_multiple > 0 ? '+' : ''}
                          {t.r_multiple.toFixed(2)}R
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low text-[11px]">
                    <div>
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Entry</span>
                      <span className="font-mono font-semibold text-light-on-surface tabular-nums">{t.entry_price}</span>
                    </div>
                    <div>
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Exit</span>
                      <span className="font-mono font-semibold text-light-on-surface tabular-nums">{t.exit_price ?? 'Open'}</span>
                    </div>
                    <div className="text-right">
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Setup</span>
                      <span className="font-body font-medium text-light-on-surface truncate block">{t.setup_name || '—'}</span>
                    </div>
                  </div>
                </div>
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
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Side</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Setup</th>
                  <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">R-Mult</th>
                  <th className="px-gutter-lg py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {recentTrades.map((t) => (
                  <tr key={t.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-lg py-3 font-mono text-mono-sm text-light-on-surface-variant">
                      {t.opened_at.slice(0, 10)}
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md font-semibold text-light-on-surface">
                      {t.symbol}
                    </td>
                    <td className="px-gutter-md py-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-label text-[11px] ${
                          t.direction === 'LONG'
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-light-error-container text-light-on-error-container'
                        }`}
                      >
                        {t.direction}
                      </span>
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant">
                      {t.setup_name || '—'}
                    </td>
                    <td
                      className={`px-gutter-md py-3 font-mono text-mono-md font-semibold text-right ${
                        t.r_multiple >= 0 ? 'text-success' : 'text-light-error'
                      }`}
                    >
                      {t.r_multiple >= 0 ? '+' : ''}
                      {t.r_multiple.toFixed(2)}R
                    </td>
                    <td
                      className={`px-gutter-lg py-3 font-mono text-mono-md font-semibold text-right ${
                        t.net_pnl >= 0 ? 'text-success' : 'text-light-error'
                      }`}
                    >
                      {t.net_pnl >= 0 ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </WorkspaceShell>
  );
};
