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
  const { trades, accounts, analytics, apiFetch, refreshAll } = useTrading();
  const [pairFilter, setPairFilter] = useState('ALL');
  const [sessionFilter, setSessionFilter] = useState('ALL');
  const [sourceFilter, setSourceFilter] = useState('ALL');
  const [selected, setSelected] = useState<ApiTrade | null>(null);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingTrade, setEditingTrade] = useState<ApiTrade | null>(null);
  const [viewingTrade, setViewingTrade] = useState<ApiTrade | null>(null);

  useEffect(() => {
    if (!selected && trades.length > 0) {
      setSelected(trades[0]);
    } else if (selected && !trades.some((t) => t.id === selected.id)) {
      setSelected(trades[0] ?? null);
    }
  }, [trades, selected]);

  const uniquePairs = useMemo(() => Array.from(new Set(trades.map((t) => t.symbol))), [trades]);

  const filtered = useMemo(() => {
    return trades.filter((t) => {
      const matchPair = pairFilter === 'ALL' || t.symbol === pairFilter;
      const matchSession = sessionFilter === 'ALL' || t.session === sessionFilter;
      const matchSource = sourceFilter === 'ALL' || t.source === sourceFilter;
      return matchPair && matchSession && matchSource;
    });
  }, [trades, pairFilter, sessionFilter, sourceFilter]);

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

      {viewingTrade && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-[#031427]/75 backdrop-blur-md"
          onClick={() => setViewingTrade(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-2xl rounded-3xl bg-light-surface-container-lowest border border-light-outline-variant shadow-[0_24px_64px_rgba(3,20,39,0.45)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="px-gutter-lg py-5 bg-gradient-to-r from-[#002664] via-[#0B3B8C] to-[#1D6FF2] text-white flex items-start justify-between gap-gutter-md">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-headline-md text-white font-bold tracking-tight">
                    {viewingTrade.symbol}
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full font-label text-[11px] font-semibold ${
                      viewingTrade.direction === 'LONG'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-light-error-container text-light-on-error-container'
                    }`}
                  >
                    {viewingTrade.direction}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-white/15 font-mono text-[11px] text-white uppercase">
                    {viewingTrade.status}
                  </span>
                </div>
                <p className="font-mono text-[12px] text-white/80 mt-1">
                  {accounts.find((a) => a.id === viewingTrade.account_id)?.label || 'Trading Account'} • {viewingTrade.session} • {viewingTrade.timeframe} • {viewingTrade.source.toUpperCase()}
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
                  className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white font-label text-[11px] inline-flex items-center gap-1 transition-colors"
                >
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">edit</span>
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingTrade(null)}
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white transition-colors"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
                </button>
              </div>
            </header>

            <div className="p-gutter-lg flex flex-col gap-gutter-md max-h-[78vh] overflow-y-auto">
              {/* Hero P&L + R:R Banner */}
              <div
                className={`p-gutter-md rounded-2xl border flex flex-wrap items-center justify-between gap-gutter-md ${
                  viewingTrade.net_pnl >= 0
                    ? 'bg-success-container/35 border-success/30'
                    : 'bg-light-error-container/35 border-light-error/30'
                }`}
              >
                <div>
                  <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Net P&amp;L</span>
                  <p className={`font-mono text-display-md-mobile font-bold tabular-nums ${viewingTrade.net_pnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {viewingTrade.net_pnl >= 0 ? '+' : '-'}${Math.abs(viewingTrade.net_pnl).toFixed(2)}
                  </p>
                  <span className="font-mono text-[11px] text-light-on-surface-variant">
                    Gross: {viewingTrade.gross_pnl >= 0 ? '+' : '-'}${Math.abs(viewingTrade.gross_pnl).toFixed(2)} • Comm ${viewingTrade.commission.toFixed(2)} • Swap ${viewingTrade.swap.toFixed(2)}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-label text-[11px] text-light-on-surface-variant uppercase block">Risk : Reward</span>
                  <span className="font-mono text-headline-md font-bold text-light-primary">
                    {formatTradeRR(viewingTrade) || '—'}
                  </span>
                  <span className="block font-mono text-[11px] text-light-on-surface-variant">
                    {viewingTrade.pips ? `${viewingTrade.pips >= 0 ? '+' : ''}${viewingTrade.pips} pips` : `${viewingTrade.volume} lots`}
                  </span>
                </div>
              </div>

              {/* Execution & Risk Details Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Entry Price</span>
                  <p className="font-mono text-mono-md font-semibold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.entry_price}</p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Exit Price</span>
                  <p className="font-mono text-mono-md font-semibold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.exit_price ?? 'Open'}</p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Stop Loss</span>
                  <p className="font-mono text-mono-md font-semibold text-light-error mt-0.5 tabular-nums">
                    {formatOptionalPrice(viewingTrade.stop_loss) || '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Take Profit</span>
                  <p className="font-mono text-mono-md font-semibold text-success mt-0.5 tabular-nums">
                    {formatOptionalPrice(viewingTrade.take_profit) || '—'}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Volume</span>
                  <p className="font-mono text-mono-md font-semibold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.volume} lots</p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Hold Time</span>
                  <p className="font-mono text-mono-md font-semibold text-light-on-surface mt-0.5 tabular-nums">{viewingTrade.holding_minutes || 0} min</p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Opened</span>
                  <p className="font-mono text-[11px] font-semibold text-light-on-surface mt-0.5 tabular-nums">
                    {viewingTrade.opened_at.slice(0, 16).replace('T', ' ')}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                  <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Closed</span>
                  <p className="font-mono text-[11px] font-semibold text-light-on-surface mt-0.5 tabular-nums">
                    {viewingTrade.closed_at ? viewingTrade.closed_at.slice(0, 16).replace('T', ' ') : 'Still Open'}
                  </p>
                </div>
              </div>

              {/* Chart Screenshots (Inline Preview) */}
              {(viewingTrade.screenshot_before || viewingTrade.screenshot_after) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                  {viewingTrade.screenshot_before && (
                    <a
                      href={viewingTrade.screenshot_before}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-light-surface-container-low border border-light-outline-variant overflow-hidden hover:border-light-primary transition-colors flex flex-col"
                    >
                      <span className="px-3 py-1.5 font-label text-[11px] text-light-primary border-b border-light-outline-variant bg-light-surface-container-lowest">
                        Before Entry Chart ↗
                      </span>
                      <img src={viewingTrade.screenshot_before} alt="Before trade chart" className="w-full h-36 object-cover" />
                    </a>
                  )}
                  {viewingTrade.screenshot_after && (
                    <a
                      href={viewingTrade.screenshot_after}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-xl bg-light-surface-container-low border border-light-outline-variant overflow-hidden hover:border-light-primary transition-colors flex flex-col"
                    >
                      <span className="px-3 py-1.5 font-label text-[11px] text-light-primary border-b border-light-outline-variant bg-light-surface-container-lowest">
                        After Close Chart ↗
                      </span>
                      <img src={viewingTrade.screenshot_after} alt="After trade chart" className="w-full h-36 object-cover" />
                    </a>
                  )}
                </div>
              )}

              {/* Setup, Mindset & Notes */}
              <div className="p-gutter-md rounded-2xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-primary uppercase">Setup, Mindset &amp; Execution Notes</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-[11px] text-light-on-surface">
                      Setup: {viewingTrade.setup_name || 'Untagged'}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-[11px] text-light-on-surface">
                      Mindset: {viewingTrade.mindset || 'Calm'}
                    </span>
                  </div>
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {viewingTrade.notes || 'No execution notes recorded for this trade.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
};
