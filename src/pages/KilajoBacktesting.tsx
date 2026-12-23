import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface BacktestSession {
  id: string;
  name: string;
  symbol: string;
  timeframe: string;
  strategy_tag: string;
  market_condition: string;
  total_trades: number;
  wins: number;
  net_r: number;
  net_pnl: number;
  notes: string;
  screenshot_url: string;
  created_at: string;
}

export const KilajoBacktesting: React.FC = () => {
  const { apiFetch, analytics } = useTrading();
  const [sessions, setSessions] = useState<BacktestSession[]>([]);
  const [name, setName] = useState('');
  const [symbol, setSymbol] = useState('EUR/USD');
  const [timeframe, setTimeframe] = useState('M15');
  const [strategyTag, setStrategyTag] = useState('MSS + FVG');
  const [marketCondition, setMarketCondition] = useState('Trending');
  const [totalTrades, setTotalTrades] = useState('20');
  const [wins, setWins] = useState('13');
  const [netR, setNetR] = useState('14.5');
  const [screenshotUrl, setScreenshotUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const loadSessions = useCallback(async () => {
    try {
      const res = await apiFetch<{ sessions: BacktestSession[] }>('/api/backtesting');
      setSessions(res.sessions);
    } catch {
      // offline
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await apiFetch('/api/backtesting', {
      method: 'POST',
      body: JSON.stringify({
        name,
        symbol,
        timeframe,
        strategyTag,
        marketCondition,
        totalTrades: parseInt(totalTrades, 10) || 0,
        wins: parseInt(wins, 10) || 0,
        netR: parseFloat(netR) || 0,
        screenshotUrl,
        notes,
      }),
    });
    setName('');
    setNotes('');
    setScreenshotUrl('');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
    await loadSessions();
  };

  const btTotalTrades = sessions.reduce((s, x) => s + x.total_trades, 0);
  const btWins = sessions.reduce((s, x) => s + x.wins, 0);
  const btWinRate = btTotalTrades > 0 ? Number(((btWins / btTotalTrades) * 100).toFixed(1)) : 0;
  const btNetR = Number(sessions.reduce((s, x) => s + x.net_r, 0).toFixed(2));
  const btAvgR = btTotalTrades > 0 ? Number((btNetR / btTotalTrades).toFixed(2)) : 0;

  const liveWinRate = analytics?.summary.winRate ?? 0;
  const liveAvgR = analytics?.summary.avgR ?? 0;
  const liveTrades = analytics?.summary.totalTrades ?? 0;
  const wrGap = Number((liveWinRate - btWinRate).toFixed(1));

  // Backtest Analyzer: Strategy & Market Condition Breakdown + Cumulative R-Curve
  const analyzer = useMemo(() => {
    const byStrategy = new Map<string, { trades: number; wins: number; netR: number }>();
    const byCondition = new Map<string, { trades: number; wins: number; netR: number }>();

    const chronological = [...sessions].reverse();
    let cumR = 0;
    const rCurve: Array<{ label: string; cumR: number }> = [{ label: 'Start', cumR: 0 }];

    for (const s of chronological) {
      cumR += Number(s.net_r || 0);
      rCurve.push({ label: s.name, cumR: Number(cumR.toFixed(2)) });

      const stKey = s.strategy_tag || 'Custom';
      const stCur = byStrategy.get(stKey) || { trades: 0, wins: 0, netR: 0 };
      stCur.trades += s.total_trades;
      stCur.wins += s.wins;
      stCur.netR += s.net_r;
      byStrategy.set(stKey, stCur);

      const mcKey = s.market_condition || 'Trending';
      const mcCur = byCondition.get(mcKey) || { trades: 0, wins: 0, netR: 0 };
      mcCur.trades += s.total_trades;
      mcCur.wins += s.wins;
      mcCur.netR += s.net_r;
      byCondition.set(mcKey, mcCur);
    }

    const toArr = (m: Map<string, { trades: number; wins: number; netR: number }>) =>
      Array.from(m.entries())
        .map(([key, v]) => ({
          key,
          trades: v.trades,
          wins: v.wins,
          winRate: v.trades > 0 ? Math.round((v.wins / v.trades) * 100) : 0,
          netR: Number(v.netR.toFixed(2)),
        }))
        .sort((a, b) => b.netR - a.netR);

    let polyline = '';
    if (rCurve.length >= 2) {
      const minR = Math.min(...rCurve.map((p) => p.cumR));
      const maxR = Math.max(...rCurve.map((p) => p.cumR));
      const span = Math.max(1, maxR - minR);
      polyline = rCurve
        .map((p, idx) => {
          const x = 16 + (idx / (rCurve.length - 1)) * 588;
          const y = 132 - ((p.cumR - minR) / span) * 108;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    }

    return {
      strategies: toArr(byStrategy),
      conditions: toArr(byCondition),
      rCurve,
      polyline,
    };
  }, [sessions]);

  const formTradesNum = Math.max(0, parseInt(totalTrades, 10) || 0);
  const formWinsNum = Math.min(formTradesNum, Math.max(0, parseInt(wins, 10) || 0));
  const formPreviewWr = formTradesNum > 0 ? ((formWinsNum / formTradesNum) * 100).toFixed(1) : '0.0';

  return (
    <WorkspaceShell title="Backtesting Journal" subtitle="Historical Simulation Analyzer & Live Execution Benchmark">
      {/* Top 4-Card KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">BACKTEST WIN RATE</span>
            <p className="font-mono text-mono-lg font-bold text-light-primary tabular-nums mt-0.5">{btWinRate}%</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {btWins}/{btTotalTrades} trades • {sessions.length} session(s)
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">science</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">BACKTEST NET R</span>
            <p className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${btNetR >= 0 ? 'text-success' : 'text-light-error'}`}>
              {btNetR >= 0 ? '+' : ''}{btNetR}R
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Avg {btAvgR >= 0 ? '+' : ''}{btAvgR}R / trade
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-success-container text-success flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">trending_up</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">LIVE EXECUTION</span>
            <p className="font-mono text-mono-lg font-bold text-success tabular-nums mt-0.5">
              {liveWinRate}% <span className="text-[13px] font-medium text-light-on-surface-variant">({liveAvgR >= 0 ? '+' : ''}{liveAvgR}R)</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">{liveTrades} live/MT5 trades</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">show_chart</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">LIVE vs BACKTEST GAP</span>
            <p className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${wrGap >= 0 ? 'text-success' : 'text-warning'}`}>
              {btTotalTrades > 0 ? `${wrGap >= 0 ? '+' : ''}${wrGap}%` : '—'}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {btTotalTrades === 0 ? 'Log a session to compare' : wrGap >= 0 ? 'Live meets/beats backtest' : 'Execution below backtest'}
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">compare_arrows</span>
          </span>
        </article>
      </div>

      {/* Backtest Analyzer (Cumulative R-Curve + Strategy & Market Condition Breakdown) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="lg:col-span-6 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Backtest Cumulative R-Curve &amp; Live Benchmark</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">Visual edge trajectory across recorded backtesting sessions</p>
          </div>

          {analyzer.polyline ? (
            <svg viewBox="0 0 620 150" className="w-full h-40" role="img" aria-label="Backtest cumulative R curve">
              <defs>
                <linearGradient id="btFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#1D6FF2" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#1D6FF2" stopOpacity="0" />
                </linearGradient>
              </defs>
              <line x1="16" y1="24" x2="604" y2="24" stroke="#DCE7F7" strokeDasharray="4 4" />
              <line x1="16" y1="78" x2="604" y2="78" stroke="#DCE7F7" strokeDasharray="4 4" />
              <line x1="16" y1="132" x2="604" y2="132" stroke="#DCE7F7" strokeDasharray="4 4" />
              <polygon fill="url(#btFill)" points={`${analyzer.polyline} 604,136 16,136`} />
              <polyline fill="none" stroke="#1D6FF2" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={analyzer.polyline} />
            </svg>
          ) : (
            <div className="h-36 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
              Log at least 1 backtest session to plot your simulated R-curve.
            </div>
          )}

          {/* Win Rate Comparison Bars */}
          <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-label text-light-on-surface">Backtest Win Rate</span>
              <span className="font-mono font-semibold text-light-primary">{btWinRate}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
              <div className="h-full bg-light-primary rounded-full" style={{ width: `${Math.min(100, btWinRate)}%` }} />
            </div>
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-label text-light-on-surface">Live / MT5 Win Rate</span>
              <span className="font-mono font-semibold text-success">{liveWinRate}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
              <div className="h-full bg-success rounded-full" style={{ width: `${Math.min(100, liveWinRate)}%` }} />
            </div>
          </div>
        </article>

        <article className="lg:col-span-6 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Backtest Analyzer by Setup &amp; Regime</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">Which strategies and market conditions perform best in simulation</p>
          </div>
          {sessions.length === 0 ? (
            <div className="flex-1 rounded-xl bg-light-surface-container-low flex items-center justify-center p-6 text-center font-body text-body-sm text-light-on-surface-variant">
              Save your first backtesting session below to see strategy and market-condition analytics.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-2">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">By Strategy</span>
                {analyzer.strategies.map((st) => (
                  <div key={st.key} className="p-2.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between text-[12px]">
                    <div className="min-w-0">
                      <span className="font-label font-semibold text-light-on-surface block truncate">{st.key}</span>
                      <span className="font-mono text-[10px] text-light-on-surface-variant">{st.trades} tr • {st.winRate}% WR</span>
                    </div>
                    <span className={`font-mono font-bold ${st.netR >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {st.netR >= 0 ? '+' : ''}{st.netR}R
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-2">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">By Market Condition</span>
                {analyzer.conditions.map((mc) => (
                  <div key={mc.key} className="p-2.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between text-[12px]">
                    <div className="min-w-0">
                      <span className="font-label font-semibold text-light-on-surface block truncate">{mc.key}</span>
                      <span className="font-mono text-[10px] text-light-on-surface-variant">{mc.trades} tr • {mc.winRate}% WR</span>
                    </div>
                    <span className={`font-mono font-bold ${mc.netR >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {mc.netR >= 0 ? '+' : ''}{mc.netR}R
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* Form + Recorded Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        <article className="lg:col-span-5 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Log Backtesting Session</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Preview Win Rate: <strong className="font-mono text-light-primary">{formPreviewWr}%</strong></p>
            </div>
          </div>
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Session Name</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Q3 EURUSD NY Killzone" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            </label>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Currency Pair</span>
                <input type="text" value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="EUR/USD" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Timeframe</span>
                <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono">
                  <option>M5</option><option>M15</option><option>H1</option><option>H4</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Strategy Tag</span>
                <input type="text" value={strategyTag} onChange={(e) => setStrategyTag(e.target.value)} placeholder="MSS + FVG" className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Market Condition</span>
                <select value={marketCondition} onChange={(e) => setMarketCondition(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                  <option>Trending</option><option>Ranging</option><option>High Volatility</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Total Trades</span>
                <input type="number" value={totalTrades} onChange={(e) => setTotalTrades(e.target.value)} placeholder="20" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Winning Trades</span>
                <input type="number" value={wins} onChange={(e) => setWins(e.target.value)} placeholder="13" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Net R-Multiple</span>
              <input type="number" step="0.1" value={netR} onChange={(e) => setNetR(e.target.value)} placeholder="14.5" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Chart Screenshot URL (Optional)</span>
              <input type="url" value={screenshotUrl} onChange={(e) => setScreenshotUrl(e.target.value)} placeholder="https://..." className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Observations</span>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Session observations, rule refinements..." className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            </label>
            <button type="submit" className="mt-1 py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container transition-colors text-light-on-primary font-label text-label-sm shadow-sm">
              {savedNotice ? 'Session Saved ✓' : 'Save Backtest Session'}
            </button>
          </form>
        </article>

        <article className="lg:col-span-7 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">Recorded Sessions ({sessions.length})</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">All saved historical backtesting runs</p>
          </div>
          {sessions.length === 0 ? (
            <div className="p-gutter-xl rounded-xl bg-light-surface-container-low text-center font-body text-body-sm text-light-on-surface-variant">
              No backtesting sessions recorded yet. Use the form on the left to log your first simulation.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
              {sessions.map((s) => {
                const wr = s.total_trades > 0 ? Math.round((s.wins / s.total_trades) * 100) : 0;
                const avgSessionR = s.total_trades > 0 ? (s.net_r / s.total_trades).toFixed(2) : '0.00';
                return (
                  <div
                    key={s.id}
                    className={`p-gutter-md rounded-2xl bg-light-surface-container-low border border-light-outline-variant border-l-4 ${
                      s.net_r >= 0 ? 'border-l-success' : 'border-l-light-error'
                    } flex flex-col justify-between gap-2`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-title text-title-md text-light-on-surface truncate">{s.name}</h3>
                        <p className="font-mono text-[11px] text-light-on-surface-variant">
                          {s.symbol} • {s.timeframe} • {s.market_condition}
                        </p>
                      </div>
                      <span className={`font-mono text-title-md font-bold shrink-0 ${s.net_r >= 0 ? 'text-success' : 'text-light-error'}`}>
                        {s.net_r >= 0 ? '+' : ''}{s.net_r}R
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] pt-2 border-t border-light-outline-variant/60">
                      <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-light-primary">
                        {s.strategy_tag}
                      </span>
                      <span className="font-mono text-light-on-surface-variant">
                        {s.wins}/{s.total_trades} ({wr}%) • {avgSessionR}R/tr
                      </span>
                    </div>
                    {s.notes && (
                      <p className="font-body text-[11px] text-light-on-surface-variant line-clamp-2">{s.notes}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>
    </WorkspaceShell>
  );
};
