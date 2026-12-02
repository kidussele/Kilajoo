import React from 'react';
import { Link } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

export const KilajoAnalytics: React.FC = () => {
  const { analytics } = useTrading();
  const s = analytics?.summary;
  const curve = analytics?.equityCurve || [];
  const byPair = analytics?.byPair || [];
  const bySession = analytics?.bySession || [];
  const byDirection = analytics?.byDirection || [];
  const byDay = analytics?.byDayOfWeek || [];

  const polyline = (() => {
    if (curve.length < 2) return '';
    const minEq = Math.min(...curve.map((p) => p.equity));
    const maxEq = Math.max(...curve.map((p) => p.equity));
    const span = Math.max(1, maxEq - minEq);
    return curve
      .map((p, idx) => {
        const x = 16 + (idx / (curve.length - 1)) * 608;
        const y = 168 - ((p.equity - minEq) / span) * 136;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  })();

  return (
    <WorkspaceShell title="Performance Analytics" subtitle="Quantitative Breakdown from Recorded Trades">
      {/* Key Performance Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">PROFIT FACTOR</span>
            <p className="font-mono text-mono-lg text-light-on-surface tabular-nums mt-1">{s?.profitFactor ?? 0}</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Gross +${s?.grossProfit ?? 0}</span>
          </div>
          <span className="w-9 h-9 rounded-full bg-success-container text-success flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">trending_up</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">AVG WIN / AVG LOSS</span>
            <p className="font-mono text-mono-lg text-light-on-surface tabular-nums mt-1">{s?.avgWinLossRatio ?? 0} : 1</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              ${s?.avgWin ?? 0} / ${s?.avgLoss ?? 0}
            </span>
          </div>
          <span className="w-9 h-9 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">emoji_events</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">MAX DRAWDOWN</span>
            <p className="font-mono text-mono-lg text-light-error tabular-nums mt-1">-{s?.maxDrawdownPct ?? 0}%</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">-${s?.maxDrawdownAmt ?? 0}</span>
          </div>
          <span className="w-9 h-9 rounded-full bg-light-error-container text-light-error flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">south_east</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div>
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">EXPECTANCY</span>
            <p className="font-mono text-mono-lg text-light-primary tabular-nums mt-1">
              {(s?.expectancyDollar ?? 0) >= 0 ? '+' : '-'}${Math.abs(s?.expectancyDollar ?? 0)}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Avg Hold: {s?.avgHoldingMinutes ?? 0}m
            </span>
          </div>
          <span className="w-9 h-9 rounded-full bg-light-secondary-container text-light-secondary flex items-center justify-center">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">star</span>
          </span>
        </article>
      </div>

      {/* Equity Curve & Session Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="lg:col-span-8 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Cumulative Equity Curve</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {s?.totalTrades ?? 0} trades • Starting ${s?.startingBalance?.toLocaleString('en-US') ?? '0'}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-mono text-mono-sm">
              {(s?.returnPct ?? 0) >= 0 ? '+' : ''}{s?.returnPct ?? 0}%
            </span>
          </div>
          {polyline ? (
            <svg viewBox="0 0 640 190" className="w-full h-52" role="img" aria-label="Equity curve">
              <defs>
                <linearGradient id="anaCurveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1D6FF2" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#1D6FF2" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="16" y1="36" x2="624" y2="36" stroke="#DCE7F7" strokeDasharray="4 4" />
              <line x1="16" y1="102" x2="624" y2="102" stroke="#DCE7F7" strokeDasharray="4 4" />
              <line x1="16" y1="168" x2="624" y2="168" stroke="#DCE7F7" strokeDasharray="4 4" />
              <polygon fill="url(#anaCurveFill)" points={`${polyline} 624,178 16,178`} />
              <polyline fill="none" stroke="#1D6FF2" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={polyline} />
            </svg>
          ) : (
            <div className="h-52 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
              No closed trades yet.
            </div>
          )}
        </article>

        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">Session &amp; Direction Split</h2>
          <div className="flex flex-col gap-3">
            {bySession.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">No session data yet.</p>
            ) : (
              bySession.map((item) => (
                <div key={item.key} className="flex items-center justify-between p-2.5 rounded-xl bg-light-surface-container-low">
                  <div>
                    <p className="font-label text-label-sm text-light-on-surface">{item.key}</p>
                    <p className="font-body text-[11px] text-light-on-surface-variant">{item.trades} trades • {item.winRate}% WR</p>
                  </div>
                  <span className={`font-mono text-mono-sm font-semibold ${item.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {item.netPnl >= 0 ? '+' : '-'}${Math.abs(item.netPnl).toFixed(2)}
                  </span>
                </div>
              ))
            )}
          </div>
          {byDirection.length > 0 && (
            <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between gap-2">
              {byDirection.map((d) => (
                <div key={d.key} className="flex-1 p-2 rounded-xl bg-light-surface-container-low text-center">
                  <p className="font-label text-[11px] text-light-on-surface-variant">{d.key}</p>
                  <p className={`font-mono text-mono-sm font-semibold ${d.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {d.winRate}% ({d.trades})
                  </p>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>

      {/* Day of Week & Pair Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <div className="lg:col-span-8 overflow-x-auto rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface">Performance by Currency Pair</h2>
            <Link to="/journal" className="font-label text-[12px] text-light-primary hover:underline">
              View All Trades →
            </Link>
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Trades</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Win Rate</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Expectancy</th>
                <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {byPair.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-gutter-lg py-6 text-center font-body text-body-sm text-light-on-surface-variant">
                    No pair statistics available yet.
                  </td>
                </tr>
              ) : (
                byPair.map((row) => (
                  <tr key={row.key}>
                    <td className="px-gutter-lg py-3 font-mono text-mono-md font-semibold text-light-on-surface">{row.key}</td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-right">{row.trades}</td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-right">{row.winRate}%</td>
                    <td className={`px-gutter-md py-3 font-mono text-mono-md font-semibold text-right ${row.expectancyR >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {row.expectancyR >= 0 ? '+' : ''}{row.expectancyR}R
                    </td>
                    <td className={`px-gutter-lg py-3 font-mono text-mono-md font-semibold text-right ${row.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {row.netPnl >= 0 ? '+' : '-'}${Math.abs(row.netPnl).toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
          <h2 className="font-title text-title-md text-light-on-surface">Day of Week Performance</h2>
          {byDay.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No daily breakdown yet.</p>
          ) : (
            byDay.map((d) => (
              <div key={d.key} className="flex items-center justify-between py-2 border-b border-light-outline-variant last:border-b-0">
                <span className="font-label text-label-sm text-light-on-surface">{d.key} ({d.trades})</span>
                <span className={`font-mono text-mono-sm font-semibold ${d.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                  {d.netPnl >= 0 ? '+' : '-'}${Math.abs(d.netPnl).toFixed(2)}
                </span>
              </div>
            ))
          )}
        </article>
      </div>
    </WorkspaceShell>
  );
};
