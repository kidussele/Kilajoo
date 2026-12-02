import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';

export const KilajoPlaybook: React.FC = () => {
  const [balance, setBalance] = useState(106840.5);
  const [riskPct, setRiskPct] = useState(0.5);
  const [pips, setPips] = useState(15);

  const riskAmt = Math.max(0, balance) * (Math.max(0, riskPct) / 100);
  const lots = riskAmt / (Math.max(0.1, pips) * 10);

  return (
    <WorkspaceShell title="Playbook & Risk Tools">
      {/* Playbook Setups */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
        <article className="relative overflow-hidden h-full p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <svg viewBox="0 0 100 52" className="absolute top-0 right-0 w-28 h-16 opacity-80 pointer-events-none" aria-hidden="true">
            <defs>
              <linearGradient id="pbLondonFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0EA96B" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#0EA96B" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon fill="url(#pbLondonFill)" points="10,48 32,38 54,42 74,22 96,12 96,52 10,52" />
            <polyline fill="none" stroke="#0EA96B" strokeWidth="2" strokeLinecap="round" points="10,48 32,38 54,42 74,22 96,12" />
          </svg>
          <div className="flex flex-col gap-gutter-sm relative z-10">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">show_chart</span>
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-title-md text-light-on-surface">London Sweep</h2>
                <span className="w-fit inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                  71.4% Win
                </span>
              </div>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              Asia high/low swept between 08:00–09:30 London with 15m displacement close.
            </p>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
            <span className="inline-flex items-center gap-1.5 font-mono text-mono-md font-semibold text-success tabular-nums">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">equalizer</span>
              +14.20R Total
            </span>
            <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">arrow_forward</span>
          </div>
        </article>

        <article className="relative overflow-hidden h-full p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <svg viewBox="0 0 100 52" className="absolute top-0 right-0 w-28 h-16 opacity-80 pointer-events-none" aria-hidden="true">
            <defs>
              <linearGradient id="pbNyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1D6FF2" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#1D6FF2" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon fill="url(#pbNyFill)" points="10,48 34,36 56,40 76,20 96,14 96,52 10,52" />
            <polyline fill="none" stroke="#1D6FF2" strokeWidth="2" strokeLinecap="round" points="10,48 34,36 56,40 76,20 96,14" />
          </svg>
          <div className="flex flex-col gap-gutter-sm relative z-10">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">local_fire_department</span>
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-title-md text-light-on-surface">NY Liquidity</h2>
                <span className="w-fit inline-flex items-center px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                  62.5% Win
                </span>
              </div>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              8:30 EST news spike fades back inside prior day value area.
            </p>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
            <span className="inline-flex items-center gap-1.5 font-mono text-mono-md font-semibold text-success tabular-nums">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">equalizer</span>
              +8.60R Total
            </span>
            <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">arrow_forward</span>
          </div>
        </article>

        <article className="relative overflow-hidden h-full p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <svg viewBox="0 0 100 52" className="absolute top-0 right-0 w-28 h-16 opacity-80 pointer-events-none" aria-hidden="true">
            <defs>
              <linearGradient id="pbLeakFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#A855F7" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon fill="url(#pbLeakFill)" points="10,46 32,36 52,42 74,20 96,14 96,52 10,52" />
            <polyline fill="none" stroke="#A855F7" strokeWidth="2" strokeLinecap="round" points="10,46 32,36 52,42 74,20 96,14" />
          </svg>
          <div className="flex flex-col gap-gutter-sm relative z-10">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-full bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">newspaper</span>
              </span>
              <div className="flex flex-col gap-1">
                <h2 className="font-title text-title-md text-light-on-surface">FOMO / Pre-News</h2>
                <span className="w-fit inline-flex items-center px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-[11px]">
                  16.2% Leak
                </span>
              </div>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant text-pretty">
              Unplanned entries taken within 15 minutes of high-impact USD releases.
            </p>
          </div>
          <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant">
            <span className="inline-flex items-center gap-1.5 font-mono text-mono-md font-semibold text-light-error tabular-nums">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">equalizer</span>
              -4.20R Cost
            </span>
            <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">arrow_forward</span>
          </div>
        </article>
      </div>

      {/* Position Size Calculator */}
      <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-lg">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-light-primary text-white flex items-center justify-center shadow-md shadow-blue-500/20 shrink-0">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">calculate</span>
          </span>
          <div className="flex flex-col">
            <h2 className="font-headline text-title-lg md:text-headline-md text-light-on-surface">
              Pre-Trade Position Size Calculator
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Calculate your ideal position size based on your risk and account balance.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-center">
          <div className="lg:col-span-9 flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">Account Equity ($)</span>
                <div className="relative flex items-center">
                  <span className="absolute left-3 w-6 h-6 rounded-full bg-light-surface-container text-light-on-surface-variant flex items-center justify-center text-[12px] font-mono">
                    $
                  </span>
                  <input
                    type="number"
                    value={balance}
                    min={100}
                    step={500}
                    onChange={(e) => setBalance(parseFloat(e.target.value) || 0)}
                    className="w-full pl-11 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </div>
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">Risk (%)</span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-[18px] text-light-on-surface-variant" aria-hidden="true">
                    shield
                  </span>
                  <input
                    type="number"
                    value={riskPct}
                    min={0.1}
                    max={5}
                    step={0.25}
                    onChange={(e) => setRiskPct(parseFloat(e.target.value) || 0)}
                    className="w-full pl-10 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </div>
              </label>
              <label className="flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-light-on-surface-variant">Stop Loss (Pips)</span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-[18px] text-light-on-surface-variant" aria-hidden="true">
                    track_changes
                  </span>
                  <input
                    type="number"
                    value={pips}
                    min={1}
                    step={1}
                    onChange={(e) => setPips(parseFloat(e.target.value) || 1)}
                    className="w-full pl-10 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </div>
              </label>
            </div>

            <div className="p-gutter-md rounded-2xl bg-light-surface-container-low border border-light-outline-variant grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-full bg-warning-container text-warning flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">payments</span>
                </span>
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Risk Amount</span>
                  <span className="font-mono text-headline-md text-light-on-surface tabular-nums">
                    ${riskAmt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-11 h-11 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[22px]" aria-hidden="true">check_circle</span>
                </span>
                <div className="flex flex-col">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Recommended Lot Size</span>
                  <span className="font-mono text-headline-md text-success tabular-nums">{lots.toFixed(2)} Lots</span>
                </div>
              </div>
            </div>
          </div>

          <div className="hidden lg:flex lg:col-span-3 flex-col items-center justify-center p-gutter-md rounded-2xl bg-gradient-to-br from-[#EDF5FF] to-[#DCEBFF] border border-light-outline-variant text-center gap-2">
            <span className="w-16 h-16 rounded-2xl bg-light-primary text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
              <span className="material-symbols-outlined text-[36px]" aria-hidden="true">verified_user</span>
            </span>
            <span className="font-title text-label-lg text-light-on-surface">Risk Guard Active</span>
            <span className="font-body text-[12px] text-light-on-surface-variant">Max 1% per position</span>
          </div>
        </div>
      </article>

      {/* Bottom CTA Banner */}
      <div className="p-gutter-md px-gutter-lg rounded-2xl bg-gradient-to-r from-[#EDF5FF] to-[#E2EEFF] border border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-light-primary text-white flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">verified_user</span>
          </span>
          <p className="font-title text-title-md text-light-on-surface">
            Plan Your Trades. Manage Your <span className="text-light-primary">Risk</span>. Grow Consistently.
          </p>
        </div>
        <Link
          to="/log-trade"
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors"
        >
          <span>Use Your Playbook Now</span>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
        </Link>
      </div>
    </WorkspaceShell>
  );
};
