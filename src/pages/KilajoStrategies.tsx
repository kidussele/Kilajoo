import React, { useCallback, useEffect, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface StrategyTag {
  id: string;
  name: string;
  category: string;
  description: string;
  is_system: number;
}

export const KilajoStrategies: React.FC = () => {
  const { apiFetch, analytics } = useTrading();
  const [tags, setTags] = useState<StrategyTag[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Custom');
  const [description, setDescription] = useState('');

  const loadTags = useCallback(async () => {
    try {
      const res = await apiFetch<{ tags: StrategyTag[] }>('/api/strategies');
      setTags(res.tags);
    } catch {
      // offline
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadTags();
  }, [loadTags]);

  const handleAddTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await apiFetch('/api/strategies', {
      method: 'POST',
      body: JSON.stringify({ name, category, description }),
    });
    setName('');
    setDescription('');
    await loadTags();
  };

  const setupStats = analytics?.bySetup || [];

  return (
    <WorkspaceShell title="ICT / SMC Strategy Journal" subtitle="Structured Concept Tagging & Setup Performance">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-7 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">ICT &amp; Smart Money Concepts Library ({tags.length})</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            {tags.map((t) => (
              <div key={t.id} className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-title text-label-lg text-light-on-surface">{t.name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E6F0FF] text-[#1D6FF2] font-label text-[10px]">
                    {t.category}
                  </span>
                </div>
                <p className="font-body text-[12px] text-light-on-surface-variant">{t.description || 'Custom setup tag'}</p>
              </div>
            ))}
          </div>
        </article>

        <div className="lg:col-span-5 flex flex-col gap-gutter-lg">
          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
            <h2 className="font-title text-title-md text-light-on-surface">Add Custom Strategy Setup</h2>
            <form onSubmit={handleAddTag} className="flex flex-col gap-gutter-sm">
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="Setup name (e.g. Silver Bullet)" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                <option value="Structure">Structure</option>
                <option value="PD Array">PD Array</option>
                <option value="Liquidity">Liquidity</option>
                <option value="Session">Session</option>
                <option value="Custom">Custom</option>
              </select>
              <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Entry criteria..." className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
              <button type="submit" className="py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
                Save Strategy Tag
              </button>
            </form>
          </article>

          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
            <h2 className="font-title text-title-md text-light-on-surface">Setup Performance Breakdown</h2>
            {setupStats.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">Log trades with setups to measure expectancy.</p>
            ) : (
              setupStats.map((s) => (
                <div key={s.key} className="flex items-center justify-between py-2 border-b border-light-outline-variant last:border-b-0">
                  <div>
                    <p className="font-label text-label-sm text-light-on-surface">{s.key}</p>
                    <p className="font-body text-[11px] text-light-on-surface-variant">{s.trades} trades • {s.winRate}% Win</p>
                  </div>
                  <span className={`font-mono text-mono-sm font-semibold ${s.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {s.netPnl >= 0 ? '+' : '-'}${Math.abs(s.netPnl).toFixed(2)}
                  </span>
                </div>
              ))
            )}
          </article>
        </div>
      </div>
    </WorkspaceShell>
  );
};
