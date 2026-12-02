import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface DailyJournal {
  journal_date: string;
  bias: string;
  market_notes: string;
  lessons_learned: string;
  mood: string;
}

export const KilajoCalendar: React.FC = () => {
  const { trades, apiFetch } = useTrading();
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().slice(0, 10));
  const [bias, setBias] = useState('Bullish');
  const [marketNotes, setMarketNotes] = useState('');
  const [lessonsLearned, setLessonsLearned] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const dailyMap = useMemo(() => {
    const map = new Map<string, { pnl: number; count: number }>();
    for (const t of trades) {
      const day = (t.closed_at || t.opened_at || '').slice(0, 10);
      if (!day) continue;
      const cur = map.get(day) || { pnl: 0, count: 0 };
      cur.pnl += Number(t.net_pnl || 0);
      cur.count += 1;
      map.set(day, cur);
    }
    return map;
  }, [trades]);

  const loadJournal = useCallback(async () => {
    try {
      const res = await apiFetch<{ journals: DailyJournal[] }>('/api/daily-journals');
      const match = res.journals.find((j) => j.journal_date === selectedDate);
      if (match) {
        setBias(match.bias);
        setMarketNotes(match.market_notes);
        setLessonsLearned(match.lessons_learned);
      } else {
        setBias('Neutral');
        setMarketNotes('');
        setLessonsLearned('');
      }
    } catch {
      // offline
    }
  }, [apiFetch, selectedDate]);

  useEffect(() => {
    void loadJournal();
  }, [loadJournal]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/daily-journals', {
      method: 'PUT',
      body: JSON.stringify({ journalDate: selectedDate, bias, marketNotes, lessonsLearned }),
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  const dayTrades = trades.filter((t) => (t.closed_at || t.opened_at || '').startsWith(selectedDate));
  const daysArray = Array.from(dailyMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));

  return (
    <WorkspaceShell title="Trading Calendar" subtitle="Daily P&L Heatmap, Trade Count & Daily Notes">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-7 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface">Daily Performance Log</h2>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-sm"
            />
          </div>

          {daysArray.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No trading days recorded yet. Trades you log or sync from MT5 will populate this calendar automatically.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
              {daysArray.map(([day, info]) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDate(day)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    selectedDate === day
                      ? 'border-light-primary bg-[#E6F0FF]'
                      : 'border-light-outline-variant bg-light-surface-container-low'
                  }`}
                >
                  <span className="font-mono text-[11px] text-light-on-surface-variant">{day}</span>
                  <p className={`font-mono text-mono-md font-bold mt-0.5 ${info.pnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {info.pnl >= 0 ? '+' : '-'}${Math.abs(info.pnl).toFixed(2)}
                  </p>
                  <span className="font-body text-[11px] text-light-on-surface-variant">{info.count} trade(s)</span>
                </button>
              ))}
            </div>
          )}
        </article>

        <article className="lg:col-span-5 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">Journal for {selectedDate} ({dayTrades.length} trades)</h2>
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-sm">
            <select value={bias} onChange={(e) => setBias(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
              <option>Bullish</option>
              <option>Bearish</option>
              <option>Neutral</option>
            </select>
            <textarea
              rows={3}
              value={marketNotes}
              onChange={(e) => setMarketNotes(e.target.value)}
              placeholder="Session notes & key liquidity levels..."
              className="rounded-xl border-light-outline-variant bg-light-surface-container-low"
            />
            <textarea
              rows={2}
              value={lessonsLearned}
              onChange={(e) => setLessonsLearned(e.target.value)}
              placeholder="Lessons learned..."
              className="rounded-xl border-light-outline-variant bg-light-surface-container-low"
            />
            <button type="submit" className="py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              {savedNotice ? 'Saved ✓' : 'Save Daily Note'}
            </button>
          </form>
        </article>
      </div>
    </WorkspaceShell>
  );
};
