import React, { useState } from 'react';
import { Link } from 'react-router-dom';

type PreviewTab = 'journal' | 'analytics' | 'prop' | 'playbook';

const LOGO_URL = '/kilajo-logo.png';

export const LandingWebsite: React.FC = () => {
  const [activeTab, setActiveTab] = useState<PreviewTab>('journal');
  const [balance, setBalance] = useState(25000);
  const [riskPct, setRiskPct] = useState(1.0);
  const [pips, setPips] = useState(20);

  const riskAmount = Math.max(0, balance) * (Math.max(0, riskPct) / 100);
  const lots = riskAmount / (Math.max(0.1, pips) * 10);

  return (
      <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body antialiased overflow-x-hidden">
        {/* Sticky Site Header */}
        <header className="sticky top-0 z-40 bg-light-surface-container-lowest border-b border-light-outline-variant">
          <div className="max-w-7xl mx-auto px-gutter-md lg:px-page-margin h-16 flex items-center justify-between gap-gutter-lg">
            <Link to="/" className="flex items-center gap-gutter-sm shrink-0">
              <img src={LOGO_URL} alt="Kilajo — Trade, Journal, Improve" className="h-10 w-auto object-contain" />
            </Link>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-gutter-lg">
              <a href="#features" className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change ease-state-change">
                Features
              </a>
              <a href="#calculator" className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change ease-state-change">
                Risk Calculator
              </a>
              <a href="#prop-tracker" className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change ease-state-change">
                Prop Tracker
              </a>
              <a href="#audience" className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change ease-state-change">
                Traders
              </a>
              <a href="#pricing" className="font-label text-label-lg text-light-on-surface-variant hover:text-light-primary transition-colors duration-state-change ease-state-change">
                Pricing
              </a>
            </nav>

            <div className="flex items-center gap-gutter-sm shrink-0">
              <a
                href="#workspace-preview"
                className="hidden sm:inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low"
              >
                Live Preview
              </a>
              <Link
                to="/signin"
                className="inline-flex items-center justify-center gap-gutter-sm px-3.5 py-1.5 sm:px-gutter-lg sm:py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-sm sm:text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container"
              >
                Start Free Journal
              </Link>
            </div>
          </div>
        </header>

        <main className="flex-1">
          {/* Hero Section */}
          <section className="bg-light-surface-container-lowest border-b border-light-outline-variant">
            <div className="max-w-7xl mx-auto px-gutter-md lg:px-page-margin py-section-sm lg:py-section-lg flex flex-col gap-gutter-xl">
              <div className="max-w-3xl mx-auto text-center flex flex-col items-center gap-gutter-md">
                <div className="inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full bg-light-surface-container-low border border-light-outline-variant">
                  <span role="status" aria-label="Live MT4 and MT5 Sync" className="inline-block w-2 h-2 rounded-full bg-success" />
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Built for MT4, MT5, cTrader &amp; Prop Firm Accounts
                  </span>
                </div>

                <h1 className="font-display text-display-lg-mobile lg:text-display-lg text-light-on-surface text-balance">
                  Turn every forex trade into a repeatable edge.
                </h1>

                <p className="font-body text-body-lg text-light-on-surface-variant max-w-prose text-pretty">
                  Kilajo unifies automated trade journaling, R-multiple analytics, psychology tagging, and real-time prop firm drawdown protection in one disciplined workspace.
                </p>

                <div className="flex flex-wrap items-center justify-center gap-gutter-md pt-gutter-xs">
                  <Link
                    to="/connect"
                    className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-primary-container"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">sync</span>
                    <span>Connect MT4 / MT5 Free</span>
                  </Link>
                  <a
                    href="#calculator"
                    className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-surface-container-low"
                  >
                    Try Risk Calculator
                  </a>
                </div>
              </div>

              {/* Interactive Kilajo Workspace Preview */}
              <div id="workspace-preview" className="rounded-lg border border-light-outline-variant bg-light-surface p-gutter-md lg:p-gutter-lg shadow-[0_12px_32px_rgba(11,28,48,0.08)]">
                <div className="flex flex-wrap items-center justify-between gap-gutter-md pb-gutter-md border-b border-light-outline-variant mb-gutter-md">
                  <div className="flex items-center gap-gutter-sm">
                    <span className="font-title text-title-md text-light-on-surface">
                      Kilajo Desk — Account #482910 (FTMO $100K)
                    </span>
                    <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                      MT5 Auto-Synced
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    Session: London / NY Overlap
                  </span>
                </div>

                <div className="flex flex-col gap-gutter-md">
                  <div
                    role="tablist"
                    aria-label="Kilajo workspace preview views"
                    className="inline-flex flex-wrap items-center gap-gutter-xs p-gutter-xs rounded bg-light-surface-container-low border border-light-outline-variant w-fit"
                  >
                    {(
                      [
                        { id: 'journal', icon: 'table_rows', label: 'Trade Journal' },
                        { id: 'analytics', icon: 'show_chart', label: 'Analytics & Equity' },
                        { id: 'prop', icon: 'shield', label: 'Prop Firm Guard' },
                        { id: 'playbook', icon: 'psychology', label: 'Playbook & Mindset' },
                      ] as const
                    ).map((t) => {
                      const selected = activeTab === t.id;
                      return (
                        <button
                          key={t.id}
                          role="tab"
                          type="button"
                          aria-selected={selected}
                          onClick={() => setActiveTab(t.id)}
                          className={`inline-flex items-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-sm font-label text-label-lg transition-colors duration-state-change ease-state-change ${selected
                            ? 'bg-light-surface-container-lowest text-light-primary border border-light-outline-variant'
                            : 'text-light-on-surface-variant hover:text-light-on-surface'
                            }`}
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            {t.icon}
                          </span>
                          <span>{t.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {activeTab === 'journal' && (
                    <div className="flex flex-col gap-gutter-md">
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-md">
                        {[
                          { label: 'NET P&L (30D)', val: '+$6,840.50', cls: 'text-success' },
                          { label: 'WIN RATE', val: '64.2%', cls: 'text-light-on-surface' },
                          { label: 'PROFIT FACTOR', val: '2.41', cls: 'text-light-on-surface' },
                          { label: 'RULE ADHERENCE', val: '92%', cls: 'text-light-primary' },
                        ].map((kpi) => (
                          <div key={kpi.label} className="p-gutter-md rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-xs">
                            <span className="font-label text-label-sm text-light-on-surface-variant">{kpi.label}</span>
                            <span className={`font-mono text-mono-lg tabular-nums ${kpi.cls}`}>{kpi.val}</span>
                          </div>
                        ))}
                      </div>

                      <div className="w-full overflow-x-auto rounded-md border border-light-outline-variant bg-light-surface-container-lowest">
                        <table className="w-full text-left border-collapse">
                          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                            <tr>
                              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
                              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Direction</th>
                              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Setup &amp; Mindset</th>
                              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Lots</th>
                              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">R-Multiple</th>
                              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-light-outline-variant">
                            {[
                              { pair: 'EUR/USD', side: 'LONG', setup: 'London Open Sweep • Calm', lots: '2.50', r: '+2.65R', pnl: '+$2,650.00', win: true },
                              { pair: 'XAU/USD', side: 'SHORT', setup: 'NY Liquidity Grab • Patient', lots: '1.20', r: '+1.80R', pnl: '+$1,800.00', win: true },
                              { pair: 'GBP/JPY', side: 'LONG', setup: 'Pre-News Chase • FOMO', lots: '1.50', r: '-1.00R', pnl: '-$1,000.00', win: false },
                              { pair: 'USD/CAD', side: 'SHORT', setup: '4H Structure Break • Disciplined', lots: '3.00', r: '+3.39R', pnl: '+$3,390.50', win: true },
                            ].map((r, i) => (
                              <tr key={i} className="hover:bg-light-surface-container-low transition-colors">
                                <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums">{r.pair}</td>
                                <td className="px-gutter-md py-gutter-sm">
                                  <span className={`inline-flex items-center px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${r.side === 'LONG' ? 'bg-success-container text-on-success-container' : 'bg-light-error-container text-light-on-error-container'}`}>
                                    {r.side}
                                  </span>
                                </td>
                                <td className="px-gutter-md py-gutter-sm font-body text-body-sm text-light-on-surface-variant">{r.setup}</td>
                                <td className="px-gutter-md py-gutter-sm font-mono text-mono-md text-light-on-surface tabular-nums text-right">{r.lots}</td>
                                <td className={`px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums text-right ${r.win ? 'text-success' : 'text-light-error'}`}>{r.r}</td>
                                <td className={`px-gutter-md py-gutter-sm font-mono text-mono-md tabular-nums text-right ${r.win ? 'text-success' : 'text-light-error'}`}>{r.pnl}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {activeTab === 'analytics' && (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
                      <div className="lg:col-span-8 p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
                        <div className="flex items-center justify-between">
                          <div>
                            <h3 className="font-title text-title-lg text-light-on-surface">Cumulative Equity Curve</h3>
                            <p className="font-body text-body-sm text-light-on-surface-variant">42 logged trades • Expectancy +0.68R per trade</p>
                          </div>
                          <span className="font-mono text-mono-lg text-success tabular-nums">$106,840.50</span>
                        </div>
                        <svg viewBox="0 0 640 180" className="w-full h-44" role="img" aria-label="Equity curve rising from $100,000 to $106,840">
                          <defs>
                            <linearGradient id="landingCurveStroke" x1="0" y1="0" x2="1" y2="0">
                              <stop offset="0%" stopColor="#7D82F5" />
                              <stop offset="55%" stopColor="#4B4FE4" />
                              <stop offset="100%" stopColor="#3538B2" />
                            </linearGradient>
                            <linearGradient id="landingCurveFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#4B4FE4" stopOpacity="0.24" />
                              <stop offset="70%" stopColor="#7D82F5" stopOpacity="0.08" />
                              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                            </linearGradient>
                          </defs>
                          <line x1="0" y1="45" x2="640" y2="45" stroke="#E1E5F6" strokeDasharray="4 4" />
                          <line x1="0" y1="90" x2="640" y2="90" stroke="#E1E5F6" strokeDasharray="4 4" />
                          <line x1="0" y1="135" x2="640" y2="135" stroke="#E1E5F6" strokeDasharray="4 4" />
                          <polygon
                            fill="url(#landingCurveFill)"
                            points="12,150 68,136 124,142 180,115 236,120 292,88 348,96 404,68 460,74 516,44 572,50 628,22 628,165 12,165"
                          />
                          <polyline fill="none" stroke="url(#landingCurveStroke)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" points="12,150 68,136 124,142 180,115 236,120 292,88 348,96 404,68 460,74 516,44 572,50 628,22" />
                          <circle cx="628" cy="22" r="6" fill="#4B4FE4" />
                          <circle cx="628" cy="22" r="11" fill="#4B4FE4" fillOpacity="0.18" />
                        </svg>
                      </div>
                      <div className="lg:col-span-4 p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
                        <h3 className="font-title text-title-lg text-light-on-surface">Top Pairs by Expectancy</h3>
                        <div className="flex flex-col gap-gutter-sm">
                          {[
                            { pair: 'EUR/USD', val: '+1.12R', win: true },
                            { pair: 'USD/CAD', val: '+0.94R', win: true },
                            { pair: 'XAU/USD', val: '+0.61R', win: true },
                            { pair: 'GBP/JPY', val: '-0.28R', win: false },
                          ].map((p) => (
                            <div key={p.pair} className="flex items-center justify-between py-gutter-xs border-b border-light-outline-variant last:border-b-0">
                              <span className="font-mono text-mono-md text-light-on-surface">{p.pair}</span>
                              <span className={`font-mono text-mono-md tabular-nums ${p.win ? 'text-success' : 'text-light-error'}`}>{p.val}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'prop' && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
                      <div className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-label text-label-lg">Profit Target (Phase 1)</span>
                          <span className="font-mono text-mono-md text-success tabular-nums">68.4%</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden"><div className="h-full bg-success rounded-full w-2/3" /></div>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">$6,840.50 / $10,000.00</span>
                      </div>
                      <div className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-label text-label-lg">Daily Loss Buffer</span>
                          <span className="font-mono text-mono-md text-light-primary tabular-nums">Safe</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden"><div className="h-full bg-light-primary rounded-full w-1/5" /></div>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">$1,000.00 used / $5,000.00 max</span>
                      </div>
                      <div className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-label text-label-lg">Max Trailing Drawdown</span>
                          <span className="font-mono text-mono-md tabular-nums">14.2% used</span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden"><div className="h-full bg-warning rounded-full w-1/6" /></div>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">$1,420.00 / $10,000.00 limit</span>
                      </div>
                    </div>
                  )}

                  {activeTab === 'playbook' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                      <div className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between">
                          <h3 className="font-title text-title-md">London Open Liquidity Sweep</h3>
                          <span className="font-mono text-mono-md text-success tabular-nums">71.4% Win</span>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant">Checklist: Asia high/low swept, 15m displacement candle, 0.5%–1.0% fixed risk.</p>
                      </div>
                      <div className="p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
                        <div className="flex items-center justify-between">
                          <h3 className="font-title text-title-md">Mindset Leak: Pre-News Entries</h3>
                          <span className="font-mono text-mono-md text-light-error tabular-nums">-4.20R Cost</span>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant">Trades tagged "FOMO" within 15 minutes of CPI/NFP account for 68% of monthly losses.</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Core Companion Features */}
          <section id="features" className="py-section-sm lg:py-section-lg bg-light-surface">
            <div className="max-w-7xl mx-auto px-gutter-md lg:px-page-margin flex flex-col gap-gutter-xl">
              <div className="max-w-2xl flex flex-col gap-gutter-sm">
                <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
                  Every tool needed after you close the chart.
                </h2>
                <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">
                  Stop pasting screenshots into scattered spreadsheets. Kilajo connects execution data with setup rules, risk math, and prop firm limits.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
                <article className="lg:col-span-7 p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-lg">
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm text-light-primary">
                      <span className="material-symbols-outlined text-headline-md" aria-hidden="true">sync_alt</span>
                      <h3 className="font-headline text-headline-md text-light-on-surface">MT4 &amp; MT5 Auto-Sync with Trade Replay</h3>
                    </div>
                    <p className="font-body text-body-md text-light-on-surface-variant max-w-prose">
                      Connect your broker via read-only investor password or CSV import. Kilajo reconstructs every entry, partial take-profit, stop-loss adjustment, and commission automatically—then lets you replay the price action candle by candle.
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-gutter-md pt-gutter-md border-t border-light-outline-variant">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-mono text-mono-lg text-light-primary tabular-nums">&lt; 3s</span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">Sync latency</span>
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">M1–D1</span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">Replay timeframes</span>
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">100%</span>
                      <span className="font-body text-body-sm text-light-on-surface-variant">Swap &amp; fee accuracy</span>
                    </div>
                  </div>
                </article>

                <article className="lg:col-span-5 p-gutter-xl rounded-lg bg-light-surface-container-low border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm text-light-primary">
                      <span className="material-symbols-outlined text-headline-md" aria-hidden="true">psychology</span>
                      <h3 className="font-headline text-headline-md text-light-on-surface">Playbook &amp; Mindset Log</h3>
                    </div>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Define entry rules for each setup and tag your emotional state before clicking buy or sell. Spot exactly how much FOMO or revenge trading costs your account.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-gutter-xs">
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm">London Breakout</span>
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm">NY Continuation</span>
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-success-container font-label text-label-sm text-on-success-container">Disciplined +18.4R</span>
                    <span className="px-gutter-sm py-gutter-xs rounded-full bg-light-error-container font-label text-label-sm text-light-on-error-container">Revenge -6.5R</span>
                  </div>
                </article>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
                <article id="calculator" className="lg:col-span-6 p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-lg">
                  <div className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center gap-gutter-sm text-light-primary">
                      <span className="material-symbols-outlined text-headline-md" aria-hidden="true">calculate</span>
                      <h3 className="font-headline text-headline-md text-light-on-surface">Forex Position Size &amp; Risk Calculator</h3>
                    </div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">Test your exact lot size before entering the market.</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">Account ($)</span>
                      <input
                        type="number"
                        value={balance}
                        min={100}
                        step={500}
                        onChange={(e) => setBalance(parseFloat(e.target.value) || 0)}
                        className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">Risk (%)</span>
                      <input
                        type="number"
                        value={riskPct}
                        min={0.1}
                        max={10}
                        step={0.25}
                        onChange={(e) => setRiskPct(parseFloat(e.target.value) || 0)}
                        className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                      />
                    </label>
                    <label className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">Stop Loss (Pips)</span>
                      <input
                        type="number"
                        value={pips}
                        min={1}
                        step={1}
                        onChange={(e) => setPips(parseFloat(e.target.value) || 1)}
                        className="rounded border-light-outline-variant bg-light-surface font-mono text-mono-md text-light-on-surface tabular-nums focus:border-light-primary focus:ring-light-primary"
                      />
                    </label>
                  </div>

                  <div className="p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant grid grid-cols-2 gap-gutter-md">
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">RISK AMOUNT</span>
                      <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">
                        ${riskAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex flex-col gap-gutter-xs">
                      <span className="font-label text-label-sm text-light-on-surface-variant">RECOMMENDED LOT SIZE</span>
                      <span className="font-mono text-mono-lg text-success tabular-nums">{lots.toFixed(2)} Lots</span>
                    </div>
                  </div>
                </article>

                <article id="prop-tracker" className="lg:col-span-6 p-gutter-xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-lg">
                  <div className="flex flex-col gap-gutter-sm">
                    <div className="flex items-center gap-gutter-sm text-light-primary">
                      <span className="material-symbols-outlined text-headline-md" aria-hidden="true">shield</span>
                      <h3 className="font-headline text-headline-md text-light-on-surface">Prop Firm Drawdown Tracker</h3>
                    </div>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Built-in rules for FTMO, Funding Pips, and 5%ers. Monitor your daily loss threshold, trailing drawdown, and minimum trading days across every funded challenge.
                    </p>
                  </div>

                  <div className="flex flex-col gap-gutter-md p-gutter-md rounded-md bg-light-surface-container-low border border-light-outline-variant">
                    <div className="flex items-center justify-between">
                      <span className="font-title text-title-md text-light-on-surface">Daily Loss Guard (5% Max)</span>
                      <span className="inline-flex items-center px-gutter-sm py-gutter-xs rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                        20% Used Today
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-light-surface-container-lowest border border-light-outline-variant overflow-hidden">
                      <div className="h-full bg-light-primary rounded-full w-1/5" />
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">Remaining Today: $4,000.00</span>
                      <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">Max Trades Left: 4 @ 1%</span>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </section>

          {/* Target Trader Segments */}
          <section id="audience" className="py-section-sm lg:py-section-lg bg-light-surface-container-lowest border-y border-light-outline-variant">
            <div className="max-w-7xl mx-auto px-gutter-md lg:px-page-margin flex flex-col gap-gutter-xl">
              <div className="max-w-2xl flex flex-col gap-gutter-sm">
                <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
                  Built for every stage of your trading career.
                </h2>
                <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">
                  Whether you are passing your first evaluation or scaling a six-figure funded portfolio, Kilajo adapts to your workflow.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
                {[
                  { icon: 'candlestick_chart', title: 'Retail Day & Swing Traders', desc: 'Isolate which pairs, sessions (London, New York, Tokyo), and holding times produce your highest expectancy.' },
                  { icon: 'verified_user', title: 'Prop Firm & Funded Traders', desc: 'Protect funded accounts with automated daily loss alerts, trailing drawdown tracking, and payout-ready performance reports.' },
                  { icon: 'school', title: 'Developing Traders', desc: 'Use pre-trade checklists, the built-in lot size calculator, and emotion tags to eliminate over-leveraging early.' },
                ].map((s) => (
                  <article key={s.title} className="h-full p-gutter-lg rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
                    <span className="material-symbols-outlined text-headline-md text-light-primary" aria-hidden="true">{s.icon}</span>
                    <h3 className="font-title text-title-lg text-light-on-surface">{s.title}</h3>
                    <p className="font-body text-body-md text-light-on-surface-variant">{s.desc}</p>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* Pricing Section */}
          <section id="pricing" className="py-section-sm lg:py-section-lg bg-light-surface">
            <div className="max-w-5xl mx-auto px-gutter-md lg:px-page-margin flex flex-col gap-gutter-xl">
              <div className="text-center max-w-2xl mx-auto flex flex-col gap-gutter-sm">
                <h2 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface">
                  Simple, trader-first pricing.
                </h2>
                <p className="font-body text-body-lg text-light-on-surface-variant">
                  Start journaling with zero risk. Upgrade when you scale multiple accounts.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
                <article className="h-full p-gutter-xl rounded-lg bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-lg">
                  <div className="flex flex-col gap-gutter-md">
                    <div className="flex items-center justify-between">
                      <h3 className="font-title text-title-lg text-light-on-surface">Starter Journal</h3>
                      <span className="font-mono text-mono-lg text-light-on-surface tabular-nums">$0 / mo</span>
                    </div>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Everything a developing trader needs to log setups and build consistency.
                    </p>
                    <ul className="flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface">
                      <li className="flex items-center gap-gutter-sm"><span className="material-symbols-outlined text-success text-title-md" aria-hidden="true">check_circle</span><span>Up to 50 trades per month (CSV / Manual)</span></li>
                      <li className="flex items-center gap-gutter-sm"><span className="material-symbols-outlined text-success text-title-md" aria-hidden="true">check_circle</span><span>Position size &amp; R-multiple calculator</span></li>
                      <li className="flex items-center gap-gutter-sm"><span className="material-symbols-outlined text-success text-title-md" aria-hidden="true">check_circle</span><span>Basic win-rate &amp; pair analytics</span></li>
                    </ul>
                  </div>
                  <footer className="pt-gutter-md border-t border-light-outline-variant">
                    <Link to="/journal" className="w-full inline-flex items-center justify-center px-gutter-lg py-gutter-sm rounded border border-light-outline-variant bg-light-surface-container-lowest text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors">
                      Create Free Account
                    </Link>
                  </footer>
                </article>

                <article className="h-full p-gutter-xl rounded-lg bg-light-surface-container-lowest border-2 border-light-primary flex flex-col justify-between gap-gutter-lg">
                  <div className="flex flex-col gap-gutter-md">
                    <div className="flex items-center justify-between">
                      <h3 className="font-title text-title-lg text-light-primary">Funded Trader Pro</h3>
                      <span className="font-mono text-mono-lg text-light-primary tabular-nums">$19 / mo</span>
                    </div>
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Full automation for serious retail and prop firm traders managing live capital.
                    </p>
                    <ul className="flex flex-col gap-gutter-sm font-body text-body-md text-light-on-surface">
                      <li className="flex items-center gap-gutter-sm"><span className="material-symbols-outlined text-success text-title-md" aria-hidden="true">check_circle</span><span>Unlimited MT4, MT5 &amp; cTrader auto-sync</span></li>
                      <li className="flex items-center gap-gutter-sm"><span className="material-symbols-outlined text-success text-title-md" aria-hidden="true">check_circle</span><span>Prop firm drawdown &amp; daily loss guard</span></li>
                      <li className="flex items-center gap-gutter-sm"><span className="material-symbols-outlined text-success text-title-md" aria-hidden="true">check_circle</span><span>Candle-by-candle trade replay &amp; psychology insights</span></li>
                    </ul>
                  </div>
                  <footer className="pt-gutter-md border-t border-light-outline-variant">
                    <Link to="/journal" className="w-full inline-flex items-center justify-center px-gutter-lg py-gutter-sm rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors">
                      Start 14-Day Pro Trial
                    </Link>
                  </footer>
                </article>
              </div>
            </div>
          </section>
        </main>

        <footer className="bg-light-surface-container-lowest border-t border-light-outline-variant py-gutter-xl">
          <div className="max-w-7xl mx-auto px-gutter-md lg:px-page-margin flex flex-col sm:flex-row items-center justify-between gap-gutter-md">
            <div className="flex items-center gap-gutter-md">
              <img src={LOGO_URL} alt="Kilajo" className="h-8 w-auto object-contain" />
              <span className="font-body text-body-sm text-light-on-surface-variant">Trade. Journal. Improve.</span>
            </div>
            <div className="flex items-center gap-gutter-lg">
              <a href="#features" className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary">Features</a>
              <a href="#calculator" className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary">Risk Calculator</a>
              <a href="#pricing" className="font-body text-body-sm text-light-on-surface-variant hover:text-light-primary">Pricing</a>
              <span className="font-body text-body-sm text-light-on-surface-variant">© 2026 Kilajo</span>
            </div>
          </div>
        </footer>
      </div>
      );
};
