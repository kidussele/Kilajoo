import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useAuth } from '../context/AuthContext';
import { useTrading } from '../context/TradingContext';

interface RiskProfileData {
  default_risk_pct: number;
  max_daily_loss_pct: number;
  max_weekly_loss_pct: number;
  max_drawdown_pct: number;
  max_consecutive_losses: number;
  max_open_risk_pct: number;
  daily_loss_alert_pct: number;
  require_mindset_review: number;
}

export const KilajoSettings: React.FC = () => {
  const { user, signOut } = useAuth();
  const { apiFetch, userId, theme, toggleTheme, accounts, trades, refreshAll } = useTrading();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.name || 'Kidus Seleshi');
  const [defaultRisk, setDefaultRisk] = useState(0.5);
  const [maxDailyLoss, setMaxDailyLoss] = useState(5);
  const [maxWeeklyLoss, setMaxWeeklyLoss] = useState(8);
  const [maxDrawdown, setMaxDrawdown] = useState(10);
  const [maxConsecutiveLosses, setMaxConsecutiveLosses] = useState(3);
  const [maxOpenRisk, setMaxOpenRisk] = useState(2);
  const [dailyLossAlertPct, setDailyLossAlertPct] = useState(75);
  const [requireMindset, setRequireMindset] = useState(true);

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);
  const [purging, setPurging] = useState(false);

  useEffect(() => {
    apiFetch<{ profile?: RiskProfileData }>('/api/risk-profile')
      .then((res) => {
        const p = res.profile;
        if (p) {
          setDefaultRisk(Number(p.default_risk_pct ?? 0.5));
          setMaxDailyLoss(Number(p.max_daily_loss_pct ?? 5));
          setMaxWeeklyLoss(Number(p.max_weekly_loss_pct ?? 8));
          setMaxDrawdown(Number(p.max_drawdown_pct ?? 10));
          setMaxConsecutiveLosses(Number(p.max_consecutive_losses ?? 3));
          setMaxOpenRisk(Number(p.max_open_risk_pct ?? 2));
          setDailyLossAlertPct(Number(p.daily_loss_alert_pct ?? 75));
          setRequireMindset(Boolean(p.require_mindset_review));
        }
      })
      .catch(() => {})
      .finally(() => setLoadingProfile(false));
  }, [apiFetch]);

  const handleSaveAll = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      await Promise.all([
        apiFetch('/api/auth/profile', {
          method: 'PUT',
          body: JSON.stringify({ name: displayName }),
        }),
        apiFetch('/api/risk-profile', {
          method: 'PUT',
          body: JSON.stringify({
            default_risk_pct: defaultRisk,
            max_daily_loss_pct: maxDailyLoss,
            max_weekly_loss_pct: maxWeeklyLoss,
            max_drawdown_pct: maxDrawdown,
            max_consecutive_losses: maxConsecutiveLosses,
            max_open_risk_pct: maxOpenRisk,
            daily_loss_alert_pct: dailyLossAlertPct,
            require_mindset_review: requireMindset,
          }),
        }),
      ]);
      setSaveMessage('All profile & risk settings saved.');
      await refreshAll();
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
      window.setTimeout(() => setSaveMessage(null), 3500);
    }
  };

  const handleExportBackup = async () => {
    const res = await fetch('/api/reports/export?accountId=ALL', {
      headers: { 'X-User-Id': userId },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kilajo-full-backup-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePurgeLogs = async () => {
    if (
      !window.confirm(
        'Disconnect all MT5 terminals and purge sync logs? Your recorded trades in the journal will be preserved.'
      )
    ) {
      return;
    }
    setPurging(true);
    try {
      await apiFetch('/api/settings/purge-logs', { method: 'POST' });
      await refreshAll();
      setSaveMessage('All MT5 sync logs purged and terminals paused.');
    } finally {
      setPurging(false);
    }
  };

  const initials = (displayName || user?.email || 'K')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <WorkspaceShell title="Account Settings" subtitle="Profile, Risk Guardrails, Appearance & Data Management">
      <form onSubmit={handleSaveAll} className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-lg">
        {/* Top Identity & Quick Actions Banner */}
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#1D6FF2] to-[#002664] text-white font-display font-bold text-title-lg flex items-center justify-center shrink-0 shadow-md">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-title text-title-lg text-light-on-surface truncate">{displayName}</h2>
                <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                  {accounts.length} Account(s) • {trades.length} Trades
                </span>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                {user?.email || 'trader@kilajo.local'}
              </p>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  User ID: <strong className="text-light-on-surface">{userId}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(userId);
                    setCopiedUid(true);
                    window.setTimeout(() => setCopiedUid(false), 2000);
                  }}
                  className="px-2 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-[10px] text-light-primary"
                >
                  {copiedUid ? 'Copied!' : 'Copy ID'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {saveMessage && (
              <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-[12px]">
                {saveMessage}
              </span>
            )}
            <button
              type="submit"
              disabled={saving || loadingProfile}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-sm shadow-sm transition-colors disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">save</span>
              <span>{saving ? 'Saving...' : 'Save All Settings'}</span>
            </button>
          </div>
        </article>

        {/* Trader Profile & Risk Guardrails */}
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">shield</span>
            </span>
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Trader Profile &amp; Risk Guardrails</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Synced directly to your Risk Management engine and Prop Firm Guard.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Display Name</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                required
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Default Risk per Trade (%)</span>
              <input
                type="number"
                value={defaultRisk}
                step={0.1}
                min={0.1}
                max={10}
                onChange={(e) => setDefaultRisk(parseFloat(e.target.value) || 0.5)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Max Daily Loss (%)</span>
              <input
                type="number"
                value={maxDailyLoss}
                step={0.5}
                min={0.5}
                max={25}
                onChange={(e) => setMaxDailyLoss(parseFloat(e.target.value) || 5)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Max Weekly Loss (%)</span>
              <input
                type="number"
                value={maxWeeklyLoss}
                step={0.5}
                min={1}
                max={50}
                onChange={(e) => setMaxWeeklyLoss(parseFloat(e.target.value) || 8)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Max Total Drawdown (%)</span>
              <input
                type="number"
                value={maxDrawdown}
                step={0.5}
                min={1}
                max={50}
                onChange={(e) => setMaxDrawdown(parseFloat(e.target.value) || 10)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Max Consecutive Losses</span>
              <input
                type="number"
                value={maxConsecutiveLosses}
                min={1}
                max={20}
                onChange={(e) => setMaxConsecutiveLosses(parseInt(e.target.value, 10) || 3)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Max Open Risk Exposure (%)</span>
              <input
                type="number"
                value={maxOpenRisk}
                step={0.25}
                min={0.25}
                max={20}
                onChange={(e) => setMaxOpenRisk(parseFloat(e.target.value) || 2)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">Daily Loss Alert Threshold (%)</span>
              <input
                type="number"
                value={dailyLossAlertPct}
                min={10}
                max={100}
                onChange={(e) => setDailyLossAlertPct(parseInt(e.target.value, 10) || 75)}
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums"
              />
            </label>
          </div>
        </article>

        {/* Workspace, Alerts & Appearance */}
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 rounded-2xl bg-success-container text-success flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">tune</span>
            </span>
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Workspace &amp; Discipline Preferences</h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Customize theme, journaling rules, and real-time synchronization.
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-sm">
            <div className="px-gutter-md py-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                  {theme === 'dark' ? 'dark_mode' : 'light_mode'}
                </span>
                <div>
                  <span className="block font-body text-body-md text-light-on-surface">Workspace Theme</span>
                  <span className="block font-body text-[12px] text-light-on-surface-variant">
                    Currently using {theme === 'dark' ? 'Dark Terminal' : 'Light Precision'} mode
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="px-4 py-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-[12px] text-light-on-surface hover:bg-light-surface-container"
              >
                Switch to {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
            </div>

            <div className="px-gutter-md py-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">psychology</span>
                <div>
                  <span className="block font-body text-body-md text-light-on-surface">Require Mindset Tag Before Closing Review</span>
                  <span className="block font-body text-[12px] text-light-on-surface-variant">
                    Enforce emotional state tagging during post-trade journaling
                  </span>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={requireMindset}
                aria-label="Require mindset tag before closing trade review"
                onClick={() => setRequireMindset((prev) => !prev)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                  requireMindset ? 'bg-light-primary' : 'bg-light-outline'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
                    requireMindset ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="px-gutter-md py-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-md">
              <div className="flex items-center gap-2.5">
                <span className="material-symbols-outlined text-[18px] text-success" aria-hidden="true">sync</span>
                <div>
                  <span className="block font-body text-body-md text-light-on-surface">Real-Time Auto-Sync</span>
                  <span className="block font-body text-[12px] text-light-on-surface-variant">
                    Automatically refreshes MT5 trades, equity, and screenshots every 4 seconds
                  </span>
                </div>
              </div>
              <span className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                Active
              </span>
            </div>
          </div>
        </article>

        {/* Data Backup & Danger Zone */}
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm flex-1 min-w-0">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-2xl bg-light-error-container text-light-error flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">security</span>
              </span>
              <div>
                <h2 className="font-title text-title-lg text-light-error">Data Backup &amp; Terminal Reset</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Export a full CSV backup anytime, pause all MT5 terminals &amp; purge sync logs, or sign out.
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleExportBackup()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">download</span>
              <span>Backup CSV</span>
            </button>
            <button
              type="button"
              disabled={purging}
              onClick={() => void handlePurgeLogs()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-error/50 bg-light-error-container/60 text-light-on-error-container font-label text-label-sm hover:bg-light-error-container"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">delete_sweep</span>
              <span>{purging ? 'Purging...' : 'Pause & Purge Logs'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                signOut();
                navigate('/signin');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-error bg-light-surface-container-lowest text-light-error font-label text-label-sm hover:bg-light-error-container"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">logout</span>
              <span>Sign Out</span>
            </button>
          </div>
        </article>
      </form>
    </WorkspaceShell>
  );
};
