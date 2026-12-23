import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

export const KilajoDashboard: React.FC = () => {
  const { accounts, trades, analytics, apiOnline, seedDemo, clearDemo, selectedAccountId } = useTrading();
  const [dateRange, setDateRange] = useState<'ALL' | '7D' | '30D' | '90D'>('ALL');
  const [busyDemo, setBusyDemo] = useState(false);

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

  const curvePoints = useMemo(() => {
    const pts = analytics?.equityCurve || [];
    if (pts.length < 2) return null;
    const minEq = Math.min(...pts.map((p) => p.equity));
    const maxEq = Math.max(...pts.map((p) => p.equity));
    const span = Math.max(1, maxEq - minEq);
    const coords = pts.map((p, idx) => {
      const x = 16 + (idx / (pts.length - 1)) * 608;
      const y = 168 - ((p.equity - minEq) / span) * 136;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { coords, polyline: coords.join(' '), minEq, maxEq, last: pts[pts.length - 1] };
  }, [analytics]);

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
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Balance / Equity</span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            ${totalBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <span className="font-mono text-mono-sm text-success tabular-nums">
            Equity: ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Total Net P&amp;L</span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              (summary?.netPnl || 0) >= 0 ? 'text-success' : 'text-light-error'
            }`}
          >
            {(summary?.netPnl || 0) >= 0 ? '+' : '-'}$
            {Math.abs(summary?.netPnl || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
          <span className="font-body text-[12px] text-light-on-surface-variant">
            Return: {(summary?.returnPct || 0) >= 0 ? '+' : ''}
            {summary?.returnPct || 0}% • Max DD: -{summary?.maxDrawdownPct || 0}%
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Win Rate &amp; PF</span>
          <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
            {summary?.winRate || 0}% • PF {summary?.profitFactor || 0}
          </span>
          <span className="font-body text-[12px] text-light-on-surface-variant">
            {summary?.winningTrades || 0}W / {summary?.losingTrades || 0}L / {summary?.breakEvenTrades || 0}BE
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Expectancy &amp; Avg R</span>
          <span className="font-mono text-mono-lg text-light-primary tabular-nums">
            {(summary?.avgR || 0) >= 0 ? '+' : ''}
            {summary?.avgR || 0}R
          </span>
          <span className="font-body text-[12px] text-light-on-surface-variant">
            ${summary?.expectancyDollar || 0}/trade • {summary?.totalTrades || 0} trades
          </span>
        </article>
      </div>

      {/* Equity Curve + Connected Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="lg:col-span-8 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Equity Curve</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Computed from {summary?.totalTrades || 0} recorded trade(s)
              </p>
            </div>
            <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
              {(['ALL', '7D', '30D', '90D'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDateRange(r)}
                  className={`px-3 py-1 rounded-full font-label text-[11px] ${
                    dateRange === r ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {curvePoints ? (
            <svg viewBox="0 0 640 190" className="w-full h-52" role="img" aria-label="Real-time equity curve">
              <defs>
                <linearGradient id="dashCurveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1D6FF2" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#1D6FF2" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="16" y1="36" x2="624" y2="36" stroke="#DCE7F7" strokeDasharray="4 4" />
              <line x1="16" y1="102" x2="624" y2="102" stroke="#DCE7F7" strokeDasharray="4 4" />
              <line x1="16" y1="168" x2="624" y2="168" stroke="#DCE7F7" strokeDasharray="4 4" />
              <polygon
                fill="url(#dashCurveFill)"
                points={`${curvePoints.polyline} 624,178 16,178`}
              />
              <polyline
                fill="none"
                stroke="#1D6FF2"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={curvePoints.polyline}
              />
            </svg>
          ) : (
            <div className="h-52 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
              Record or sync at least 1 closed trade to plot your live equity curve.
            </div>
          )}
        </article>

        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface">Connected Accounts</h2>
            <Link to="/connect" className="font-label text-label-sm text-light-primary hover:underline">
              + Manage
            </Link>
          </div>
          {visibleAccounts.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No MT5 accounts linked yet.
            </p>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {visibleAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-label text-label-sm text-light-on-surface truncate">{acc.label}</p>
                    <p className="font-mono text-[11px] text-light-on-surface-variant">
                      {acc.broker_name} • #{acc.account_number}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-mono-sm font-semibold text-success tabular-nums">
                      ${Number(acc.current_equity).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </p>
                    <span className="font-label text-[10px] uppercase text-light-on-surface-variant">{acc.status}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>

      {/* Recent Activity */}
      <article className="rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-title text-title-md text-light-on-surface">Recent Trading Activity</h2>
          <Link to="/journal" className="font-label text-label-sm text-light-primary hover:underline">
            Open Full Journal →
          </Link>
        </div>
        {recentTrades.length === 0 ? (
          <div className="p-gutter-lg text-center font-body text-body-sm text-light-on-surface-variant">
            No trading activity in the selected window.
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
