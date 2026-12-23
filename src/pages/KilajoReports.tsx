import React from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

export const KilajoReports: React.FC = () => {
  const { analytics, userId, selectedAccountId } = useTrading();
  const s = analytics?.summary;
  const pairs = analytics?.byPair || [];
  const setups = analytics?.bySetup || [];

  const handleExportCsv = async () => {
    const res = await fetch(`/api/reports/export?accountId=${encodeURIComponent(selectedAccountId)}`, {
      headers: { 'X-User-Id': userId },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kilajo-trades-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // Measured facts vs suggestions strictly derived from real recorded history
  const topPair = pairs[0];
  const worstPair = pairs.length > 1 ? pairs[pairs.length - 1] : null;
  const bestSetup = setups[0];

  return (
    <WorkspaceShell title="Reports & Insights" subtitle="CSV / Printable PDF Export & Evidence-Based Insights">
      <div className="flex flex-wrap items-center justify-between gap-gutter-md p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
        <div>
          <h2 className="font-title text-title-lg text-light-on-surface">Export Trading Performance</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Download raw execution history as CSV or print/save a formatted PDF report.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">print</span>
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
          <h3 className="font-title text-title-md text-light-on-surface">Measured Facts (From Recorded Trades)</h3>
          {s && s.totalTrades > 0 ? (
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant list-disc pl-5">
              <li>Recorded {s.totalTrades} closed trade(s) with a {s.winRate}% win rate and {s.profitFactor} profit factor.</li>
              <li>Net P&amp;L is {s.netPnl >= 0 ? '+' : '-'}${Math.abs(s.netPnl).toFixed(2)} with maximum drawdown of -{s.maxDrawdownPct}%.</li>
              {topPair && <li>Top performing instrument: {topPair.key} ({topPair.netPnl >= 0 ? '+' : '-'}${Math.abs(topPair.netPnl).toFixed(2)} across {topPair.trades} trade(s)).</li>}
              {bestSetup && <li>Top setup: {bestSetup.key} ({bestSetup.winRate}% win rate).</li>}
            </ul>
          ) : (
            <p className="font-body text-body-sm text-light-on-surface-variant">No closed trades recorded yet to measure.</p>
          )}
        </article>

        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
          <h3 className="font-title text-title-md text-light-primary">Actionable Suggestions</h3>
          {s && s.totalTrades > 0 ? (
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant list-disc pl-5">
              {worstPair && worstPair.netPnl < 0 && (
                <li>Review execution rules on {worstPair.key} (currently -${Math.abs(worstPair.netPnl).toFixed(2)}). Consider reducing risk size until expectancy turns positive.</li>
              )}
              {s.currentLossStreak >= 2 && (
                <li>You have a {s.currentLossStreak}-trade loss streak. Step down risk by 50% until your next A+ setup wins.</li>
              )}
              <li>Continue tagging every MT5-imported trade with ICT/SMC setups and mindset reviews to sharpen setup expectancy.</li>
            </ul>
          ) : (
            <p className="font-body text-body-sm text-light-on-surface-variant">Log or sync trades to receive personalized suggestions.</p>
          )}
        </article>
      </div>
    </WorkspaceShell>
  );
};
