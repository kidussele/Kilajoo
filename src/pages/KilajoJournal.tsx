import React, { useEffect, useMemo, useState } from 'react';
import { LogTradeModal } from '../components/LogTradeModal';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { ApiTrade, useTrading } from '../context/TradingContext';

function formatOptionalPrice(val: number | null | undefined): string {
  return val != null && val > 0 ? String(val) : '';
}

function formatTradeRR(t: ApiTrade): string {
  if (t.stop_loss != null && t.stop_loss > 0) {
    const risk = t.direction === 'SHORT' ? t.stop_loss - t.entry_price : t.entry_price - t.stop_loss;
    if (risk > 0) {
      const target =
        t.exit_price != null && t.exit_price > 0
          ? t.exit_price
          : t.take_profit != null && t.take_profit > 0
          ? t.take_profit
          : null;

      if (target != null) {
        const reward = t.direction === 'SHORT' ? t.entry_price - target : target - t.entry_price;
        const rVal = reward / risk;
        return `${rVal >= 0 ? '+' : ''}${rVal.toFixed(2)}R`;
      }
    }
  }

  // Fallback to manually saved r_multiple when SL is missing or trailed past entry
  if (t.r_multiple != null && t.r_multiple !== 0 && t.stop_loss != null && t.stop_loss > 0) {
    const isTrailed = t.direction === 'SHORT' ? t.stop_loss <= t.entry_price : t.stop_loss >= t.entry_price;
    if (!isTrailed) {
      return `${t.r_multiple >= 0 ? '+' : ''}${t.r_multiple.toFixed(2)}R`;
    }
  }

  return '';
}

