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
  const { apiFetch, analytics, trades, refreshAll } = useTrading();
  const [tags, setTags] = useState<StrategyTag[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Custom');
  const [description, setDescription] = useState('');

  // TradingView Screenshot Auto-Concept Recognizer State
  const [selectedTradeId, setSelectedTradeId] = useState('');
  const [screenshotDataUrl, setScreenshotDataUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiConfidence, setAiConfidence] = useState<string | null>(null);
  const [tradeDetection, setTradeDetection] = useState<{ detected: boolean; direction: string } | null>(null);
  const [aiCoaching, setAiCoaching] = useState<{
    corrections: string[];
    additions: string[];
    nextTradeAdvice: string[];
  } | null>(null);

  // Editable Concept Review Fields (human-in-the-loop before saving)
  const [setupName, setSetupName] = useState('');
  const [selectedConcepts, setSelectedConcepts] = useState<string[]>([]);
  const [bias, setBias] = useState('Bullish');
  const [session, setSession] = useState('London');
  const [timeframe, setTimeframe] = useState('M15');
  const [entryReason, setEntryReason] = useState('');
  const [detailNotes, setDetailNotes] = useState('');
  const [savingToTrade, setSavingToTrade] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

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

  // Auto-load trade screenshot when user selects a trade
  const handleSelectTrade = (tradeId: string) => {
    setSelectedTradeId(tradeId);
    setAiError(null);
    setAiConfidence(null);
    const t = trades.find((x) => x.id === tradeId);
    if (t) {
      setScreenshotDataUrl(t.screenshot_before || t.screenshot_after || '');
      setSetupName(t.setup_name || '');
      setSession(t.session || 'London');
      setTimeframe(t.timeframe || 'M15');
      setDetailNotes(t.notes || '');
      setSelectedConcepts(Array.isArray(t.tags) ? t.tags.map((tg) => tg.name) : []);
    } else {
      setScreenshotDataUrl('');
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotDataUrl(reader.result);
        setAiError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePasteImage = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (!file) continue;
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            setScreenshotDataUrl(reader.result);
            setAiError(null);
          }
        };
        reader.readAsDataURL(file);
        break;
      }
    }
  };

  const handleAnalyzeScreenshot = async () => {
    if (!screenshotDataUrl) {
      setAiError('Select a trade with a screenshot, upload an image, or paste a TradingView screenshot (Ctrl+V).');
      return;
    }
    setAnalyzing(true);
    setAiError(null);
    setAiConfidence(null);
    setTradeDetection(null);
    setAiCoaching(null);
    const t = trades.find((x) => x.id === selectedTradeId);

    try {
      const res = await apiFetch<{
        ok: boolean;
        analysis: {
          tradeDetected?: boolean;
          detectedDirection?: string;
          setupName: string;
          concepts: string[];
          bias: string;
          session: string;
          timeframe: string;
          entryReason: string;
          notes: string;
          corrections?: string[];
          additions?: string[];
          nextTradeAdvice?: string[];
          confidence: string;
        };
      }>('/api/strategies/analyze-screenshot', {
        method: 'POST',
        body: JSON.stringify({
          imageDataUrl: screenshotDataUrl,
          tradeId: selectedTradeId || null,
          symbol: t?.symbol || '',
          direction: t?.direction || '',
          session: t?.session || '',
          timeframe: t?.timeframe || '',
        }),
      });
      if (res.analysis) {
        setTradeDetection({
          detected: Boolean(res.analysis.tradeDetected),
          direction: res.analysis.detectedDirection || 'NONE',
        });
        setSetupName(res.analysis.setupName);
        setSelectedConcepts(res.analysis.concepts);
        setBias(res.analysis.bias);
        setSession(res.analysis.session);
        setTimeframe(res.analysis.timeframe);
        setEntryReason(res.analysis.entryReason);
        setDetailNotes(res.analysis.notes);
        setAiConfidence(res.analysis.confidence);
        if (
          (res.analysis.corrections && res.analysis.corrections.length > 0) ||
          (res.analysis.additions && res.analysis.additions.length > 0) ||
          (res.analysis.nextTradeAdvice && res.analysis.nextTradeAdvice.length > 0)
        ) {
          setAiCoaching({
            corrections: res.analysis.corrections || [],
            additions: res.analysis.additions || [],
            nextTradeAdvice: res.analysis.nextTradeAdvice || [],
          });
        }
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to analyze screenshot.');
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleConcept = (conceptName: string) => {
    setSelectedConcepts((prev) =>
      prev.includes(conceptName) ? prev.filter((c) => c !== conceptName) : [...prev, conceptName]
    );
  };

  const handleSaveConceptToTrade = async () => {
    if (!selectedTradeId) {
      setAiError('Choose a trade from the dropdown to attach these detected concepts.');
      return;
    }
    setSavingToTrade(true);
    setSavedNotice(null);
    try {
      const tagIds = tags
        .filter((t) => selectedConcepts.some((c) => c.toLowerCase() === t.name.toLowerCase()))
        .map((t) => t.id);

      const composedNotes = [
        entryReason ? `Entry Reason: ${entryReason}` : '',
        `Bias: ${bias}`,
        selectedConcepts.length > 0 ? `Concepts: ${selectedConcepts.join(', ')}` : '',
        detailNotes ? `Details: ${detailNotes}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const finalSetupName = setupName.trim() || selectedConcepts.slice(0, 2).join(' + ') || 'ICT Setup';

      await apiFetch(`/api/trades/${encodeURIComponent(selectedTradeId)}`, {
        method: 'PUT',
        body: JSON.stringify({
          setupName: finalSetupName,
          session,
          timeframe,
          notes: composedNotes,
          screenshotBefore: screenshotDataUrl || undefined,
          tagIds,
        }),
      });

      // Persist the recognized concept into your own saved library (non-sample)
      await apiFetch('/api/strategies', {
        method: 'POST',
        body: JSON.stringify({
          name: finalSetupName,
          category: 'Recognized',
          description: entryReason || detailNotes.slice(0, 140) || `Bias: ${bias} • ${selectedConcepts.join(', ')}`,
        }),
      });

      await Promise.all([loadTags(), refreshAll()]);
      setSavedNotice('Recognized concept & trade notes saved ✓');
      window.setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Failed to save concept to trade.');
    } finally {
      setSavingToTrade(false);
    }
  };

  const handleDeleteTag = async (id: string) => {
    await apiFetch(`/api/strategies/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await loadTags();
  };

  const savedUserTags = tags.filter((t) => t.is_system === 0);
  const analyzedTrades = trades.filter((t) => Boolean((t.setup_name && t.setup_name.trim()) || (t.notes && t.notes.trim())));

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
    <WorkspaceShell title="ICT / SMC Strategy Journal" subtitle="AI Screenshot Concept Recognition, Tagging & Setup Performance">
      {/* AI TradingView Screenshot Concept Recognizer */}
      <article
        onPaste={handlePasteImage}
        className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-light-primary text-[22px]" aria-hidden="true">auto_awesome</span>
              <span>TradingView Screenshot Concept Recognizer</span>
            </h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Select a trade (or upload / paste <kbd className="font-mono px-1 rounded bg-light-surface-container">Ctrl+V</kbd> a TradingView chart), auto-detect ICT/SMC concepts, review &amp; edit, then save to your trade.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {tradeDetection && (
              <span
                className={`px-3 py-1 rounded-full font-label text-[11px] font-bold ${
                  tradeDetection.detected
                    ? tradeDetection.direction === 'LONG'
                      ? 'bg-success-container text-on-success-container'
                      : 'bg-light-error-container text-light-on-error-container'
                    : 'bg-warning-container text-on-warning-container'
                }`}
              >
                {tradeDetection.detected
                  ? `Trade Detected: ${tradeDetection.direction}`
                  : 'No Trade Detected in Chart'}
              </span>
            )}
            {aiConfidence && (
              <span className="px-3 py-1 rounded-full bg-[#E6F0FF] text-[#1D6FF2] font-label text-[11px] font-semibold">
                AI Confidence: {aiConfidence}
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* Left: Trade Selector + Screenshot Upload/Preview */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Target Trade</span>
              <select
                value={selectedTradeId}
                onChange={(e) => handleSelectTrade(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-[12px]"
              >
                <option value="">Select a trade to tag...</option>
                {trades.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.opened_at.slice(0, 10)} • {t.symbol} {t.direction} ({t.setup_name || 'Untagged'})
                  </option>
                ))}
              </select>
            </label>

            <div className="rounded-2xl border-2 border-dashed border-light-outline-variant bg-[#131722] overflow-hidden min-h-[190px] flex flex-col items-center justify-center relative">
              {screenshotDataUrl ? (
                <img
                  src={screenshotDataUrl}
                  alt="TradingView chart to analyze"
                  className="w-full max-h-56 object-contain"
                />
              ) : (
                <div className="p-6 text-center text-[#94A8CE] font-body text-[12px]">
                  <span className="material-symbols-outlined text-[30px] block mb-1" aria-hidden="true">add_photo_alternate</span>
                  <span>Paste TradingView screenshot (Ctrl+V) or upload below</span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3.5 py-2 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container font-label text-[12px] cursor-pointer">
                <span>Upload Chart Image</span>
                <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
              </label>
              <button
                type="button"
                disabled={analyzing}
                onClick={() => void handleAnalyzeScreenshot()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-light-primary hover:bg-light-primary-container text-white font-label text-[12px] disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">psychology</span>
                <span>{analyzing ? 'Analyzing Chart...' : 'Detect Concepts (AI)'}</span>
              </button>
            </div>

            {aiError && (
              <div className="p-3 rounded-xl bg-warning-container text-on-warning-container font-body text-[12px]">
                {aiError}
              </div>
            )}
          </div>

          {/* Right: Editable Detected Concept Review */}
          <div className="lg:col-span-7 flex flex-col gap-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Detected / Editable Setup Name</span>
                <input
                  type="text"
                  value={setupName}
                  onChange={(e) => setSetupName(e.target.value)}
                  placeholder="e.g. MSS + FVG Liquidity Sweep"
                  className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Market Bias</span>
                <select value={bias} onChange={(e) => setBias(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                  <option>Bullish</option>
                  <option>Bearish</option>
                  <option>Neutral</option>
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Session</span>
                  <select value={session} onChange={(e) => setSession(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                    <option>London</option>
                    <option>New York</option>
                    <option>Tokyo</option>
                    <option>Unknown</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Timeframe</span>
                  <input
                    type="text"
                    value={timeframe}
                    onChange={(e) => setTimeframe(e.target.value)}
                    className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono"
                  />
                </label>
              </div>
            </div>

            <div>
              <span className="block font-label text-[11px] text-light-on-surface-variant uppercase mb-1.5">
                ICT / SMC Concepts (Click to toggle / modify)
              </span>
              <div className="flex flex-wrap gap-1.5">
                {tags.map((t) => {
                  const active = selectedConcepts.some((c) => c.toLowerCase() === t.name.toLowerCase());
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleConcept(t.name)}
                      className={`px-3 py-1 rounded-full font-label text-[11px] border transition-colors ${
                        active
                          ? 'bg-light-primary text-white border-light-primary'
                          : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                      }`}
                    >
                      {active ? '✓ ' : '+ '}{t.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Entry Reason (Editable)</span>
              <input
                type="text"
                value={entryReason}
                onChange={(e) => setEntryReason(e.target.value)}
                placeholder="e.g. Swept Asian Low, bullish MSS on M5, retraced into FVG..."
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Detailed Chart Analysis &amp; Notes (Editable)</span>
              <textarea
                rows={3}
                value={detailNotes}
                onChange={(e) => setDetailNotes(e.target.value)}
                placeholder="Confluences, target liquidity, invalidation, improvements..."
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="font-label text-[12px] text-success">{savedNotice || ''}</span>
              <button
                type="button"
                disabled={savingToTrade}
                onClick={() => void handleSaveConceptToTrade()}
                className="px-5 py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container text-white font-label text-label-sm shadow-sm disabled:opacity-60"
              >
                {savingToTrade ? 'Saving...' : 'Review Confirmed — Save Concept to Trade'}
              </button>
            </div>
          </div>
        </div>

        {/* AI Chart Coaching: What to Correct, What to Add & Next Trade Advice */}
        {aiCoaching && (
          <div className="pt-gutter-md border-t border-light-outline-variant grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
            <div className="p-3.5 rounded-xl bg-light-error-container/30 border border-light-error/25 flex flex-col gap-1.5">
              <span className="font-label text-[11px] font-bold text-light-error uppercase">
                Correct This Next Time
              </span>
              {aiCoaching.corrections.length === 0 ? (
                <p className="font-body text-[12px] text-light-on-surface-variant">No issues flagged.</p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 font-body text-[12px] text-light-on-surface">
                  {aiCoaching.corrections.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#E6F0FF]/55 dark:bg-[#1A2B4C] border border-[#1D6FF2]/25 flex flex-col gap-1.5">
              <span className="font-label text-[11px] font-bold text-light-primary uppercase">
                Add to Your Chart
              </span>
              {aiCoaching.additions.length === 0 ? (
                <p className="font-body text-[12px] text-light-on-surface-variant">Markup looks complete.</p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 font-body text-[12px] text-light-on-surface">
                  {aiCoaching.additions.map((item, i) => <li key={i}>{item}</li>)}
                </ul>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-success-container/30 border border-success/25 flex flex-col gap-1.5">
              <span className="font-label text-[11px] font-bold text-success uppercase">
                Advice for Next Trade
              </span>
              {aiCoaching.nextTradeAdvice.length === 0 ? (
                <p className="font-body text-[12px] text-light-on-surface-variant">Keep following your rules.</p>
              ) : (
                <ol className="list-decimal pl-4 space-y-1 font-body text-[12px] text-light-on-surface">
                  {aiCoaching.nextTradeAdvice.map((item, i) => <li key={i}>{item}</li>)}
                </ol>
              )}
            </div>
          </div>
        )}
      </article>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-7 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">
              My Saved Concepts &amp; Recognized Setups ({savedUserTags.length})
            </h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Only concepts you recognized with AI or added manually — sample templates removed.
            </p>
          </div>

          {savedUserTags.length === 0 ? (
            <div className="p-gutter-md rounded-xl bg-light-surface-container-low text-center font-body text-body-sm text-light-on-surface-variant">
              No saved concepts yet. Detect a concept above and click Save to add it here.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              {savedUserTags.map((t) => (
                <div key={t.id} className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-label-lg text-light-on-surface truncate">{t.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F0FF] text-[#1D6FF2] font-label text-[10px]">
                        {t.category}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteTag(t.id)}
                        aria-label={`Delete ${t.name}`}
                        className="text-light-error hover:opacity-75 text-[12px] font-bold px-1"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <p className="font-body text-[12px] text-light-on-surface-variant">{t.description || 'Saved setup'}</p>
                </div>
              ))}
            </div>
          )}

          {/* Analyzed Trades with Saved Concept Notes */}
          {analyzedTrades.length > 0 && (
            <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
              <h3 className="font-title text-title-md text-light-on-surface">
                Saved Trade Analyses ({analyzedTrades.length})
              </h3>
              <div className="flex flex-col gap-2">
                {analyzedTrades.map((tr) => (
                  <div key={tr.id} className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[12px] font-bold text-light-on-surface">
                          {tr.symbol} {tr.direction}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#E6F0FF] text-[#1D6FF2] font-label text-[10px] font-semibold">
                          {tr.setup_name || 'Setup'}
                        </span>
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          {tr.opened_at.slice(0, 10)} • {tr.session} • {tr.timeframe}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSelectTrade(tr.id)}
                        className="px-2.5 py-0.5 rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-[11px] text-light-primary hover:bg-light-surface-container"
                      >
                        Edit
                      </button>
                    </div>
                    {tr.notes && (
                      <p className="font-body text-[12px] text-light-on-surface-variant whitespace-pre-line">
                        {tr.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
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
