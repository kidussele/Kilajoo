import React, { useCallback, useEffect, useState } from 'react';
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
    await loadSessions();
  };

  const btTotalTrades = sessions.reduce((s, x) => s + x.total_trades, 0);
  const btWins = sessions.reduce((s, x) => s + x.wins, 0);
  const btWinRate = btTotalTrades > 0 ? Number(((btWins / btTotalTrades) * 100).toFixed(1)) : 0;
  const btNetR = Number(sessions.reduce((s, x) => s + x.net_r, 0).toFixed(2));

  return (
    <WorkspaceShell title="Backtesting Journal" subtitle="Record Historical Sessions & Compare Against Live Execution">
      {/* Backtest vs Live Comparison */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between">
          <div>
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Backtesting Aggregate</span>
            <p className="font-mono text-headline-md text-light-primary mt-1">{btWinRate}% Win • {btNetR >= 0 ? '+' : ''}{btNetR}R</p>
            <span className="font-body text-body-sm text-light-on-surface-variant">{btTotalTrades} simulated trades across {sessions.length} session(s)</span>
          </div>
          <span className="material-symbols-outlined text-[32px] text-light-primary" aria-hidden="true">science</span>
        </article>
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between">
          <div>
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Live / Demo Execution</span>
            <p className="font-mono text-headline-md text-success mt-1">{analytics?.summary.winRate ?? 0}% Win • {(analytics?.summary.avgR ?? 0) >= 0 ? '+' : ''}{analytics?.summary.avgR ?? 0}R avg</p>
            <span className="font-body text-body-sm text-light-on-surface-variant">{analytics?.summary.totalTrades ?? 0} recorded trades</span>
          </div>
          <span className="material-symbols-outlined text-[32px] text-success" aria-hidden="true">show_chart</span>
        </article>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-5 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <h2 className="font-title text-title-lg text-light-on-surface mb-4">Log Backtesting Session</h2>
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm">
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Session Name (e.g. Q3 EURUSD NY)" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            <div className="grid grid-cols-2 gap-gutter-sm">
              <input type="text" value={symbol} onChange={(e) => setSymbol(e.target.value)} placeholder="Pair" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              <select value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono">
                <option>M5</option><option>M15</option><option>H1</option><option>H4</option>
              </select>
              <input type="text" value={strategyTag} onChange={(e) => setStrategyTag(e.target.value)} placeholder="Strategy Tag" className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
              <select value={marketCondition} onChange={(e) => setMarketCondition(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                <option>Trending</option><option>Ranging</option><option>High Volatility</option>
              </select>
              <input type="number" value={totalTrades} onChange={(e) => setTotalTrades(e.target.value)} placeholder="Trades" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              <input type="number" value={wins} onChange={(e) => setWins(e.target.value)} placeholder="Wins" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </div>
            <input type="number" step="0.1" value={netR} onChange={(e) => setNetR(e.target.value)} placeholder="Net R-Multiple" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            <input type="url" value={screenshotUrl} onChange={(e) => setScreenshotUrl(e.target.value)} placeholder="Screenshot URL (optional)" className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observations..." className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            <button type="submit" className="py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              Save Backtest Session
            </button>
          </form>
        </article>

        <article className="lg:col-span-7 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">Recorded Sessions ({sessions.length})</h2>
          {sessions.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No backtesting sessions recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {sessions.map((s) => (
                <div key={s.id} className="p-gutter-md rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-title text-title-md text-light-on-surface">{s.name}</h3>
                    <p className="font-mono text-[12px] text-light-on-surface-variant">
                      {s.symbol} • {s.timeframe} • {s.strategy_tag} • {s.market_condition}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`font-mono text-mono-md font-bold ${s.net_r >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {s.net_r >= 0 ? '+' : ''}{s.net_r}R
                    </p>
                    <span className="font-body text-[11px] text-light-on-surface-variant">
                      {s.wins}/{s.total_trades} wins
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>
    </WorkspaceShell>
  );
};
