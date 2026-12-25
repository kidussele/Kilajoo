import React, { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTrading } from '../context/TradingContext';

const LOGO_URL = '/kilajo-logo.png';
const SIDEBAR_STORAGE_KEY = 'kilajo_sidebar_collapsed';

const NAV_GROUPS = [
  {
    group: 'Overview',
    items: [
      { to: '/dashboard', icon: 'dashboard', label: 'Dashboard' },
    ],
  },
  {
    group: 'Trading',
    items: [
      { to: '/journal', icon: 'table_rows', label: 'Journal' },
      { to: '/analytics', icon: 'show_chart', label: 'Analytics' },
      { to: '/risk', icon: 'calculate', label: 'Risk Management' },
      { to: '/prop-guard', icon: 'shield', label: 'Prop Firms' },
    ],
  },
  {
    group: 'Edge & Discipline',
    items: [
      { to: '/strategies', icon: 'hub', label: 'Strategies' },
      { to: '/psychology', icon: 'psychology', label: 'Psychology' },
      { to: '/calendar', icon: 'calendar_month', label: 'Calendar' },
      { to: '/backtesting', icon: 'science', label: 'Backtesting' },
    ],
  },
  {
    group: 'Platform',
    items: [
      { to: '/reports', icon: 'summarize', label: 'Reports' },
      { to: '/connect', icon: 'cable', label: 'Integrations' },
      { to: '/settings', icon: 'settings', label: 'Settings' },
    ],
  },
];

const MOBILE_QUICK_ITEMS = [
  { to: '/dashboard', icon: 'dashboard', label: 'Overview' },
  { to: '/journal', icon: 'table_rows', label: 'Journal' },
  { to: '/analytics', icon: 'show_chart', label: 'Analytics' },
  { to: '/prop-guard', icon: 'shield', label: 'Prop' },
  { to: '/calendar', icon: 'calendar_month', label: 'Calendar' },
];

