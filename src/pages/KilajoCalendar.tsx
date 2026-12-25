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

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const KilajoCalendar: React.FC = () => {
  const { trades, apiFetch } = useTrading();
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayStr);

  // Track currently viewed month (YYYY-MM)
  const [viewYear, setViewYear] = useState(() => new Date().getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getUTCMonth()); // 0-indexed

  const [journals, setJournals] = useState<DailyJournal[]>([]);
  const [bias, setBias] = useState('Neutral');
  const [marketNotes, setMarketNotes] = useState('');
  const [lessonsLearned, setLessonsLearned] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Aggregate daily trade stats
  const dailyMap = useMemo(() => {
    const map = new Map<string, { pnl: number; count: number; wins: number; losses: number }>();
    for (const t of trades) {
      const day = (t.closed_at || t.opened_at || '').slice(0, 10);
      if (!day) continue;
      const cur = map.get(day) || { pnl: 0, count: 0, wins: 0, losses: 0 };
      const pnl = Number(t.net_pnl || 0);
      cur.pnl += pnl;
      cur.count += 1;
      if (pnl > 0) cur.wins += 1;
      else if (pnl < 0) cur.losses += 1;
      map.set(day, cur);
    }
    return map;
  }, [trades]);

  const journalDateSet = useMemo(
    () => new Set(journals.filter((j) => j.market_notes || j.lessons_learned).map((j) => j.journal_date)),
    [journals]
  );

  const loadJournals = useCallback(async () => {
    try {
      const res = await apiFetch<{ journals: DailyJournal[] }>('/api/daily-journals');
      setJournals(res.journals || []);
    } catch {
      // offline
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadJournals();
  }, [loadJournals]);

  useEffect(() => {
    const match = journals.find((j) => j.journal_date === selectedDate);
    if (match) {
      setBias(match.bias || 'Neutral');
      setMarketNotes(match.market_notes || '');
      setLessonsLearned(match.lessons_learned || '');
    } else {
      setBias('Neutral');
      setMarketNotes('');
      setLessonsLearned('');
    }
  }, [journals, selectedDate]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/daily-journals', {
      method: 'PUT',
      body: JSON.stringify({ journalDate: selectedDate, bias, marketNotes, lessonsLearned }),
    });
    await loadJournals();
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  // Build calendar weeks for viewYear / viewMonth
  const { weeks, monthStats } = useMemo(() => {
    const firstDay = new Date(Date.UTC(viewYear, viewMonth, 1));
    const startWeekday = firstDay.getUTCDay(); // 0..6
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i += 1) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      const mStr = String(viewMonth + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      cells.push({ dateStr: `${viewYear}-${mStr}-${dStr}`, dayNum: d });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ dateStr: null, dayNum: null });
    }

    const weekRows: Array<{
      cells: typeof cells;
      weekPnl: number;
      weekTrades: number;
    }> = [];

    let mNetPnl = 0;
    let mTrades = 0;
    let mWinDays = 0;
    let mLossDays = 0;
    let mWins = 0;
    let bestDay = 0;
    let worstDay = 0;

    for (let i = 0; i < cells.length; i += 7) {
      const slice = cells.slice(i, i + 7);
      let weekPnl = 0;
      let weekTrades = 0;
      for (const c of slice) {
        if (!c.dateStr) continue;
        const info = dailyMap.get(c.dateStr);
        if (info) {
          weekPnl += info.pnl;
          weekTrades += info.count;
          mNetPnl += info.pnl;
          mTrades += info.count;
          mWins += info.wins;
          if (info.pnl > 0) mWinDays += 1;
          else if (info.pnl < 0) mLossDays += 1;
          if (info.pnl > bestDay) bestDay = info.pnl;
          if (info.pnl < worstDay) worstDay = info.pnl;
        }
      }
      weekRows.push({ cells: slice, weekPnl, weekTrades });
    }

    return {
      weeks: weekRows,
      monthStats: {
        netPnl: mNetPnl,
        trades: mTrades,
        winDays: mWinDays,
        lossDays: mLossDays,
        tradeWinRate: mTrades > 0 ? Math.round((mWins / mTrades) * 100) : 0,
        bestDay,
        worstDay,
      },
    };
  }, [viewYear, viewMonth, dailyMap]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const now = new Date();
    setViewYear(now.getUTCFullYear());
    setViewMonth(now.getUTCMonth());
    setSelectedDate(todayStr);
  };

  const dayTrades = trades.filter((t) => (t.closed_at || t.opened_at || '').startsWith(selectedDate));
  const selectedDayStats = dailyMap.get(selectedDate);

  return (
    <WorkspaceShell title="Trading Calendar" subtitle="Monthly P&L Heatmap, Weekly Totals & Daily Execution Journal">
      {/* Monthly Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">
              {MONTH_NAMES[viewMonth]} NET P&amp;L
            </span>
            <p className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${monthStats.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
              {monthStats.netPnl >= 0 ? '+' : '-'}${Math.abs(monthStats.netPnl).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {monthStats.winDays + monthStats.lossDays} active trading day(s)
            </span>
          </div>
          <span className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${monthStats.netPnl >= 0 ? 'bg-success-container text-success' : 'bg-light-error-container text-light-error'}`}>
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">calendar_month</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">WINNING / LOSING DAYS</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">
              <span className="text-success">{monthStats.winDays}W</span> / <span className="text-light-error">{monthStats.lossDays}L</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Day Win Rate {monthStats.winDays + monthStats.lossDays > 0 ? Math.round((monthStats.winDays / (monthStats.winDays + monthStats.lossDays)) * 100) : 0}%
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">event_available</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">MONTH TRADES &amp; WR</span>
            <p className="font-mono text-mono-lg font-bold text-light-primary tabular-nums mt-0.5">
              {monthStats.trades} <span className="text-[13px] font-medium text-light-on-surface-variant">({monthStats.tradeWinRate}% WR)</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Closed &amp; synced executions</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">candlestick_chart</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">BEST / WORST DAY</span>
            <p className="font-mono text-mono-md font-bold tabular-nums mt-0.5">
              <span className="text-success">+${monthStats.bestDay.toFixed(0)}</span> / <span className="text-light-error">-${Math.abs(monthStats.worstDay).toFixed(0)}</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Daily peak &amp; drawdown</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">leaderboard</span>
          </span>
        </article>
      </div>

      {/* Main Calendar Grid + Selected Day Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
        {/* Monthly Calendar Heatmap */}
        <article className="xl:col-span-8 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goPrevMonth}
                aria-label="Previous month"
                className="w-8 h-8 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_left</span>
              </button>
              <h2 className="font-title text-title-lg text-light-on-surface min-w-[160px] text-center">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </h2>
              <button
                type="button"
                onClick={goNextMonth}
                aria-label="Next month"
                className="w-8 h-8 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">chevron_right</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={goToday}
                className="px-3 py-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container font-label text-[11px] text-light-on-surface"
              >
                Today
              </button>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  setSelectedDate(val);
                  const [y, m] = val.split('-').map(Number);
                  if (y && m) {
                    setViewYear(y);
                    setViewMonth(m - 1);
                  }
                }}
                aria-label="Jump to date"
                className="rounded-full border-light-outline-variant bg-light-surface-container-low font-mono text-[12px] px-3 py-1"
              />
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 lg:grid-cols-8 gap-1 sm:gap-1.5">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="text-center font-label text-[10px] sm:text-[11px] font-semibold text-light-on-surface-variant uppercase py-1">
                {wd}
              </div>
            ))}
            <div className="hidden lg:block text-center font-label text-[11px] font-semibold text-light-primary uppercase py-1">
              Weekly
            </div>
          </div>

          {/* Calendar Rows */}
          <div className="flex flex-col gap-1 sm:gap-1.5">
            {weeks.map((wk, wIdx) => (
              <div key={wIdx} className="grid grid-cols-7 lg:grid-cols-8 gap-1 sm:gap-1.5">
                {wk.cells.map((cell, cIdx) => {
                  if (!cell.dateStr || !cell.dayNum) {
                    return <div key={cIdx} className="min-h-[56px] sm:min-h-[78px] rounded-xl bg-light-surface-container-low/40" />;
                  }

                  const info = dailyMap.get(cell.dateStr);
                  const isSelected = selectedDate === cell.dateStr;
                  const isToday = todayStr === cell.dateStr;
                  const hasNote = journalDateSet.has(cell.dateStr);

                  let cellBg = 'bg-light-surface-container-low/70 border-light-outline-variant/60 hover:border-light-primary/40';
                  if (info) {
                    if (info.pnl > 0) {
                      cellBg = 'bg-success-container/55 border-success/40 hover:border-success';
                    } else if (info.pnl < 0) {
                      cellBg = 'bg-light-error-container/55 border-light-error/40 hover:border-light-error';
                    } else {
                      cellBg = 'bg-light-surface-container border-light-outline-variant';
                    }
                  }

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateStr!)}
                      className={`min-h-[56px] sm:min-h-[78px] p-1 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition-all ${cellBg} ${
                        isSelected ? 'ring-2 ring-light-primary shadow-sm' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`font-mono text-[10px] sm:text-[11px] font-semibold px-1 sm:px-1.5 py-0.5 rounded-md ${
                            isToday
                              ? 'bg-light-primary text-white'
                              : 'text-light-on-surface-variant'
                          }`}
                        >
                          {cell.dayNum}
                        </span>
                        {hasNote && (
                          <span
                            className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-light-primary"
                            title="Daily note recorded"
                          />
                        )}
                      </div>

                      {info ? (
                        <div className="mt-0.5 sm:mt-1 min-w-0">
                          <p
                            className={`font-mono text-[10px] sm:text-[12px] font-bold leading-tight tabular-nums truncate ${
                              info.pnl >= 0 ? 'text-success' : 'text-light-error'
                            }`}
                          >
                            {info.pnl >= 0 ? '+' : '-'}${Math.abs(info.pnl).toFixed(0)}
                          </p>
                          <span className="hidden sm:block font-mono text-[9px] text-light-on-surface-variant">
                            {info.count} tr • {Math.round((info.wins / info.count) * 100)}%
                          </span>
                        </div>
                      ) : (
                        <span className="font-mono text-[10px] text-light-on-surface-variant/40">—</span>
                      )}
                    </button>
                  );
                })}

                {/* Weekly Total Card */}
                <div className="hidden lg:flex min-h-[78px] p-2 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex-col justify-between">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Wk {wIdx + 1}</span>
                  {wk.weekTrades > 0 ? (
                    <div>
                      <p className={`font-mono text-[12px] font-bold tabular-nums ${wk.weekPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                        {wk.weekPnl >= 0 ? '+' : '-'}${Math.abs(wk.weekPnl).toFixed(0)}
                      </p>
                      <span className="font-mono text-[10px] text-light-on-surface-variant">{wk.weekTrades} trades</span>
                    </div>
                  ) : (
                    <span className="font-mono text-[11px] text-light-on-surface-variant/50">$0</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </article>

        {/* Selected Day Trades + Daily Journal */}
        <div className="xl:col-span-4 flex flex-col gap-gutter-lg">
          {/* Selected Day Executions */}
          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-title text-title-md text-light-on-surface">{selectedDate}</h2>
                <p className="font-body text-[12px] text-light-on-surface-variant">
                  {dayTrades.length} trade(s) executed
                </p>
              </div>
              {selectedDayStats && (
                <span
                  className={`px-3 py-1 rounded-full font-mono text-[12px] font-bold ${
                    selectedDayStats.pnl >= 0
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                  }`}
                >
                  {selectedDayStats.pnl >= 0 ? '+' : '-'}${Math.abs(selectedDayStats.pnl).toFixed(2)}
                </span>
              )}
            </div>

            {dayTrades.length === 0 ? (
              <div className="p-4 rounded-xl bg-light-surface-container-low text-center font-body text-[12px] text-light-on-surface-variant">
                No trades recorded on {selectedDate}.
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-1">
                {dayTrades.map((t) => {
                  const isWin = t.net_pnl >= 0;
                  return (
                    <div
                      key={t.id}
                      className={`p-2.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant border-l-4 ${
                        isWin ? 'border-l-success' : 'border-l-light-error'
                      } flex items-center justify-between gap-2`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[12px] font-bold text-light-on-surface">{t.symbol}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[9px] font-label font-semibold ${
                              t.direction === 'LONG'
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {t.direction}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-light-on-surface-variant">
                          {t.volume} lots • {t.setup_name || 'MT5 Sync'}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className={`block font-mono text-[12px] font-bold ${isWin ? 'text-success' : 'text-light-error'}`}>
                          {isWin ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)}
                        </span>
                        {t.r_multiple !== 0 && (
                          <span className="font-mono text-[10px] text-light-on-surface-variant">
                            {t.r_multiple > 0 ? '+' : ''}{t.r_multiple.toFixed(2)}R
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </article>

          {/* Daily Journal Form */}
          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-md text-light-on-surface">Daily Journal Notes</h2>
            <form onSubmit={handleSave} className="flex flex-col gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Daily Bias</span>
                <select
                  value={bias}
                  onChange={(e) => setBias(e.target.value)}
                  className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm"
                >
                  <option>Bullish</option>
                  <option>Bearish</option>
                  <option>Neutral</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Session &amp; Liquidity Notes</span>
                <textarea
                  rows={3}
                  value={marketNotes}
                  onChange={(e) => setMarketNotes(e.target.value)}
                  placeholder="HTF bias, key liquidity levels, London/NY plan..."
                  className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Lessons Learned</span>
                <textarea
                  rows={2}
                  value={lessonsLearned}
                  onChange={(e) => setLessonsLearned(e.target.value)}
                  placeholder="Execution discipline, improvements..."
                  className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm"
                />
              </label>
              <button
                type="submit"
                className="py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container transition-colors text-light-on-primary font-label text-label-sm shadow-sm"
              >
                {savedNotice ? 'Saved ✓' : 'Save Daily Note'}
              </button>
            </form>
          </article>
        </div>
      </div>
    </WorkspaceShell>
  );
};
