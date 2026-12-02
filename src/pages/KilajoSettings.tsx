import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useAuth } from '../context/AuthContext';

export const KilajoSettings: React.FC = () => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(user?.name || 'Kidus Seleshi');
  const [defaultRisk, setDefaultRisk] = useState(0.5);
  const [dailyLossAlert, setDailyLossAlert] = useState(true);
  const [requireMindset, setRequireMindset] = useState(true);
  const [savedNotice, setSavedNotice] = useState(false);

  const handleReset = () => {
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <WorkspaceShell title="Account Settings">
      <div className="max-w-5xl w-full mx-auto flex flex-col gap-gutter-lg">
        {/* Trader Identity & Preferences */}
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-xl">
          <div className="flex-1 flex flex-col gap-gutter-md min-w-0">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">person</span>
              </span>
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">
                  Trader Profile &amp; Risk Defaults
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Manage your trading profile and default risk settings.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Display Name
                </span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-[18px] text-light-primary" aria-hidden="true">
                    person
                  </span>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full pl-10 rounded-xl border-light-outline-variant bg-light-surface-container-low font-body text-body-md text-light-on-surface focus:border-light-primary focus:ring-light-primary"
                  />
                </div>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Default Risk per Trade (%)
                </span>
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined absolute left-3 text-[18px] text-light-primary" aria-hidden="true">
                    shield
                  </span>
                  <input
                    type="number"
                    value={defaultRisk}
                    step={0.25}
                    min={0.1}
                    max={5}
                    onChange={(e) => setDefaultRisk(parseFloat(e.target.value) || 0)}
                    className="w-full pl-10 rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                  />
                </div>
              </label>
            </div>
          </div>

          <div className="hidden md:flex w-40 h-28 rounded-2xl bg-gradient-to-br from-[#EDF5FF] to-[#DCEBFF] border border-light-outline-variant items-center justify-center shrink-0">
            <span className="w-16 h-12 rounded-xl bg-light-primary text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
              <span className="material-symbols-outlined text-[28px]" aria-hidden="true">badge</span>
            </span>
          </div>
        </article>

        {/* Prop Firm Alerts */}
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-gutter-xl">
          <div className="flex-1 flex flex-col gap-gutter-md min-w-0">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">verified_user</span>
              </span>
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">Prop Firm Guard Alerts</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Get notified when you approach firm limits.
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-sm">
              <div className="px-gutter-md py-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-md">
                <span className="inline-flex items-center gap-2.5 font-body text-body-md text-light-on-surface">
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">notifications_active</span>
                  <span>Alert when daily loss reaches 75% of limit</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={dailyLossAlert}
                  aria-label="Alert when daily loss reaches 75% of limit"
                  onClick={() => setDailyLossAlert((prev) => !prev)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                    dailyLossAlert ? 'bg-light-primary' : 'bg-light-outline'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200 ${
                      dailyLossAlert ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className="px-gutter-md py-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-gutter-md">
                <span className="inline-flex items-center gap-2.5 font-body text-body-md text-light-on-surface">
                  <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">psychology</span>
                  <span>Require mindset tag before closing trade review</span>
                </span>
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
            </div>
          </div>

          <div className="hidden md:flex w-40 h-28 rounded-2xl bg-gradient-to-br from-[#ECFDF5] to-[#D1FAE5] border border-light-outline-variant items-center justify-center shrink-0">
            <span className="w-16 h-16 rounded-2xl bg-light-primary text-white flex items-center justify-center shadow-lg shadow-blue-500/25">
              <span className="material-symbols-outlined text-[32px]" aria-hidden="true">notifications</span>
            </span>
          </div>
        </article>

        {/* Danger Zone */}
        <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col md:flex-row md:items-center justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-sm flex-1 min-w-0">
            <div className="flex items-start gap-3">
              <span className="w-11 h-11 rounded-full bg-light-error-container text-light-error flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]" aria-hidden="true">power_off</span>
              </span>
              <div>
                <h2 className="font-title text-title-lg text-light-error">
                  Disconnect Broker &amp; Purge Logs
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {savedNotice
                    ? 'Account reset request acknowledged.'
                    : 'Permanently remove your broker connection and trading logs.'}
                </p>
              </div>
            </div>

            <div className="px-gutter-md py-2.5 rounded-xl bg-light-error-container text-light-on-error-container flex items-center gap-2 font-body text-body-sm">
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">warning</span>
              <span>This action cannot be undone. Make sure you have backed up your data.</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              handleReset();
              if (user) {
                signOut();
                navigate('/signin');
              }
            }}
            className="shrink-0 inline-flex items-center justify-center gap-2 px-gutter-lg py-2.5 rounded-xl border border-light-error bg-light-surface-container-lowest text-light-error font-label text-label-lg hover:bg-light-error-container transition-colors"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">delete</span>
            <span>{user ? 'Sign Out & Reset' : 'Sign Out & Reset'}</span>
          </button>
        </article>
      </div>
    </WorkspaceShell>
  );
};