export const KilajoJournal: React.FC = () => {
  const { trades, accounts, analytics, apiFetch, refreshAll, userId, selectedAccountId } = useTrading();
  const [searchQuery, setSearchQuery] = useState('');
  const [pairFilter, setPairFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [selected, setSelected] = useState<ApiTrade | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<ApiTrade | null>(null);
  const [viewingTrade, setViewingTrade] = useState<ApiTrade | null>(null);
  const [chartLightbox, setChartLightbox] = useState<{
    trade: ApiTrade;
    tab: 'tv_before' | 'tv_after' | 'mt5_before' | 'mt5_after' | 'compare';
    zoom: number;
  } | null>(null);

  useEffect(() => {
    if (!selected && trades.length > 0) {
      setSelected(trades[0]);
    } else if (selected && !trades.some((t) => t.id === selected.id)) {
      setSelected(trades[0] ?? null);
    }
  }, [trades, selected]);

  const uniquePairs = useMemo(() => Array.from(new Set(trades.map((t) => t.symbol))), [trades]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return trades.filter((t) => {
      const matchPair = pairFilter === 'ALL' || t.symbol === pairFilter;
      const matchSession = sessionFilter === 'ALL' || t.session === sessionFilter;
      const matchSource = sourceFilter === 'ALL' || t.source === sourceFilter;
      const matchSearch =
        !q ||
        t.symbol.toLowerCase().includes(q) ||
        (t.setup_name || '').toLowerCase().includes(q) ||
        (t.mindset || '').toLowerCase().includes(q) ||
        (t.notes || '').toLowerCase().includes(q) ||
        (t.opened_at || '').toLowerCase().includes(q) ||
        t.direction.toLowerCase().includes(q);
      return matchPair && matchSession && matchSource && matchSearch;
    });
  }, [trades, pairFilter, sessionFilter, sourceFilter, searchQuery]);

  const handleQuickExportCsv = async () => {
    const res = await fetch(`/api/reports/export?accountId=${encodeURIComponent(selectedAccountId)}`, {
      headers: { 'X-User-Id': userId },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kilajo-journal-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteTrade = async (id: string, symbol?: string) => {
    if (!window.confirm(`Delete trade${symbol ? ` (${symbol})` : ''} permanently?`)) {
      return;
    }
    await apiFetch(`/api/trades/${id}`, { method: 'DELETE' });
    if (viewingTrade?.id === id) setViewingTrade(null);
    await refreshAll();
  };

  const summary = analytics?.summary;

  return (
    <WorkspaceShell title="Trading Journal" subtitle="Automated MT5 & Manual Execution Ledger">
      {/* KPI Strip (100% computed from recorded trades) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">NET P&amp;L</span>
            <span className={`font-mono text-mono-lg tabular-nums ${(summary?.netPnl || 0) >= 0 ? 'text-success' : 'text-light-error'}`}>
              {(summary?.netPnl || 0) >= 0 ? '+' : '-'}$
              {Math.abs(summary?.netPnl || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Return {(summary?.returnPct || 0) >= 0 ? '+' : ''}{summary?.returnPct || 0}%
            </span>
          </div>
          <span className="w-10 h-10 rounded-xl bg-success-container text-success flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">trending_up</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">WIN RATE</span>
            <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">{summary?.winRate || 0}%</span>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {summary?.winningTrades || 0}W / {summary?.losingTrades || 0}L
            </span>
          </div>
          <span className="w-10 h-10 rounded-xl bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">emoji_events</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">AVG R-MULTIPLE</span>
            <span className={`font-mono text-mono-lg tabular-nums ${(summary?.avgR || 0) >= 0 ? 'text-success' : 'text-light-error'}`}>
              {(summary?.avgR || 0) >= 0 ? '+' : ''}{summary?.avgR || 0}R
            </span>
            <span className="font-body text-[11px] text-light-on-surface-variant">PF {summary?.profitFactor || 0}</span>
          </div>
          <span className="w-10 h-10 rounded-xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">bar_chart</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant uppercase">LOGGED TRADES</span>
            <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">{trades.length}</span>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {trades.filter((t) => t.source === 'mt5').length} MT5 synced
            </span>
          </div>
          <span className="w-10 h-10 rounded-xl bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">description</span>
          </span>
        </article>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[17px] text-light-on-surface-variant" aria-hidden="true">search</span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search pair, setup, notes..."
              aria-label="Search trades"
              className="rounded-full pl-9 pr-4 py-2 w-52 sm:w-64 border-light-outline-variant bg-light-surface-container-lowest font-body text-[12px] text-light-on-surface shadow-sm"
            />
          </div>
          <select
            value={pairFilter}
            onChange={(e) => setPairFilter(e.target.value)}
            aria-label="Filter by currency pair"
            className="rounded-full px-gutter-md py-2 border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface shadow-sm"
          >
            <option value="ALL">All Pairs ({uniquePairs.length})</option>
            {uniquePairs.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            aria-label="Filter by trading session"
            className="rounded-full px-gutter-md py-2 border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface shadow-sm"
          >
            <option value="ALL">All Sessions</option>
            <option value="London">London</option>
            <option value="New York">New York</option>
            <option value="Tokyo">Tokyo</option>
          </select>
          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            aria-label="Filter by source"
            className="rounded-full px-gutter-md py-2 border-light-outline-variant bg-light-surface-container-lowest font-label text-label-sm text-light-on-surface shadow-sm"
          >
            <option value="ALL">All Sources</option>
            <option value="mt5">MT5 Auto-Sync</option>
            <option value="manual">Manual</option>
            <option value="demo">Demo</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleQuickExportCsv()}
            className="inline-flex items-center justify-center gap-1 px-4 py-2 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container-low font-label text-label-sm text-light-on-surface shadow-sm"
          >
            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">download</span>
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingTrade(null);
              setLogModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg shadow-sm"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">add</span>
            <span>Log Manual Trade</span>
          </button>
        </div>
      </div>

      {/* Trade Ledger + Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
        <div className="xl:col-span-8 w-full overflow-x-auto">
          <div className="w-full rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden">
            <div className="px-gutter-lg py-3.5 bg-gradient-to-r from-[#1E56DF] to-[#0E7DF2] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">list_alt</span>
                <h2 className="font-title text-title-md text-white">Trade History ({filtered.length})</h2>
              </div>
              <span className="font-mono text-[12px] text-white/80">MT5 + Manual Ledger</span>
            </div>
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Date</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Side</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Setup &amp; Source</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">SL</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">TP</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">R:R</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
                  <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-gutter-lg py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                      No trades recorded yet. Connect your MT5 Sync EA or click Log Manual Trade.
                    </td>
                  </tr>
                ) : (
                  filtered.map((t) => {
                    const isSelected = selected?.id === t.id;
                    const win = t.net_pnl >= 0;
                    const rrText = formatTradeRR(t);
                    return (
                      <tr
                        key={t.id}
                        onClick={() => setSelected(t)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-light-surface-container-low' : 'hover:bg-light-surface-container-low'
                        }`}
                      >
                        <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                          {t.opened_at.slice(0, 10)}
                        </td>
                        <td className="px-gutter-md py-3 font-mono text-mono-md font-semibold text-light-on-surface tabular-nums">
                          {t.symbol}
                        </td>
                        <td className="px-gutter-md py-3">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-[11px] ${
                              t.direction === 'LONG'
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {t.direction}
                          </span>
                        </td>
                        <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant">
                          {t.setup_name || 'Untagged'} • <span className="uppercase text-[10px] font-mono">{t.source}</span>
                        </td>
                        <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums text-right">
                          {formatOptionalPrice(t.stop_loss)}
                        </td>
                        <td className="px-gutter-md py-3 font-mono text-mono-sm text-light-on-surface-variant tabular-nums text-right">
                          {formatOptionalPrice(t.take_profit)}
                        </td>
                        <td className={`px-gutter-md py-3 font-mono text-mono-md font-semibold tabular-nums text-right ${rrText.startsWith('-') ? 'text-light-error' : 'text-success'}`}>
                          {rrText}
                        </td>
                        <td className={`px-gutter-md py-3 font-mono text-mono-md font-semibold tabular-nums text-right ${win ? 'text-success' : 'text-light-error'}`}>
                          {win ? '+' : '-'}${Math.abs(t.net_pnl).toFixed(2)}
                        </td>
                        <td className="px-gutter-md py-3 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelected(t);
                                setViewingTrade(t);
                              }}
                              aria-label={`View trade ${t.symbol}`}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">visibility</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTrade(t);
                                setLogModalOpen(true);
                              }}
                              aria-label={`Edit trade ${t.symbol}`}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container hover:text-light-primary"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTrade(t.id, t.symbol)}
                              aria-label={`Delete trade ${t.symbol}`}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-light-on-surface-variant hover:bg-light-error-container hover:text-light-error"
                            >
                              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Trade Detail Card */}
        <article className="xl:col-span-4 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden flex flex-col">
          {selected ? (
            <>
              <header className="px-gutter-lg py-4 bg-gradient-to-r from-[#112A5C] to-[#1A4B9C] text-white flex items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-title text-title-lg text-white">
                    {selected.symbol} {selected.direction}
                  </h2>
                  <p className="font-mono text-mono-sm text-white/75 tabular-nums">
                    {selected.volume} lots • {selected.session} • {selected.timeframe}
                  </p>
                </div>
                {formatTradeRR(selected) && (
                  <span
                    className={`inline-flex items-center px-3 py-1 rounded-full font-label text-label-sm ${
                      selected.net_pnl >= 0 ? 'bg-success text-white' : 'bg-light-error text-white'
                    }`}
                  >
                    {formatTradeRR(selected)}
                  </span>
                )}
              </header>

              <div className="p-gutter-lg flex flex-col gap-gutter-md">
                <div className="grid grid-cols-2 gap-gutter-sm">
                  <div className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">ENTRY PRICE</span>
                    <p className="font-mono text-mono-md text-light-on-surface tabular-nums">{selected.entry_price}</p>
                  </div>
                  <div className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">EXIT PRICE</span>
                    <p className="font-mono text-mono-md text-light-on-surface tabular-nums">{selected.exit_price ?? 'Open'}</p>
                  </div>
                  <div className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">STOP LOSS (SL)</span>
                    <p className="font-mono text-mono-md text-light-on-surface tabular-nums min-h-[20px]">
                      {formatOptionalPrice(selected.stop_loss)}
                    </p>
                  </div>
                  <div className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">TAKE PROFIT (TP)</span>
                    <p className="font-mono text-mono-md text-light-on-surface tabular-nums min-h-[20px]">
                      {formatOptionalPrice(selected.take_profit)}
                    </p>
                  </div>
                  <div className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">PIPS</span>
                    <p className="font-mono text-mono-md text-light-on-surface tabular-nums">{selected.pips} pips</p>
                  </div>
                  <div className="p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">COMM / SWAP</span>
                    <p className="font-mono text-mono-md text-light-on-surface tabular-nums">
                      ${selected.commission.toFixed(2)} / ${selected.swap.toFixed(2)}
                    </p>
                  </div>
                </div>

                <div className="p-gutter-md rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-label-sm text-light-primary uppercase">EXECUTION NOTES</span>
                  <p className="font-body text-body-sm text-light-on-surface mt-1">
                    {selected.notes || 'No execution notes recorded.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setViewingTrade(selected)}
                  className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-lg py-2.5 rounded-xl bg-light-primary text-light-on-primary font-label text-label-lg"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">visibility</span>
                  <span>Inspect Full Trade &amp; Screenshots</span>
                </button>
              </div>
            </>
          ) : (
            <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
              Select a trade or log a new trade to inspect details.
            </div>
          )}
        </article>
      </div>

      <LogTradeModal
        open={logModalOpen}
        onClose={() => {
          setLogModalOpen(false);
          setEditingTrade(null);
        }}
        onSaved={refreshAll}
        initialTrade={editingTrade}
      />

      {viewingTrade && (() => {
        const isWin = viewingTrade.net_pnl >= 0;
        const rrText = formatTradeRR(viewingTrade) || '—';
        const rrNumeric = parseFloat(rrText.replace(/[^0-9.-]/g, '')) || 0;
        const rrBarPct = Math.max(8, Math.min(92, 50 + rrNumeric * 12));
        const accLabel = accounts.find((a) => a.id === viewingTrade.account_id)?.label || 'Trading Account';

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-gradient-to-br from-[#031427]/85 via-[#0B2354]/80 to-[#241B4D]/80 backdrop-blur-md"
            onClick={() => setViewingTrade(null)}
            role="dialog"
            aria-modal="true"
          >
            <div
              className="w-full max-w-3xl rounded-3xl bg-[#F2F6FD] dark:bg-[#0E172A] border border-white/25 dark:border-[#27375A] shadow-[0_28px_72px_rgba(3,20,39,0.55)] overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Top Gradient Header */}
              <header className="px-gutter-lg py-4 bg-gradient-to-r from-[#0B235A] via-[#1B3F8B] to-[#5239B5] text-white flex flex-wrap items-center justify-between gap-gutter-md">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center -space-x-2" aria-hidden="true">
                      <span className="w-6 h-6 rounded-full bg-[#1D6FF2] border-2 border-white flex items-center justify-center text-[10px] font-bold">
                        {viewingTrade.symbol.slice(0, 2)}
                      </span>
                      <span className="w-6 h-6 rounded-full bg-[#E11D48] border-2 border-white flex items-center justify-center text-[10px] font-bold">
                        {viewingTrade.symbol.slice(3, 5) || 'FX'}
                      </span>
                    </span>
                    <h2 className="font-display text-headline-md text-white font-bold tracking-tight">
                      {viewingTrade.symbol}
                    </h2>
                    <span
                      className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold inline-flex items-center gap-1 ${
                        viewingTrade.direction === 'LONG'
                          ? 'bg-[#0EA96B] text-white'
                          : 'bg-[#E11D48] text-white'
                      }`}
                    >
                      <span>{viewingTrade.direction}</span>
                      <span>{viewingTrade.direction === 'LONG' ? '↗' : '↘'}</span>
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 font-mono text-[11px] text-white uppercase">
                      {viewingTrade.status}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-white/80 mt-1.5">
                    {accLabel} • {viewingTrade.session} • {viewingTrade.timeframe} • {viewingTrade.source.toUpperCase()}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingTrade;
                      setViewingTrade(null);
                      setEditingTrade(target);
                      setLogModalOpen(true);
                    }}
                    className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white font-label text-[12px] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">edit</span>
                    <span>Edit Trade</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingTrade(null)}
                    aria-label="Close modal"
                    className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
                  </button>
                </div>
              </header>

              {/* Card Body */}
              <div className="p-gutter-lg flex flex-col gap-gutter-md max-h-[78vh] overflow-y-auto">
                {/* 2-Column Hero Row: Net P&L + Risk:Reward */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  {/* Left: Net P&L Gradient Card */}
                  <div
                    className={`p-5 rounded-2xl text-white shadow-md flex flex-col justify-between gap-3 relative overflow-hidden ${
                      isWin
                        ? 'bg-gradient-to-br from-[#10B981] via-[#0EA96B] to-[#047857]'
                        : 'bg-gradient-to-br from-[#F97066] via-[#EF4444] to-[#DC2626]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 relative z-10">
                      <div>
                        <span className="font-label text-[11px] uppercase tracking-wider text-white/85">NET P&amp;L</span>
                        <p className="font-mono text-3xl font-extrabold tabular-nums mt-1 flex items-center gap-1.5">
                          <span>{isWin ? '+' : '-'}${Math.abs(viewingTrade.net_pnl).toFixed(2)}</span>
                          <span className="text-xl">{isWin ? '↑' : '↓'}</span>
                        </p>
                      </div>
                      {/* Subtle Wave Sparkline SVG */}
                      <svg viewBox="0 0 110 46" className="w-24 h-11 opacity-80 shrink-0" aria-hidden="true">
                        <path
                          d={isWin ? 'M4 38 C 22 36, 30 22, 48 24 C 66 26, 74 10, 104 6' : 'M4 10 C 22 14, 30 28, 48 24 C 66 20, 74 36, 104 38'}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-white/90 pt-2 border-t border-white/20 relative z-10">
                      <span>Gross: {viewingTrade.gross_pnl >= 0 ? '+' : '-'}${Math.abs(viewingTrade.gross_pnl).toFixed(2)}</span>
                      <span>• Comm: ${viewingTrade.commission.toFixed(2)}</span>
                      <span>• Swap: ${viewingTrade.swap.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Right: Risk : Reward Card with Gauge & Donut */}
                  <div className="p-5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-3">
                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                      <span className="font-label text-[11px] uppercase tracking-wider text-light-on-surface-variant">RISK : REWARD</span>
                      {/* Gradient Scale Bar */}
                      <div className="relative h-2.5 rounded-full bg-light-surface-container overflow-visible">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${rrBarPct}%`,
                            background: 'linear-gradient(90deg, #6366F1 0%, #10B981 55%, #F97316 100%)',
                          }}
                        />
                        <span
                          className="absolute top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-[#E11D48] border border-white shadow"
                          style={{ left: `${rrBarPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-2xl font-extrabold text-light-on-surface tabular-nums">
                          {rrText}
                        </span>
                        {viewingTrade.pips !== 0 && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-semibold ${
                              viewingTrade.pips >= 0
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {viewingTrade.pips >= 0 ? '+' : ''}{viewingTrade.pips} pips
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Multi-Segment R:R Ring */}
                    <svg viewBox="0 0 68 68" className="w-16 h-16 shrink-0" aria-hidden="true">
                      <circle cx="34" cy="34" r="24" fill="none" stroke="#DCE7F7" strokeWidth="8" />
                      <circle cx="34" cy="34" r="24" fill="none" stroke="#1D6FF2" strokeWidth="8" strokeDasharray="48 150" strokeDashoffset="0" />
                      <circle cx="34" cy="34" r="24" fill="none" stroke="#0EA96B" strokeWidth="8" strokeDasharray="36 150" strokeDashoffset="-52" />
                      <circle cx="34" cy="34" r="24" fill="none" stroke="#F97316" strokeWidth="8" strokeDasharray="32 150" strokeDashoffset="-92" />
                      <text x="34" y="38" textAnchor="middle" fill="#1E293B" className="dark:fill-[#E6EEFC]" fontSize="11" fontWeight="700" fontFamily="Red Hat Mono, monospace">
                        R:R
                      </text>
                    </svg>
                  </div>
                </div>

                {/* 8-Tile Execution & Risk Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Entry Price</span>
                      <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.entry_price}</p>
                    </div>
                    <svg viewBox="0 0 28 28" className="w-7 h-7 shrink-0 opacity-85" aria-hidden="true">
                      <line x1="6" y1="6" x2="6" y2="22" stroke="#0EA96B" strokeWidth="1.5" />
                      <rect x="4" y="10" width="4" height="8" rx="1" fill="#0EA96B" />
                      <line x1="14" y1="8" x2="14" y2="24" stroke="#E11D48" strokeWidth="1.5" />
                      <rect x="12" y="12" width="4" height="7" rx="1" fill="#E11D48" />
                      <line x1="22" y1="4" x2="22" y2="20" stroke="#0EA96B" strokeWidth="1.5" />
                      <rect x="20" y="7" width="4" height="9" rx="1" fill="#0EA96B" />
                    </svg>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Exit Price</span>
                      <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.exit_price ?? 'Open'}</p>
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-light-surface-container-low text-light-primary flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">flag</span>
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Stop Loss</span>
                      <p className="font-mono text-title-md font-bold text-light-error mt-0.5 tabular-nums">
                        {formatOptionalPrice(viewingTrade.stop_loss) || '—'}
                      </p>
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-light-error-container text-light-error flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">shield</span>
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Take Profit</span>
                      <p className="font-mono text-title-md font-bold text-success mt-0.5 tabular-nums">
                        {formatOptionalPrice(viewingTrade.take_profit) || '—'}
                      </p>
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-success-container text-success flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">track_changes</span>
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Volume</span>
                      <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.volume} lots</p>
                    </div>
                    <svg viewBox="0 0 28 24" className="w-7 h-6 shrink-0" aria-hidden="true">
                      <rect x="2" y="14" width="4" height="8" rx="1" fill="#6366F1" />
                      <rect x="8" y="9" width="4" height="13" rx="1" fill="#1D6FF2" />
                      <rect x="14" y="11" width="4" height="11" rx="1" fill="#E11D48" />
                      <rect x="20" y="4" width="4" height="18" rx="1" fill="#0EA96B" />
                    </svg>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
                    <div>
                      <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Hold Time</span>
                      <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.holding_minutes || 0} min</p>
                    </div>
                    <span className="w-7 h-7 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">schedule</span>
                    </span>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-1.5">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Opened</span>
                    <p className="font-mono text-[12px] font-bold text-light-on-surface tabular-nums">
                      {viewingTrade.opened_at.slice(0, 16).replace('T', ' ')}
                    </p>
                    <div className="h-1 rounded-full bg-light-surface-container overflow-hidden">
                      <div className="h-full w-1/2 bg-[#1D6FF2] rounded-full" />
                    </div>
                  </div>

                  <div className="p-3.5 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-1.5">
                    <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Closed</span>
                    <p className="font-mono text-[12px] font-bold text-light-on-surface tabular-nums">
                      {viewingTrade.closed_at ? viewingTrade.closed_at.slice(0, 16).replace('T', ' ') : 'Still Open'}
                    </p>
                    <div className="h-1 rounded-full bg-light-surface-container overflow-hidden">
                      <div className={`h-full rounded-full ${viewingTrade.closed_at ? 'w-full bg-success' : 'w-1/3 bg-warning'}`} />
                    </div>
                  </div>
                </div>

                {/* Inline Chart Screenshots Preview (Both TradingView & MT5) */}
                {(viewingTrade.screenshot_before ||
                  viewingTrade.screenshot_after ||
                  viewingTrade.mt5_screenshot_before ||
                  viewingTrade.mt5_screenshot_after) && (
                  <div className="flex flex-col gap-gutter-sm">
                    {(viewingTrade.screenshot_before || viewingTrade.screenshot_after) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                        {viewingTrade.screenshot_before && (
                          <button
                            type="button"
                            onClick={() => setChartLightbox({ trade: viewingTrade, tab: 'tv_before', zoom: 1 })}
                            className="rounded-2xl bg-[#131722] border border-[#2A2E39] overflow-hidden hover:border-[#2962FF] transition-colors flex flex-col text-left shadow-sm group"
                          >
                            <div className="px-3 py-1.5 w-full flex items-center justify-between border-b border-[#2A2E39] bg-[#1E222D] text-[#D1D4DC]">
                              <span className="font-label text-[11px] font-semibold">
                                {viewingTrade.mt5_screenshot_before && viewingTrade.mt5_screenshot_before !== viewingTrade.screenshot_before
                                  ? 'TradingView • Before Entry'
                                  : 'Before Entry Chart'}
                              </span>
                              <span className="font-mono text-[10px] text-[#2962FF] group-hover:underline">Expand View ⤢</span>
                            </div>
                            <img
                              src={viewingTrade.screenshot_before}
                              alt="Before trade chart"
                              className="w-full h-48 object-contain bg-[#131722]"
                            />
                          </button>
                        )}
                        {viewingTrade.screenshot_after && (
                          <button
                            type="button"
                            onClick={() => setChartLightbox({ trade: viewingTrade, tab: 'tv_after', zoom: 1 })}
                            className="rounded-2xl bg-[#131722] border border-[#2A2E39] overflow-hidden hover:border-[#2962FF] transition-colors flex flex-col text-left shadow-sm group"
                          >
                            <div className="px-3 py-1.5 w-full flex items-center justify-between border-b border-[#2A2E39] bg-[#1E222D] text-[#D1D4DC]">
                              <span className="font-label text-[11px] font-semibold">
                                {viewingTrade.mt5_screenshot_after && viewingTrade.mt5_screenshot_after !== viewingTrade.screenshot_after
                                  ? 'TradingView • After Close'
                                  : 'After Close Chart'}
                              </span>
                              <span className="font-mono text-[10px] text-[#2962FF] group-hover:underline">Expand View ⤢</span>
                            </div>
                            <img
                              src={viewingTrade.screenshot_after}
                              alt="After trade chart"
                              className="w-full h-48 object-contain bg-[#131722]"
                            />
                          </button>
                        )}
                      </div>
                    )}

                    {((viewingTrade.mt5_screenshot_before &&
                      viewingTrade.mt5_screenshot_before !== viewingTrade.screenshot_before) ||
                      (viewingTrade.mt5_screenshot_after &&
                        viewingTrade.mt5_screenshot_after !== viewingTrade.screenshot_after)) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                        {viewingTrade.mt5_screenshot_before &&
                          viewingTrade.mt5_screenshot_before !== viewingTrade.screenshot_before && (
                            <button
                              type="button"
                              onClick={() => setChartLightbox({ trade: viewingTrade, tab: 'mt5_before', zoom: 1 })}
                              className="rounded-2xl bg-[#131722] border border-[#2A2E39] overflow-hidden hover:border-[#2962FF] transition-colors flex flex-col text-left shadow-sm group"
                            >
                              <div className="px-3 py-1.5 w-full flex items-center justify-between border-b border-[#2A2E39] bg-[#1E222D] text-[#D1D4DC]">
                                <span className="font-label text-[11px] font-semibold">MT5 • Before Entry</span>
                                <span className="font-mono text-[10px] text-[#2962FF] group-hover:underline">Expand View ⤢</span>
                              </div>
                              <img
                                src={viewingTrade.mt5_screenshot_before}
                                alt="MT5 Before trade chart"
                                className="w-full h-48 object-contain bg-[#131722]"
                              />
                            </button>
                          )}
                        {viewingTrade.mt5_screenshot_after &&
                          viewingTrade.mt5_screenshot_after !== viewingTrade.screenshot_after && (
                            <button
                              type="button"
                              onClick={() => setChartLightbox({ trade: viewingTrade, tab: 'mt5_after', zoom: 1 })}
                              className="rounded-2xl bg-[#131722] border border-[#2A2E39] overflow-hidden hover:border-[#2962FF] transition-colors flex flex-col text-left shadow-sm group"
                            >
                              <div className="px-3 py-1.5 w-full flex items-center justify-between border-b border-[#2A2E39] bg-[#1E222D] text-[#D1D4DC]">
                                <span className="font-label text-[11px] font-semibold">MT5 • After Close</span>
                                <span className="font-mono text-[10px] text-[#2962FF] group-hover:underline">Expand View ⤢</span>
                              </div>
                              <img
                                src={viewingTrade.mt5_screenshot_after}
                                alt="MT5 After trade chart"
                                className="w-full h-48 object-contain bg-[#131722]"
                              />
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                )}

                {/* Setup, Mindset & Execution Notes */}
                <div className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-label text-[11px] font-bold text-light-primary uppercase tracking-wider">
                      Setup, Mindset &amp; Execution Notes
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-[11px] text-light-on-surface">
                        Setup: {viewingTrade.setup_name || 'Untagged'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-[11px] text-light-on-surface">
                        Mindset: {viewingTrade.mindset || 'Calm'}
                      </span>
                    </div>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {viewingTrade.notes || 'No execution notes recorded for this trade.'}
                  </p>
                  <div>
                    <button
                      type="button"
                      onClick={() => {
                        const target = viewingTrade;
                        setViewingTrade(null);
                        setEditingTrade(target);
                        setLogModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container font-label text-[12px] text-light-on-surface transition-colors"
                    >
                      <span className="material-symbols-outlined text-[15px]" aria-hidden="true">add</span>
                      <span>Add Execution Notes, Strategy Tags or Screenshot</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* TradingView-Style Fullscreen Chart Viewer */}
      {chartLightbox && (
        <div
          className="fixed inset-0 z-[60] bg-[#0B0E14]/95 backdrop-blur-md flex flex-col"
          onClick={() => setChartLightbox(null)}
          role="dialog"
          aria-modal="true"
        >
          <header
            className="px-gutter-lg py-3 bg-[#1E222D] border-b border-[#2A2E39] text-[#D1D4DC] flex flex-wrap items-center justify-between gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-display font-bold text-white text-title-md">
                {chartLightbox.trade.symbol} • {chartLightbox.trade.direction}
              </span>
              <span className="font-mono text-[12px] text-[#787B86]">
                Entry {chartLightbox.trade.entry_price} • Exit {chartLightbox.trade.exit_price ?? 'Open'} • SL {formatOptionalPrice(chartLightbox.trade.stop_loss) || '—'} • TP {formatOptionalPrice(chartLightbox.trade.take_profit) || '—'}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-mono text-[12px] font-bold ${
                  chartLightbox.trade.net_pnl >= 0 ? 'bg-[#089981]/20 text-[#089981]' : 'bg-[#F23645]/20 text-[#F23645]'
                }`}
              >
                {chartLightbox.trade.net_pnl >= 0 ? '+' : '-'}${Math.abs(chartLightbox.trade.net_pnl).toFixed(2)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 bg-[#131722] p-1 rounded-lg border border-[#2A2E39]">
                {chartLightbox.trade.screenshot_before && (
                  <button
                    type="button"
                    onClick={() => setChartLightbox({ ...chartLightbox, tab: 'tv_before' })}
                    className={`px-3 py-1 rounded text-[11px] font-label ${
                      chartLightbox.tab === 'tv_before' ? 'bg-[#2962FF] text-white' : 'text-[#787B86] hover:text-white'
                    }`}
                  >
                    Before Entry
                  </button>
                )}
                {chartLightbox.trade.screenshot_after && (
                  <button
                    type="button"
                    onClick={() => setChartLightbox({ ...chartLightbox, tab: 'tv_after' })}
                    className={`px-3 py-1 rounded text-[11px] font-label ${
                      chartLightbox.tab === 'tv_after' ? 'bg-[#2962FF] text-white' : 'text-[#787B86] hover:text-white'
                    }`}
                  >
                    After Close
                  </button>
                )}
                {chartLightbox.trade.mt5_screenshot_before &&
                  chartLightbox.trade.mt5_screenshot_before !== chartLightbox.trade.screenshot_before && (
                    <button
                      type="button"
                      onClick={() => setChartLightbox({ ...chartLightbox, tab: 'mt5_before' })}
                      className={`px-3 py-1 rounded text-[11px] font-label ${
                        chartLightbox.tab === 'mt5_before' ? 'bg-[#2962FF] text-white' : 'text-[#787B86] hover:text-white'
                      }`}
                    >
                      MT5 Before
                    </button>
                  )}
                {chartLightbox.trade.mt5_screenshot_after &&
                  chartLightbox.trade.mt5_screenshot_after !== chartLightbox.trade.screenshot_after && (
                    <button
                      type="button"
                      onClick={() => setChartLightbox({ ...chartLightbox, tab: 'mt5_after' })}
                      className={`px-3 py-1 rounded text-[11px] font-label ${
                        chartLightbox.tab === 'mt5_after' ? 'bg-[#2962FF] text-white' : 'text-[#787B86] hover:text-white'
                      }`}
                    >
                      MT5 After
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => setChartLightbox({ ...chartLightbox, tab: 'compare', zoom: 1 })}
                  className={`px-3 py-1 rounded text-[11px] font-label ${
                    chartLightbox.tab === 'compare' ? 'bg-[#2962FF] text-white' : 'text-[#787B86] hover:text-white'
                  }`}
                >
                  Compare All
                </button>
              </div>

              {chartLightbox.tab !== 'compare' && (
                <div className="flex items-center gap-1 bg-[#131722] p-1 rounded-lg border border-[#2A2E39] font-mono text-[11px]">
                  {[1, 1.5, 2].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setChartLightbox({ ...chartLightbox, zoom: z })}
                      className={`px-2 py-1 rounded ${
                        chartLightbox.zoom === z ? 'bg-[#2A2E39] text-white' : 'text-[#787B86] hover:text-white'
                      }`}
                    >
                      {Math.round(z * 100)}%
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => setChartLightbox(null)}
                className="w-8 h-8 rounded-lg bg-[#2A2E39] hover:bg-[#363A45] text-white flex items-center justify-center"
                aria-label="Close chart viewer"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
              </button>
            </div>
          </header>

          <div
            className="flex-1 overflow-auto p-gutter-lg flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {chartLightbox.tab === 'compare' ? (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md w-full max-w-7xl">
                {[
                  { label: 'Before Entry', src: chartLightbox.trade.screenshot_before },
                  { label: 'After Close', src: chartLightbox.trade.screenshot_after },
                  {
                    label: 'MT5 Before Entry',
                    src:
                      chartLightbox.trade.mt5_screenshot_before !== chartLightbox.trade.screenshot_before
                        ? chartLightbox.trade.mt5_screenshot_before
                        : '',
                  },
                  {
                    label: 'MT5 After Close',
                    src:
                      chartLightbox.trade.mt5_screenshot_after !== chartLightbox.trade.screenshot_after
                        ? chartLightbox.trade.mt5_screenshot_after
                        : '',
                  },
                ]
                  .filter((item) => Boolean(item.src))
                  .map((item) => (
                    <div key={item.label} className="rounded-xl border border-[#2A2E39] bg-[#131722] overflow-hidden">
                      <div className="px-3 py-1.5 bg-[#1E222D] text-[#D1D4DC] font-label text-[11px] border-b border-[#2A2E39]">
                        {item.label}
                      </div>
                      <img src={item.src} alt={item.label} className="w-full max-h-[68vh] object-contain" />
                    </div>
                  ))}
              </div>
            ) : (
              <img
                src={
                  chartLightbox.tab === 'tv_after'
                    ? chartLightbox.trade.screenshot_after
                    : chartLightbox.tab === 'mt5_before'
                    ? chartLightbox.trade.mt5_screenshot_before
                    : chartLightbox.tab === 'mt5_after'
                    ? chartLightbox.trade.mt5_screenshot_after
                    : chartLightbox.trade.screenshot_before
                }
                alt="Trade chart fullscreen"
                style={{ transform: `scale(${chartLightbox.zoom})`, transformOrigin: 'center center' }}
                className="max-w-full max-h-[82vh] object-contain rounded-xl border border-[#2A2E39] shadow-2xl transition-transform duration-150"
              />
            )}
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
};
