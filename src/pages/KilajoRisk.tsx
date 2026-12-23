import React, { useEffect, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface RiskProfile {
  default_risk_pct: number;
  max_daily_loss_pct: number;
  max_weekly_loss_pct: number;
  max_drawdown_pct: number;
  max_consecutive_losses: number;
  max_open_risk_pct: number;
}

export const KilajoRisk: React.FC = () => {
  const { apiFetch, analytics, trades } = useTrading();
  const [balance, setBalance] = useState(100000);
  const [riskPct, setRiskPct] = useState(0.5);
  const [direction, setDirection] = useState<'LONG' | 'SHORT'>('LONG');
  const [pipMultiplier, setPipMultiplier] = useState(10000);
  const [entryPrice, setEntryPrice] = useState(1.085);
  const [stopLoss, setStopLoss] = useState(1.0835);
  const [takeProfit, setTakeProfit] = useState(1.0895);
  const [pipValuePerLot, setPipValuePerLot] = useState(10);
  const [profile, setProfile] = useState<RiskProfile>({
    default_risk_pct: 0.5,
    max_daily_loss_pct: 5.0,
    max_weekly_loss_pct: 8.0,
    max_drawdown_pct: 10.0,
    max_consecutive_losses: 3,
    max_open_risk_pct: 2.0,
  });
  const [savedMsg, setSavedMsg] = useState(false);

  useEffect(() => {
    apiFetch<{ profile: RiskProfile }>('/api/risk-profile')
      .then((res) => {
        if (res.profile) {
          setProfile(res.profile);
          setRiskPct(res.profile.default_risk_pct);
        }
      })
      .catch(() => {});
  }, [apiFetch]);

  const slDiff = direction === 'LONG' ? entryPrice - stopLoss : stopLoss - entryPrice;
  const tpDiff = direction === 'LONG' ? takeProfit - entryPrice : entryPrice - takeProfit;
  const slPips = Math.max(0.1, Math.abs(entryPrice - stopLoss) * pipMultiplier);
  const tpPips = Math.max(0, tpDiff * pipMultiplier);
  const rrValid = slDiff > 0 && tpDiff > 0;
  const rrRatio = slDiff > 0 ? tpDiff / slDiff : 0;
  const riskAmount = Math.max(0, balance) * (Math.max(0, riskPct) / 100);
  const recommendedLots = riskAmount / (slPips * Math.max(0.1, pipValuePerLot));

  const currentLossStreak = analytics?.summary.currentLossStreak ?? 0;
  const maxDdPct = analytics?.summary.maxDrawdownPct ?? 0;
  const openTradesCount = trades.filter((t) => t.status === 'open').length;

  const violations: string[] = [];
  if (currentLossStreak >= profile.max_consecutive_losses) {
    violations.push(`Consecutive loss limit reached (${currentLossStreak}/${profile.max_consecutive_losses}).`);
  }
  if (maxDdPct >= profile.max_drawdown_pct) {
    violations.push(`Max drawdown limit breached (${maxDdPct}% / ${profile.max_drawdown_pct}%).`);
  }

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/risk-profile', {
      method: 'PUT',
      body: JSON.stringify(profile),
    });
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
  };

  return (
    <WorkspaceShell title="Risk Management" subtitle="Position Sizing, Exposure & Rule Violation Guard">
      {violations.length > 0 && (
        <div className="p-gutter-md rounded-2xl bg-light-error-container text-light-on-error-container border border-light-error/30 flex flex-col gap-1">
          <strong className="font-title text-title-md">Risk Rule Alert</strong>
          {violations.map((v) => (
            <span key={v} className="font-body text-body-sm">{v}</span>
          ))}
        </div>
      )}

      {/* Exposure & Streak Telemetry */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Open Positions</span>
          <p className="font-mono text-mono-lg text-light-on-surface mt-1">{openTradesCount}</p>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Current Loss Streak</span>
          <p className={`font-mono text-mono-lg mt-1 ${currentLossStreak >= profile.max_consecutive_losses ? 'text-light-error' : 'text-light-on-surface'}`}>
            {currentLossStreak} / {profile.max_consecutive_losses}
          </p>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Max Drawdown</span>
          <p className="font-mono text-mono-lg text-light-error mt-1">-{maxDdPct}% / {profile.max_drawdown_pct}%</p>
        </article>
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Max Daily Loss</span>
          <p className="font-mono text-mono-lg text-light-primary mt-1">{profile.max_daily_loss_pct}%</p>
        </article>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        {/* SL/TP/R:R & Position Size Calculator */}
        <article className="lg:col-span-7 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">Position Size, SL/TP &amp; R:R Calculator</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Direction</span>
              <select value={direction} onChange={(e) => setDirection(e.target.value as 'LONG' | 'SHORT')} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label">
                <option value="LONG">LONG (Buy)</option>
                <option value="SHORT">SHORT (Sell)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">Instrument Scale</span>
              <select value={pipMultiplier} onChange={(e) => setPipMultiplier(Number(e.target.value))} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label">
                <option value={10000}>Forex Standard (0.0001 pip)</option>
                <option value={100}>JPY Pairs (0.01 pip)</option>
                <option value={10}>Gold / XAUUSD (0.1 pip)</option>
                <option value={1}>Indices (1.0 point)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Balance ($)</span>
              <input type="number" value={balance} onChange={(e) => setBalance(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Risk (%)</span>
              <input type="number" step="0.1" value={riskPct} onChange={(e) => setRiskPct(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Pip Value ($/lot)</span>
              <input type="number" step="0.5" value={pipValuePerLot} onChange={(e) => setPipValuePerLot(parseFloat(e.target.value) || 10)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Entry Price</span>
              <input type="number" step="0.0001" value={entryPrice} onChange={(e) => setEntryPrice(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Stop Loss</span>
              <input type="number" step="0.0001" value={stopLoss} onChange={(e) => setStopLoss(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Take Profit</span>
              <input type="number" step="0.0001" value={takeProfit} onChange={(e) => setTakeProfit(parseFloat(e.target.value) || 0)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </label>
          </div>

          <div className="p-gutter-md rounded-2xl bg-light-surface-container-low border border-light-outline-variant grid grid-cols-2 sm:grid-cols-4 gap-gutter-sm">
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">Risk Amount</span>
              <p className="font-mono text-title-md text-light-on-surface">${riskAmount.toFixed(2)}</p>
            </div>
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">SL Distance</span>
              <p className="font-mono text-title-md text-light-on-surface">{slPips.toFixed(1)} pips</p>
            </div>
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">Reward : Risk</span>
              <p className={`font-mono text-title-md ${rrValid ? 'text-light-primary' : 'text-light-error'}`}>
                {rrValid ? `${rrRatio.toFixed(2)} : 1` : 'Invalid SL/TP'}
              </p>
              <span className="font-body text-[10px] text-light-on-surface-variant">{tpPips.toFixed(1)} pips target</span>
            </div>
            <div>
              <span className="font-label text-[11px] text-light-on-surface-variant">Lot Size</span>
              <p className="font-mono text-title-md text-success">{recommendedLots.toFixed(2)} lots</p>
            </div>
          </div>
        </article>

        {/* Configurable Risk Profile */}
        <article className="lg:col-span-5 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-lg text-light-on-surface">Configurable Risk Profile</h2>
          <form onSubmit={handleSaveProfile} className="flex flex-col gap-gutter-sm">
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Default Risk (%)</span>
              <input type="number" step="0.1" value={profile.default_risk_pct} onChange={(e) => setProfile({ ...profile, default_risk_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Daily Loss (%)</span>
              <input type="number" step="0.5" value={profile.max_daily_loss_pct} onChange={(e) => setProfile({ ...profile, max_daily_loss_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Weekly Loss (%)</span>
              <input type="number" step="0.5" value={profile.max_weekly_loss_pct} onChange={(e) => setProfile({ ...profile, max_weekly_loss_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Drawdown (%)</span>
              <input type="number" step="0.5" value={profile.max_drawdown_pct} onChange={(e) => setProfile({ ...profile, max_drawdown_pct: parseFloat(e.target.value) || 0 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">
              <span className="font-body text-body-sm text-light-on-surface">Max Consecutive Losses</span>
              <input type="number" step="1" value={profile.max_consecutive_losses} onChange={(e) => setProfile({ ...profile, max_consecutive_losses: parseInt(e.target.value, 10) || 1 })} className="w-28 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-right" />
            </label>
            <button type="submit" className="mt-2 py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              {savedMsg ? 'Risk Profile Saved ✓' : 'Save Risk Rules'}
            </button>
          </form>
        </article>
      </div>
    </WorkspaceShell>
  );
};
