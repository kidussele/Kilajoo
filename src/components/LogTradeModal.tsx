import React, { useEffect, useState } from 'react';
import { ApiTrade, useTrading } from '../context/TradingContext';

interface LogTradeModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
  initialTrade?: ApiTrade | null;
}

export const LogTradeModal: React.FC<LogTradeModalProps> = ({
  open,
  onClose,
  onSaved,
  initialTrade = null,
}) => {
  const { apiFetch, accounts, selectedAccountId } = useTrading();
  const [symbol, setSymbol] = useState('EUR/USD');
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [session, setSession] = useState<'London' | 'New York' | 'Tokyo'>('London');
  const [timeframe, setTimeframe] = useState('M15');
  const [volume, setVolume] = useState('1.00');
  const [entryPrice, setEntryPrice] = useState('1.08420');
  const [exitPrice, setExitPrice] = useState('1.08950');
  const [stopLoss, setStopLoss] = useState('1.08220');
  const [takeProfit, setTakeProfit] = useState('1.08950');
  const [commission, setCommission] = useState('-7.00');
  const [swap, setSwap] = useState('0.00');
  const [netPnl, setNetPnl] = useState('1250.00');
  const [rMultiple, setRMultiple] = useState('2.10');
  const [setupName, setSetupName] = useState('London Sweep');
  const [mindset, setMindset] = useState('Calm');
  const [notes, setNotes] = useState('');
  const [screenshotBefore, setScreenshotBefore] = useState('');
  const [screenshotAfter, setScreenshotAfter] = useState('');
  const [accountId, setAccountId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (initialTrade) {
      setSymbol(initialTrade.symbol);
      setDirection(initialTrade.direction);
      setSession(initialTrade.session);
      setTimeframe(initialTrade.timeframe || 'M15');
      setVolume(String(initialTrade.volume));
      setEntryPrice(String(initialTrade.entry_price));
      setExitPrice(initialTrade.exit_price != null ? String(initialTrade.exit_price) : '');
      setStopLoss(initialTrade.stop_loss != null ? String(initialTrade.stop_loss) : '');
      setTakeProfit(initialTrade.take_profit != null ? String(initialTrade.take_profit) : '');
      setCommission(String(initialTrade.commission));
      setSwap(String(initialTrade.swap));
      setNetPnl(String(initialTrade.net_pnl));
      setRMultiple(String(initialTrade.r_multiple));
      setSetupName(initialTrade.setup_name || 'London Sweep');
      setMindset(initialTrade.mindset || 'Calm');
      setNotes(initialTrade.notes || '');
      setScreenshotBefore(initialTrade.screenshot_before || '');
      setScreenshotAfter(initialTrade.screenshot_after || '');
      setAccountId(initialTrade.account_id || '');
    } else {
      setSymbol('EUR/USD');
      setDirection('LONG');
      setSession('London');
      setTimeframe('M15');
      setVolume('1.00');
      setEntryPrice('1.08420');
      setExitPrice('1.08950');
      setStopLoss('1.08220');
      setTakeProfit('1.08950');
      setCommission('-7.00');
      setSwap('0.00');
      setNetPnl('1250.00');
      setRMultiple('2.10');
      setSetupName('London Sweep');
      setMindset('Calm');
      setNotes('');
      setScreenshotBefore('');
      setScreenshotAfter('');
      setAccountId(
        selectedAccountId && selectedAccountId !== 'ALL'
          ? selectedAccountId
          : accounts[0]?.id || ''
      );
    }
  }, [open, initialTrade, accounts, selectedAccountId]);

  // Auto-calculate R-Multiple whenever entry, exit/TP, stopLoss, or direction changes
  useEffect(() => {
    const entryNum = parseFloat(entryPrice);
    const slNum = parseFloat(stopLoss);
    const exitNum = parseFloat(exitPrice);
    const tpNum = parseFloat(takeProfit);
    const target = Number.isFinite(exitNum) ? exitNum : Number.isFinite(tpNum) ? tpNum : NaN;
    if (Number.isFinite(entryNum) && Number.isFinite(slNum) && slNum > 0 && Number.isFinite(target)) {
      const risk = direction === 'SHORT' ? slNum - entryNum : entryNum - slNum;
      if (risk > 0) {
        const reward = direction === 'SHORT' ? entryNum - target : target - entryNum;
        setRMultiple((reward / risk).toFixed(2));
      } else {
        setRMultiple('');
      }
    } else if (!stopLoss || parseFloat(stopLoss) <= 0) {
      setRMultiple('');
    }
  }, [entryPrice, exitPrice, stopLoss, takeProfit, direction]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload = {
        accountId: accountId || null,
        symbol,
        direction,
        session,
        timeframe,
        volume: parseFloat(volume) || 1,
        entryPrice: parseFloat(entryPrice),
        exitPrice: exitPrice ? parseFloat(exitPrice) : null,
        stopLoss: stopLoss ? parseFloat(stopLoss) : null,
        takeProfit: takeProfit ? parseFloat(takeProfit) : null,
        commission: parseFloat(commission) || 0,
        swap: parseFloat(swap) || 0,
        netPnl: parseFloat(netPnl) || 0,
        rMultiple: parseFloat(rMultiple) || 0,
        setupName,
        mindset,
        notes,
        screenshotBefore,
        screenshotAfter,
      };

      if (initialTrade) {
        await apiFetch(`/api/trades/${initialTrade.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/trades', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trade');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-gutter-md bg-[#0F172A]/45 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="log-trade-modal-title"
    >
      <div
        className="w-full max-w-2xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-gutter-lg py-4 bg-gradient-to-r from-[#1E56DF] to-[#0E7DF2] text-white flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">edit_note</span>
            </span>
            <div>
              <h2 id="log-trade-modal-title" className="font-title text-title-lg text-white leading-tight">
                {initialTrade ? `Edit ${initialTrade.symbol} Trade` : 'Log Manual Trade'}
              </h2>
              <p className="font-body text-[12px] text-white/80">
                Persist execution levels, risk, ICT setup, and screenshots
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">close</span>
          </button>
        </header>

        <form onSubmit={handleSubmit} className="p-gutter-lg flex flex-col gap-gutter-md max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Pair</span>
              <input
                type="text"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                required
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Side</span>
              <select
                value={direction}
                onChange={(e) => setDirection(e.target.value as 'LONG' | 'SHORT')}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
              >
                <option value="LONG">LONG</option>
                <option value="SHORT">SHORT</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Session</span>
              <select
                value={session}
                onChange={(e) => setSession(e.target.value as 'London' | 'New York' | 'Tokyo')}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-on-surface"
              >
                <option value="London">London</option>
                <option value="New York">New York</option>
                <option value="Tokyo">Tokyo</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Lots</span>
              <input
                type="number"
                step="0.01"
                value={volume}
                onChange={(e) => setVolume(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Entry</span>
              <input
                type="number"
                step="any"
                value={entryPrice}
                onChange={(e) => setEntryPrice(e.target.value)}
                required
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Exit</span>
              <input
                type="number"
                step="any"
                value={exitPrice}
                onChange={(e) => setExitPrice(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Stop Loss</span>
              <input
                type="number"
                step="any"
                value={stopLoss}
                onChange={(e) => setStopLoss(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Take Profit</span>
              <input
                type="number"
                step="any"
                value={takeProfit}
                onChange={(e) => setTakeProfit(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Net P&amp;L ($)</span>
              <input
                type="number"
                step="0.01"
                value={netPnl}
                onChange={(e) => setNetPnl(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">R-Multiple</span>
              <input
                type="number"
                step="0.01"
                value={rMultiple}
                onChange={(e) => setRMultiple(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Commission ($)</span>
              <input
                type="number"
                step="0.01"
                value={commission}
                onChange={(e) => setCommission(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Timeframe</span>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface"
              >
                <option value="M1">M1</option>
                <option value="M5">M5</option>
                <option value="M15">M15</option>
                <option value="H1">H1</option>
                <option value="H4">H4</option>
                <option value="D1">D1</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Trading Account</span>
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface"
              >
                <option value="">Unassigned / Personal</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} (#{a.account_number})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">ICT / SMC Setup</span>
              <input
                type="text"
                value={setupName}
                onChange={(e) => setSetupName(e.target.value)}
                placeholder="London Sweep, MSS + FVG..."
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">Mindset</span>
              <select
                value={mindset}
                onChange={(e) => setMindset(e.target.value)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface"
              >
                <option value="Calm">Calm</option>
                <option value="Patient">Patient</option>
                <option value="Disciplined">Disciplined</option>
                <option value="FOMO">FOMO</option>
                <option value="Revenge">Revenge</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Before Screenshot URL</span>
              <input
                type="url"
                value={screenshotBefore}
                onChange={(e) => setScreenshotBefore(e.target.value)}
                placeholder="https://..."
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">After Screenshot URL</span>
              <input
                type="url"
                value={screenshotAfter}
                onChange={(e) => setScreenshotAfter(e.target.value)}
                placeholder="https://..."
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-light-on-surface-variant">Execution Notes</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="HTF bias, liquidity target, trade management..."
              className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface"
            />
          </label>

          <div className="flex items-center justify-end gap-gutter-sm pt-2 border-t border-light-outline-variant">
            <button
              type="button"
              onClick={onClose}
              className="px-gutter-lg py-2 rounded-full border border-light-outline-variant bg-light-surface-container-low font-label text-label-lg text-light-on-surface"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-gutter-lg py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">check_circle</span>
              <span>{saving ? 'Saving...' : initialTrade ? 'Update Trade' : 'Save Trade'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