interface WorkspaceShellProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({
  title,
  subtitle = 'Track • Analyze • Improve',
  children,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [nowUtc, setNowUtc] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNowUtc(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, signOut } = useAuth();
  const {
    apiOnline,
    accounts,
    trades,
    selectedAccountId,
    setSelectedAccountId,
    theme,
    toggleTheme,
    refreshAll,
  } = useTrading();
  const navigate = useNavigate();

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, [collapsed]);

  const handleSync = async () => {
    setSyncing(true);
    await refreshAll();
    setTimeout(() => setSyncing(false), 500);
  };

  const visibleAccounts =
    selectedAccountId === 'ALL' ? accounts : accounts.filter((a) => a.id === selectedAccountId);
  const totalEquity = visibleAccounts.reduce((sum, a) => sum + Number(a.current_equity || 0), 0);
  const activeAccount = accounts.find((a) => a.id === selectedAccountId) || accounts[0] || null;

  const renderSidebarBody = (isCompact: boolean, onNavigate?: () => void) => (
    <>
      <div className="flex flex-col gap-gutter-md min-h-0 overflow-y-auto pr-0.5">
        <div
          className={`flex items-center ${
            isCompact ? 'justify-center' : 'justify-between'
          } gap-gutter-xs px-gutter-xs py-gutter-xs shrink-0`}
        >
          {!isCompact && (
            <Link to="/" onClick={onNavigate} className="flex items-center min-w-0">
              <img src={LOGO_URL} alt="Kilajo" className="h-9 w-auto object-contain" />
            </Link>
          )}
          <button
            type="button"
            onClick={() => {
              if (mobileOpen) {
                setMobileOpen(false);
              } else {
                setCollapsed((prev) => !prev);
              }
            }}
            aria-label={mobileOpen ? 'Close sidebar' : isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!isCompact}
            title={mobileOpen ? 'Close sidebar' : isCompact ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary transition-colors"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              {mobileOpen ? 'close' : isCompact ? 'chevron_right' : 'chevron_left'}
            </span>
          </button>
        </div>

        <nav aria-label="Workspace navigation" className="flex flex-col gap-3">
          {NAV_GROUPS.map((section) => (
            <div key={section.group} className="flex flex-col gap-1">
              {!isCompact && (
                <span className="px-gutter-md text-[10px] font-label uppercase tracking-wider text-light-on-surface-variant">
                  {section.group}
                </span>
              )}
              {section.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={onNavigate}
                  title={isCompact ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex items-center ${
                      isCompact ? 'justify-center px-gutter-sm' : 'justify-between px-gutter-md'
                    } py-2 rounded-xl font-label text-label-lg transition-all duration-state-change ease-state-change ${
                      isActive
                        ? 'bg-gradient-to-r from-[#1E6BF1] to-[#0D8BFF] text-white shadow-md shadow-blue-500/25'
                        : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      <span className={`flex items-center ${isCompact ? 'justify-center' : 'gap-gutter-sm min-w-0'}`}>
                        <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">
                          {item.icon}
                        </span>
                        {!isCompact && <span className="truncate">{item.label}</span>}
                      </span>
                      {!isCompact && item.to === '/journal' && trades.length > 0 && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                            isActive ? 'bg-white/25 text-white' : 'bg-light-surface-container text-light-primary'
                          }`}
                        >
                          {trades.length}
                        </span>
                      )}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      </div>

      <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant shrink-0">
        {user ? (
          <div
            className={`p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center ${
              isCompact ? 'flex-col justify-center gap-gutter-xs' : 'justify-between gap-gutter-sm'
            }`}
          >
            <div className={`flex items-center ${isCompact ? 'justify-center' : 'gap-gutter-sm min-w-0'}`}>
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  title={isCompact ? `${user.name} (${user.email})` : undefined}
                  className="w-8 h-8 rounded-full shrink-0 object-cover"
                />
              ) : (
                <span
                  title={isCompact ? `${user.name} (${user.email})` : undefined}
                  className="w-8 h-8 rounded-full bg-light-primary text-light-on-primary flex items-center justify-center font-label text-label-sm shrink-0"
                >
                  {user.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              {!isCompact && (
                <div className="flex flex-col min-w-0">
                  <span className="font-label text-label-sm text-light-on-surface truncate">{user.name}</span>
                  <span className="font-body text-[11px] text-light-on-surface-variant truncate">{user.email}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                signOut();
                onNavigate?.();
                navigate('/signin');
              }}
              aria-label="Sign out"
              title="Sign out"
              className="text-light-on-surface-variant hover:text-light-error shrink-0"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">logout</span>
            </button>
          </div>
        ) : (
          <Link
            to="/signin"
            onClick={onNavigate}
            title={isCompact ? 'Sign in with Google' : undefined}
            className={`p-gutter-sm rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center ${
              isCompact ? '' : 'gap-gutter-xs'
            } font-label text-label-sm text-light-primary hover:bg-light-surface-container`}
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">login</span>
            {!isCompact && <span>Sign in with Google</span>}
          </Link>
        )}

        <div
          title={
            activeAccount
              ? `${activeAccount.label} • #${activeAccount.account_number}`
              : 'No MT5 account linked yet'
          }
          className={`${
            isCompact ? 'p-gutter-sm items-center' : 'p-gutter-sm px-gutter-md'
          } rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-0.5`}
        >
          <div className={`flex items-center ${isCompact ? 'justify-center' : 'justify-between'}`}>
            {!isCompact && (
              <span className="font-label text-label-sm text-light-on-surface truncate">
                {activeAccount ? activeAccount.label : 'No MT5 Account'}
              </span>
            )}
            <span
              role="status"
              aria-label={apiOnline ? 'API Connected' : 'API Offline'}
              className={`inline-block w-2.5 h-2.5 rounded-full shrink-0 ${
                activeAccount?.status === 'connected' ? 'bg-success' : apiOnline ? 'bg-warning' : 'bg-light-outline'
              }`}
            />
          </div>
          {!isCompact && (
            <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
              {activeAccount ? `#${activeAccount.account_number} • ${activeAccount.broker_name}` : 'Connect in Integrations'}
            </span>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-light-surface text-light-on-surface">
      {/* Shared App Sidebar (Desktop) */}
      <aside
        className={`${
          collapsed ? 'w-20 p-gutter-sm' : 'w-64 p-gutter-md'
        } shrink-0 min-h-screen bg-light-surface-container-lowest border-r border-light-outline-variant hidden lg:flex flex-col justify-between sticky top-0 h-screen transition-[width,padding] duration-200 ease-in-out`}
      >
        {renderSidebarBody(collapsed)}
      </aside>

      {/* Mobile / Tablet Slide-over Sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full bg-light-surface-container-lowest border-r border-light-outline-variant p-gutter-md flex flex-col justify-between overflow-y-auto">
            {renderSidebarBody(false, () => setMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Shell */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0 overflow-x-clip">
        <header className="sticky top-0 z-30 h-16 bg-light-surface-container-lowest/90 dark:bg-[#0F1A30]/95 backdrop-blur-md border-b border-light-outline-variant dark:border-[#27375A] px-gutter-md md:px-gutter-lg flex items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden w-9 h-9 rounded-xl flex items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">menu</span>
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-expanded={!collapsed}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden lg:inline-flex w-9 h-9 rounded-xl items-center justify-center text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-primary shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {collapsed ? 'menu_open' : 'menu'}
              </span>
            </button>
            <div className="flex flex-col min-w-0">
              <h1 className="font-headline text-title-lg md:text-headline-md text-light-on-surface truncate leading-tight">
                {title}
              </h1>
              <span className="hidden sm:block font-body text-[11px] text-light-on-surface-variant leading-none">
                {subtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm">
            {(() => {
              const h = nowUtc.getUTCHours();
              const m = String(nowUtc.getUTCMinutes()).padStart(2, '0');
              const s = String(nowUtc.getUTCSeconds()).padStart(2, '0');
              const hh = String(h).padStart(2, '0');
              let sessLabel = 'Asian';
              let dotCls = 'bg-warning';
              if (h >= 12 && h < 16) {
                sessLabel = 'LDN / NY Overlap';
                dotCls = 'bg-success';
              } else if (h >= 7 && h < 12) {
                sessLabel = 'London';
                dotCls = 'bg-[#1D6FF2]';
              } else if (h >= 16 && h < 21) {
                sessLabel = 'New York';
                dotCls = 'bg-success';
              }
              return (
                <span
                  title="Active Forex trading session (UTC)"
                  className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-mono text-[11px] text-light-on-surface tabular-nums"
                >
                  <span className={`w-2 h-2 rounded-full ${dotCls}`} />
                  <span className="font-semibold">{sessLabel}</span>
                  <span className="text-light-on-surface-variant">{hh}:{m}:{s} UTC</span>
                </span>
              );
            })()}
            {accounts.length > 0 && (
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                aria-label="Filter workspace by trading account"
                className="hidden md:block rounded-full px-3 py-1.5 text-[12px] border-light-outline-variant bg-light-surface-container-low font-label text-light-on-surface"
              >
                <option value="ALL">All Accounts ({accounts.length})</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} (#{a.account_number})
                  </option>
                ))}
              </select>
            )}

            <span className="hidden sm:inline-flex items-center gap-1.5 px-gutter-md py-1.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-mono text-mono-sm text-light-on-surface tabular-nums">
              <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">balance</span>
              <span>Equity:</span>
              <span className="font-semibold text-success">
                ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
              className="w-9 h-9 rounded-full border border-light-outline-variant bg-light-surface-container-low flex items-center justify-center text-light-on-surface hover:text-light-primary transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {theme === 'light' ? 'dark_mode' : 'light_mode'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSync}
              className="inline-flex items-center justify-center gap-gutter-xs px-3 sm:px-gutter-md py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container"
            >
              <span
                className={`material-symbols-outlined text-title-md ${syncing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              >
                sync
              </span>
              <span className="hidden sm:inline">{syncing ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </header>

        {/* Mobile/Tablet Account Switcher & Equity Strip */}
        {(accounts.length > 0 || totalEquity > 0) && (
          <div className="md:hidden px-gutter-md py-2 bg-light-surface-container-lowest/70 dark:bg-[#0F1A30]/80 border-b border-light-outline-variant flex items-center justify-between gap-2">
            {accounts.length > 0 ? (
              <select
                value={selectedAccountId}
                onChange={(e) => setSelectedAccountId(e.target.value)}
                aria-label="Filter workspace by trading account"
                className="flex-1 min-w-0 rounded-full px-3 py-1 text-[12px] border-light-outline-variant bg-light-surface-container-low font-label text-light-on-surface truncate"
              >
                <option value="ALL">All Accounts ({accounts.length})</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} (#{a.account_number})
                  </option>
                ))}
              </select>
            ) : (
              <span />
            )}
            <span className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-mono text-[11px] text-success font-semibold shrink-0 tabular-nums">
              ${totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
        )}

        <main className="flex-1 p-gutter-md md:p-gutter-lg lg:p-gutter-xl max-w-7xl w-full mx-auto flex flex-col gap-gutter-lg">
          {children}
        </main>

        <footer className="px-gutter-lg py-gutter-md border-t border-light-outline-variant bg-light-surface-container-lowest flex flex-col sm:flex-row items-center justify-between gap-gutter-xs">
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Kilajo Precision Ledger • Trade. Journal. Improve.
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            {apiOnline ? 'Backend API Connected' : 'Offline Mode — Start server with npm run server'}
          </span>
        </footer>
      </div>

      {/* Mobile & Tablet Bottom Navigation */}
      <nav
        aria-label="Mobile workspace navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-light-surface-container-lowest border-t border-light-outline-variant grid grid-cols-6 items-center px-gutter-xs"
      >
        {MOBILE_QUICK_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-gutter-xs ${
                isActive ? 'text-light-primary' : 'text-light-on-surface-variant'
              }`
            }
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{item.icon}</span>
            <span className="font-label text-[11px] truncate max-w-[64px]">{item.label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center justify-center gap-gutter-xs text-light-on-surface-variant"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">apps</span>
          <span className="font-label text-[11px]">More</span>
        </button>
      </nav>
    </div>
  );
};
