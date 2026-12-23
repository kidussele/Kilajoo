import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface PsychologyRecord {
  id: string;
  trade_id?: string | null;
  emotional_state: string;
  discipline_score: number;
  fomo_flag: number;
  revenge_flag: number;
  overtrading_flag: number;
  fear_greed_score: number;
  mistake_category: string;
  review_notes: string;
  created_at: string;
}

interface BehaviorFlag {
  id: string;
  symbol: string;
  date: string;
  type: 'REVENGE' | 'NO_SL' | 'OVERTRADING' | 'FOMO_TAG';
  detail: string;
  netPnl: number;
}

export const KilajoPsychology: React.FC = () => {
  const { apiFetch, trades, analytics, refreshAll } = useTrading();
  const [records, setRecords] = useState<PsychologyRecord[]>([]);
  const [selectedTradeId, setSelectedTradeId] = useState('');
  const [checklist, setChecklist] = useState({
    htfBiasAligned: true,
    liquiditySwept: true,
    riskCalculated: true,
    noHighImpactNews: true,
  });
  const [emotionalState, setEmotionalState] = useState('Calm');
  const [disciplineScore, setDisciplineScore] = useState(90);
  const [fearGreedScore, setFearGreedScore] = useState(50);
  const [fomoFlag, setFomoFlag] = useState(false);
  const [revengeFlag, setRevengeFlag] = useState(false);
  const [overtradingFlag, setOvertradingFlag] = useState(false);
  const [mistakeCategory, setMistakeCategory] = useState('None');
  const [reviewNotes, setReviewNotes] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const loadRecords = useCallback(async () => {
    try {
      const res = await apiFetch<{ records: PsychologyRecord[] }>('/api/psychology');
      setRecords(res.records);
    } catch {
      // offline
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  // Automatically analyze recorded MT5 & manual trades for psychological & discipline patterns
  const autoAnalysis = useMemo(() => {
    const sorted = [...trades].sort(
      (a, b) => new Date(a.opened_at).getTime() - new Date(b.opened_at).getTime()
    );
    const flags: BehaviorFlag[] = [];
    const dayCounts = new Map<string, number>();

    let slCount = 0;
    let tpCount = 0;
    let taggedCount = 0;
    let noSlCount = 0;
    let revengeCount = 0;
    let fomoTagCount = 0;

    for (let i = 0; i < sorted.length; i += 1) {
      const t = sorted[i];
      const day = (t.opened_at || '').slice(0, 10);
      if (day) dayCounts.set(day, (dayCounts.get(day) || 0) + 1);

      if (t.stop_loss && Number(t.stop_loss) > 0) {
        slCount += 1;
      } else {
        noSlCount += 1;
        flags.push({
          id: `${t.id}-nosl`,
          symbol: t.symbol,
          date: t.opened_at.slice(0, 16).replace('T', ' '),
          type: 'NO_SL',
          detail: 'Entered without a Stop Loss',
          netPnl: t.net_pnl,
        });
      }

      if (t.take_profit && Number(t.take_profit) > 0) tpCount += 1;
      if ((t.setup_name && t.setup_name.trim()) || (t.mindset && t.mindset.trim())) taggedCount += 1;

      const lowerMindset = (t.mindset || '').toLowerCase();
      if (lowerMindset.includes('fomo') || lowerMindset.includes('impatient') || lowerMindset.includes('chase')) {
        fomoTagCount += 1;
        flags.push({
          id: `${t.id}-fomo`,
          symbol: t.symbol,
          date: t.opened_at.slice(0, 16).replace('T', ' '),
          type: 'FOMO_TAG',
          detail: `Tagged mindset: ${t.mindset}`,
          netPnl: t.net_pnl,
        });
      }

      // Check revenge entry: opened <= 15 min after previous losing trade closed
      if (i > 0) {
        const prev = sorted[i - 1];
        if (prev.net_pnl < 0 && prev.closed_at) {
          const prevCloseMs = new Date(prev.closed_at).getTime();
          const curOpenMs = new Date(t.opened_at).getTime();
          const diffMin = (curOpenMs - prevCloseMs) / 60000;
          if (diffMin >= 0 && diffMin <= 15) {
            revengeCount += 1;
            flags.push({
              id: `${t.id}-rev`,
              symbol: t.symbol,
              date: t.opened_at.slice(0, 16).replace('T', ' '),
              type: 'REVENGE',
              detail: `Opened ${Math.round(diffMin)}m after a loss on ${prev.symbol}`,
              netPnl: t.net_pnl,
            });
          }
        }
      }
    }

    let overtradingDays = 0;
    for (const [day, cnt] of dayCounts.entries()) {
      if (cnt >= 4) {
        overtradingDays += 1;
        flags.push({
          id: `day-${day}`,
          symbol: `${cnt} Trades`,
          date: day,
          type: 'OVERTRADING',
          detail: `High frequency session (${cnt} trades in one day)`,
          netPnl: sorted
            .filter((t) => (t.opened_at || '').startsWith(day))
            .reduce((s, t) => s + Number(t.net_pnl || 0), 0),
        });
      }
    }

    const total = sorted.length;
    const slRate = total > 0 ? Math.round((slCount / total) * 100) : 0;
    const tpRate = total > 0 ? Math.round((tpCount / total) * 100) : 0;
    const tagRate = total > 0 ? Math.round((taggedCount / total) * 100) : 0;

    // Objective trade-derived discipline score (0-100)
    const rawScore =
      total > 0
        ? slRate * 0.45 + tpRate * 0.25 + tagRate * 0.3 - revengeCount * 6 - overtradingDays * 5
        : 0;
    const autoDiscipline = total > 0 ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;

    return {
      total,
      slRate,
      tpRate,
      tagRate,
      noSlCount,
      revengeCount,
      fomoTagCount,
      overtradingDays,
      autoDiscipline,
      flags: flags.reverse().slice(0, 12),
    };
  }, [trades]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/psychology', {
      method: 'POST',
      body: JSON.stringify({
        tradeId: selectedTradeId || null,
        checklist,
        emotionalState,
        disciplineScore,
        fearGreedScore,
        fomoFlag,
        revengeFlag,
        overtradingFlag,
        mistakeCategory,
        reviewNotes,
      }),
    });

    // Also update the linked trade's mindset tag if a trade was selected
    if (selectedTradeId) {
      await apiFetch(`/api/trades/${encodeURIComponent(selectedTradeId)}`, {
        method: 'PUT',
        body: JSON.stringify({ mindset: emotionalState }),
      }).catch(() => {});
      await refreshAll();
    }

    setReviewNotes('');
    setSelectedTradeId('');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
    await loadRecords();
  };

  const manualAvg =
    records.length > 0
      ? Math.round(records.reduce((s, r) => s + r.discipline_score, 0) / records.length)
      : null;

  const displayDiscipline = manualAvg != null ? Math.round((manualAvg + autoAnalysis.autoDiscipline) / 2) : autoAnalysis.autoDiscipline;
  const totalFomo = records.filter((r) => r.fomo_flag).length + autoAnalysis.noSlCount + autoAnalysis.fomoTagCount;
  const totalRevenge = records.filter((r) => r.revenge_flag).length + autoAnalysis.revengeCount;
  const totalOvertrading = records.filter((r) => r.overtrading_flag).length + autoAnalysis.overtradingDays;

  const checkedCount = Object.values(checklist).filter(Boolean).length;
  const byMindset = analytics?.byMindset || [];

  return (
    <WorkspaceShell title="Trading Psychology" subtitle="Automated Trade Behavior Analysis, Pre-Trade Checklist & Mindset Control">
      {/* Top Psychology KPI Strip (Auto-computed from real trades + manual reviews) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">DISCIPLINE SCORE</span>
            <p className="font-mono text-mono-lg font-bold text-light-primary tabular-nums mt-0.5">{displayDiscipline}/100</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              SL {autoAnalysis.slRate}% • TP {autoAnalysis.tpRate}% • Tagged {autoAnalysis.tagRate}%
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">psychology</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">FOMO / NO-SL FLAGS</span>
            <p className="font-mono text-mono-lg font-bold text-light-error tabular-nums mt-0.5">{totalFomo}</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {autoAnalysis.noSlCount} without SL • {autoAnalysis.fomoTagCount} FOMO tagged
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-error-container text-light-error flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">warning</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">REVENGE ENTRIES</span>
            <p className="font-mono text-mono-lg font-bold text-light-error tabular-nums mt-0.5">{totalRevenge}</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Trades opened ≤15m after a loss
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-error-container text-light-error flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">local_fire_department</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">OVERTRADING DAYS</span>
            <p className="font-mono text-mono-lg font-bold text-warning tabular-nums mt-0.5">{totalOvertrading}</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Days with 4+ executions
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">speed</span>
          </span>
        </article>
      </div>

      {/* Emotional State P&L Impact */}
      {byMindset.length > 0 && (
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface">P&amp;L by Emotional State (From Your Trades)</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">See which mindset generates profits vs losses</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-sm">
            {byMindset.map((ms) => (
              <div key={ms.key} className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between">
                <div>
                  <span className="font-label text-[12px] font-semibold text-light-on-surface">{ms.key}</span>
                  <span className="block font-mono text-[11px] text-light-on-surface-variant">{ms.trades} trades • {ms.winRate}% WR</span>
                </div>
                <span className={`font-mono text-mono-md font-bold ${ms.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                  {ms.netPnl >= 0 ? '+' : '-'}${Math.abs(ms.netPnl).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </article>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Pre-Trade Checklist & Trade-Linked Review */}
        <article className="lg:col-span-6 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Pre-Trade Checklist &amp; Review</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Verify execution rules before or after a trade</p>
            </div>
            <span
              className={`px-3 py-1 rounded-full font-label text-[11px] font-semibold ${
                checkedCount === 4
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              {checkedCount === 4 ? '4/4 Ready to Trade' : `${checkedCount}/4 Hold Entry`}
            </span>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              {[
                { key: 'htfBiasAligned', label: 'HTF Bias Aligned' },
                { key: 'liquiditySwept', label: 'Liquidity Swept' },
                { key: 'riskCalculated', label: 'Risk Calculated' },
                { key: 'noHighImpactNews', label: 'News Window Clear' },
              ].map((item) => (
                <label key={item.key} className="flex items-center gap-2 font-body text-body-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checklist[item.key as keyof typeof checklist]}
                    onChange={(e) => setChecklist({ ...checklist, [item.key]: e.target.checked })}
                    className="rounded text-light-primary"
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Link to Synced Trade (Optional — updates trade mindset)</span>
              <select
                value={selectedTradeId}
                onChange={(e) => setSelectedTradeId(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-[12px]"
              >
                <option value="">General Session / Pre-Trade Check</option>
                {trades.slice(0, 25).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.opened_at.slice(0, 10)} • {t.symbol} {t.direction} ({t.net_pnl >= 0 ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)})
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Emotional State</span>
                <select value={emotionalState} onChange={(e) => setEmotionalState(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                  <option>Calm</option>
                  <option>Focused</option>
                  <option>Confident</option>
                  <option>Anxious</option>
                  <option>Impatient</option>
                  <option>FOMO</option>
                  <option>Tilted</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Mistake Category</span>
                <select value={mistakeCategory} onChange={(e) => setMistakeCategory(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                  <option>None</option>
                  <option>Early Entry</option>
                  <option>Moved Stop Loss</option>
                  <option>No Stop Loss</option>
                  <option>Oversized Lot</option>
                  <option>Chased Price</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Discipline Score ({disciplineScore})</span>
                <input type="range" min={0} max={100} value={disciplineScore} onChange={(e) => setDisciplineScore(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Fear ↔ Greed ({fearGreedScore})</span>
                <input type="range" min={0} max={100} value={fearGreedScore} onChange={(e) => setFearGreedScore(Number(e.target.value))} />
              </label>
            </div>

            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 font-body text-body-sm">
                <input type="checkbox" checked={fomoFlag} onChange={(e) => setFomoFlag(e.target.checked)} className="rounded text-light-error" />
                <span>FOMO</span>
              </label>
              <label className="flex items-center gap-2 font-body text-body-sm">
                <input type="checkbox" checked={revengeFlag} onChange={(e) => setRevengeFlag(e.target.checked)} className="rounded text-light-error" />
                <span>Revenge Trading</span>
              </label>
              <label className="flex items-center gap-2 font-body text-body-sm">
                <input type="checkbox" checked={overtradingFlag} onChange={(e) => setOvertradingFlag(e.target.checked)} className="rounded text-warning" />
                <span>Overtrading</span>
              </label>
            </div>

            <textarea
              rows={2}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Personal improvement observations..."
              className="rounded-xl border-light-outline-variant bg-light-surface-container-low"
            />

            <button type="submit" className="py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container transition-colors text-light-on-primary font-label text-label-sm">
              {savedNotice ? 'Psychology Review Saved ✓' : 'Log Psychology Review'}
            </button>
          </form>
        </article>

        {/* Automated Trade Behavior Alerts + Recent Manual Reviews */}
        <div className="lg:col-span-6 flex flex-col gap-gutter-lg">
          <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Automated Trade Behavior Alerts ({autoAnalysis.flags.length})</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Detected automatically from your MT5 &amp; manual trade timestamps and SL/TP data</p>
            </div>
            {autoAnalysis.flags.length === 0 ? (
              <div className="p-4 rounded-xl bg-success-container/50 text-on-success-container font-body text-body-sm">
                Clean execution! No missing Stop Losses, revenge-window entries, or overtrading days detected.
              </div>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto pr-1">
                {autoAnalysis.flags.map((f) => (
                  <div key={f.id} className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-[10px] font-semibold">
                          {f.type.replace('_', ' ')}
                        </span>
                        <span className="font-mono text-[12px] font-bold text-light-on-surface">{f.symbol}</span>
                        <span className="font-mono text-[10px] text-light-on-surface-variant">{f.date}</span>
                      </div>
                      <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5">{f.detail}</p>
                    </div>
                    <span className={`font-mono text-[12px] font-bold shrink-0 ${f.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {f.netPnl >= 0 ? '+' : '-'}${Math.abs(f.netPnl).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </article>

          <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-light-on-surface">Recent Mindset Reviews ({records.length})</h2>
            {records.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                No manual psychology logs recorded yet. Link a trade on the left to record your emotional review.
              </p>
            ) : (
              <div className="flex flex-col gap-gutter-sm max-h-64 overflow-y-auto pr-1">
                {records.map((r) => (
                  <div key={r.id} className="p-gutter-md rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-label text-label-sm text-light-on-surface">
                        {r.emotional_state} • Discipline {r.discipline_score}/100
                      </span>
                      <span className="font-mono text-[11px] text-light-on-surface-variant">
                        {r.created_at.slice(0, 10)}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {r.mistake_category !== 'None' && (
                        <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container text-[10px] font-label">
                          {r.mistake_category}
                        </span>
                      )}
                      {r.fomo_flag === 1 && <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container text-[10px]">FOMO</span>}
                      {r.revenge_flag === 1 && <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container text-[10px]">Revenge</span>}
                      {r.overtrading_flag === 1 && <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container text-[10px]">Overtrading</span>}
                    </div>
                    {r.review_notes && (
                      <p className="font-body text-[12px] text-light-on-surface-variant mt-1">{r.review_notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </article>
        </div>
      </div>
    </WorkspaceShell>
  );
};
