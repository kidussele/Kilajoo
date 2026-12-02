import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

export const KilajoLogTrade: React.FC = () => {
  const navigate = useNavigate();
  const [pair, setPair] = useState('EUR/USD');
  const [direction, setDirection] = useState('Long (Buy)');
  const [lotSize, setLotSize] = useState(1.5);
  const [entryPrice, setEntryPrice] = useState(1.0842);
  const [stopLoss, setStopLoss] = useState(1.0822);
  const [exitTarget, setExitTarget] = useState(1.0895);
  const [setup, setSetup] = useState('London Open Sweep');
  const [mindset, setMindset] = useState('Calm & Disciplined');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate('/journal');
  };

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body antialiased">
      {/* Focused Task Flow Header */}
      <header className="h-16 bg-light-surface-container-lowest border-b border-light-outline-variant px-gutter-lg flex items-center justify-between">
        <Link
          to="/journal"
          className="inline-flex items-center gap-gutter-xs font-label text-label-lg text-light-on-surface-variant hover:text-light-primary"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_back
          </span>
          <span>Back to Journal</span>
        </Link>
        <img src="/kilajo-logo.png" alt="Kilajo" className="h-8 w-auto object-contain" />
      </header>

      <main className="flex-1 flex justify-center p-gutter-lg lg:p-gutter-xl">
        <div className="w-full max-w-2xl flex flex-col gap-gutter-lg">
          <div className="flex flex-col gap-gutter-xs">
            <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface">
              Log Manual Trade
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Record entry levels, position size, playbook setup, and pre-trade mindset.
            </p>
          </div>

          <article className="p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-lg">
            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Currency Pair
                  </span>
                  <select
                    value={pair}
                    onChange={(e) => setPair(e.target.value)}
                    className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                  >
                    <option>EUR/USD</option>
                    <option>XAU/USD</option>
                    <option>GBP/JPY</option>
                    <option>USD/CAD</option>
                    <option>AUD/USD</option>
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Direction
                  </span>
                  <select
                    value={direction}
                    onChange={(e) => setDirection(e.target.value)}
                    className="rounded border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                  >
                    <option>Long (Buy)</option>
                    <option>Short (Sell)</option>
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Lot Size
                  </span>
                  <input
                    type="number"
                    value={lotSize}
                    step={0.01}
                    min={0.01}
                    onChange={(e) => setLotSize(parseFloat(e.target.value) || 0.01)}
                    className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Entry Price
                  </span>
                  <input
                    type="number"
                    value={entryPrice}
                    step={0.00001}
                    onChange={(e) => setEntryPrice(parseFloat(e.target.value) || 0)}
                    className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Stop Loss
                  </span>
                  <input
                    type="number"
                    value={stopLoss}
                    step={0.00001}
                    onChange={(e) => setStopLoss(parseFloat(e.target.value) || 0)}
                    className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Exit / Target
                  </span>
                  <input
                    type="number"
                    value={exitTarget}
                    step={0.00001}
                    onChange={(e) => setExitTarget(parseFloat(e.target.value) || 0)}
                    className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Playbook Setup
                  </span>
                  <select
                    value={setup}
                    onChange={(e) => setSetup(e.target.value)}
                    className="rounded border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                  >
                    <option>London Open Sweep</option>
                    <option>NY Liquidity Grab</option>
                    <option>4H Structure Break</option>
                  </select>
                </label>
                <label className="flex flex-col gap-gutter-xs">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Mindset Tag
                  </span>
                  <select
                    value={mindset}
                    onChange={(e) => setMindset(e.target.value)}
                    className="rounded border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                  >
                    <option>Calm &amp; Disciplined</option>
                    <option>Patient</option>
                    <option>FOMO</option>
                    <option>Revenge</option>
                  </select>
                </label>
              </div>

              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Execution Notes
                </span>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Why did you take this setup? Did you follow your rules?"
                  className="rounded border-light-outline-variant bg-light-surface font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                />
              </label>

              <div className="pt-gutter-sm flex items-center justify-end gap-gutter-md">
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container"
                >
                  Save Trade to Journal
                </button>
              </div>
            </form>
          </article>
        </div>
      </main>
    </div>
  );
};
