import React, { useCallback, useEffect, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface PsychologyRecord {
  id: string;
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

export const KilajoPsychology: React.FC = () => {
  const { apiFetch } = useTrading();
  const [records, setRecords] = useState<PsychologyRecord[]>([]);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/psychology', {
      method: 'POST',
      body: JSON.stringify({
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
    setReviewNotes('');
    await loadRecords();
  };

  const avgDiscipline =
    records.length > 0
      ? Math.round(records.reduce((s, r) => s + r.discipline_score, 0) / records.length)
      : 0;

  return (
    <WorkspaceShell title="Trading Psychology" subtitle="Pre-Trade Checklist, Discipline Score & Tilt Detection">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Avg Discipline</span>
          <p className="font-mono text-mono-lg text-light-primary mt-1">{avgDiscipline}/100</p>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">FOMO Flags</span>
          <p className="font-mono text-mono-lg text-light-error mt-1">{records.filter((r) => r.fomo_flag).length}</p>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Revenge Flags</span>
          <p className="font-mono text-mono-lg text-light-error mt-1">{records.filter((r) => r.revenge_flag).length}</p>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Overtrading Flags</span>
          <p className="font-mono text-mono-lg text-warning mt-1">{records.filter((r) => r.overtrading_flag).length}</p>
        </article>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-6 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <h2 className="font-title text-title-lg text-light-on-surface mb-4">Pre-Trade Checklist &amp; Post-Trade Review</h2>
          <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3 rounded-xl bg-light-surface-container-low">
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

            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Emotional State</span>
                <select value={emotionalState} onChange={(e) => setEmotionalState(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                  <option>Calm</option>
                  <option>Focused</option>
                  <option>Anxious</option>
                  <option>Impatient</option>
                  <option>Tilted</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Mistake Category</span>
                <select value={mistakeCategory} onChange={(e) => setMistakeCategory(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                  <option>None</option>
                  <option>Early Entry</option>
                  <option>Moved Stop Loss</option>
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

            <button type="submit" className="py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              Log Psychology Review
            </button>
          </form>
        </article>

        <article className="lg:col-span-6 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">Recent Mindset Reviews ({records.length})</h2>
          {records.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No psychology logs recorded yet.</p>
          ) : (
            <div className="flex flex-col gap-gutter-sm max-h-96 overflow-y-auto">
              {records.map((r) => (
                <div key={r.id} className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-sm text-light-on-surface">{r.emotional_state} • {r.mistake_category}</span>
                    <span className="font-mono text-mono-sm text-light-primary">{r.discipline_score}/100</span>
                  </div>
                  <p className="font-body text-[12px] text-light-on-surface-variant">{r.review_notes || 'No review note.'}</p>
                </div>
              ))}
            </div>
          )}
        </article>
      </div>
    </WorkspaceShell>
  );
};
