import React, { useEffect, useMemo, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { AnalyticsResponse, useTrading } from '../context/TradingContext';

type ReportRange = 'ALL' | '7D' | '30D' | '90D' | 'CUSTOM';

export const KilajoReports: React.FC = () => {
  const { analytics: defaultAnalytics, trades, accounts, userId, selectedAccountId, apiFetch } = useTrading();
  const [range, setRange] = useState<ReportRange>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [filteredAnalytics, setFilteredAnalytics] = useState<AnalyticsResponse | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  useEffect(() => {
    if (range === 'ALL') {
      setFilteredAnalytics(null);
      return;
    }
    let fromIso = '';
    let toIso = '';
    if (range === 'CUSTOM') {
      fromIso = fromDate ? `${fromDate}T00:00:00.000Z` : '';
      toIso = toDate ? `${toDate}T23:59:59.999Z` : '';
    } else {
      const days = range === '7D' ? 7 : range === '30D' ? 30 : 90;
      fromIso = new Date(Date.now() - days * 86400000).toISOString();
    }
    const params = new URLSearchParams({ accountId: selectedAccountId });
    if (fromIso) params.set('from', fromIso);
    if (toIso) params.set('to', toIso);

    apiFetch<AnalyticsResponse>(`/api/analytics?${params.toString()}`)
      .then((res) => setFilteredAnalytics(res))
      .catch(() => {});
  }, [range, fromDate, toDate, selectedAccountId, apiFetch]);

  const data = filteredAnalytics ?? defaultAnalytics;
  const s = data?.summary;
  const pairs = data?.byPair || [];
  const sessions = data?.bySession || [];
  const setups = data?.bySetup || [];
  const curve = data?.equityCurve || [];

  const filteredTrades = useMemo(() => {
    if (range === 'ALL') return trades;
    let fromMs = 0;
    let toMs = Infinity;
    if (range === 'CUSTOM') {
      if (fromDate) fromMs = new Date(`${fromDate}T00:00:00.000Z`).getTime();
      if (toDate) toMs = new Date(`${toDate}T23:59:59.999Z`).getTime();
    } else {
      const days = range === '7D' ? 7 : range === '30D' ? 30 : 90;
      fromMs = Date.now() - days * 86400000;
    }
    return trades.filter((t) => {
      const ts = new Date(t.closed_at || t.opened_at).getTime();
      return ts >= fromMs && ts <= toMs;
    });
  }, [trades, range, fromDate, toDate]);

  const activeAccountLabel = useMemo(() => {
    if (selectedAccountId === 'ALL') return `All Accounts (${accounts.length})`;
    const acc = accounts.find((a) => a.id === selectedAccountId);
    return acc ? `${acc.label} (#${acc.account_number})` : 'Selected Account';
  }, [accounts, selectedAccountId]);

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const res = await fetch(`/api/reports/export?accountId=${encodeURIComponent(selectedAccountId)}`, {
        headers: { 'X-User-Id': userId },
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kilajo-report-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingCsv(false);
    }
  };

  // Build SVG equity polyline for preview and PDF
  const equityPolyline = useMemo(() => {
    if (curve.length < 2) return null;
    const minEq = Math.min(...curve.map((p) => p.equity));
    const maxEq = Math.max(...curve.map((p) => p.equity));
    const span = Math.max(1, maxEq - minEq);
    const pts = curve.map((p, idx) => {
      const x = 16 + (idx / (curve.length - 1)) * 608;
      const y = 148 - ((p.equity - minEq) / span) * 124;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    return { polyline: pts.join(' '), minEq, maxEq };
  }, [curve]);

  // Measured facts vs suggestions strictly derived from real recorded history
  const topPair = pairs[0];
  const worstPair = pairs.length > 1 ? pairs[pairs.length - 1] : null;
  const bestSetup = setups[0];
  const topSession = sessions[0];

  const handleGeneratePdf = () => {
    const win = window.open('', '_blank', 'width=1024,height=800');
    if (!win) {
      window.print();
      return;
    }

    const esc = (v: unknown) =>
      String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');

    const netPnlStr = `${(s?.netPnl ?? 0) >= 0 ? '+' : '-'}$${Math.abs(s?.netPnl ?? 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

    const rangeText =
      range === 'ALL'
        ? 'All Time'
        : range === 'CUSTOM'
        ? `${fromDate || 'Start'} to ${toDate || 'Present'}`
        : `Last ${range}`;

    const tradeRowsHtml = filteredTrades
      .slice(0, 60)
      .map(
        (t) => `
      <tr>
        <td>${esc((t.closed_at || t.opened_at).slice(0, 10))}</td>
        <td><strong>${esc(t.symbol)}</strong></td>
        <td><span class="badge ${t.direction === 'LONG' ? 'badge-win' : 'badge-loss'}">${esc(t.direction)}</span></td>
        <td>${esc(t.volume)}</td>
        <td>${esc(t.entry_price)}</td>
        <td>${esc(t.exit_price ?? 'Open')}</td>
        <td>${esc(t.setup_name || '—')}</td>
        <td class="num ${t.r_multiple >= 0 ? 'pos' : 'neg'}">${t.r_multiple >= 0 ? '+' : ''}${Number(t.r_multiple || 0).toFixed(2)}R</td>
        <td class="num ${t.net_pnl >= 0 ? 'pos' : 'neg'}">${t.net_pnl >= 0 ? '+' : '-'}$${Math.abs(t.net_pnl).toFixed(2)}</td>
      </tr>`
      )
      .join('');

    const pairRowsHtml = pairs
      .map(
        (p) => `
      <tr>
        <td><strong>${esc(p.key)}</strong></td>
        <td class="num">${p.trades}</td>
        <td class="num">${p.winRate}%</td>
        <td class="num ${p.expectancyR >= 0 ? 'pos' : 'neg'}">${p.expectancyR >= 0 ? '+' : ''}${p.expectancyR}R</td>
        <td class="num ${p.netPnl >= 0 ? 'pos' : 'neg'}">${p.netPnl >= 0 ? '+' : '-'}$${Math.abs(p.netPnl).toFixed(2)}</td>
      </tr>`
      )
      .join('');

    const svgBlock = equityPolyline
      ? `<svg viewBox="0 0 640 165" style="width:100%;height:150px;display:block">
          <defs>
            <linearGradient id="pdfFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#1D6FF2" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="#1D6FF2" stop-opacity="0"/>
            </linearGradient>
          </defs>
          <line x1="16" y1="24" x2="624" y2="24" stroke="#E2E8F0" stroke-dasharray="4 4"/>
          <line x1="16" y1="86" x2="624" y2="86" stroke="#E2E8F0" stroke-dasharray="4 4"/>
          <line x1="16" y1="148" x2="624" y2="148" stroke="#E2E8F0" stroke-dasharray="4 4"/>
          <polygon fill="url(#pdfFill)" points="${equityPolyline.polyline} 624,154 16,154"/>
          <polyline fill="none" stroke="#1D6FF2" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${equityPolyline.polyline}"/>
        </svg>`
      : '<p style="color:#64748B;font-size:12px">Not enough closed trades to plot equity curve.</p>';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>KILAJO Performance Report — ${esc(activeAccountLabel)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #0B1C30;
      margin: 0;
      padding: 24px;
      background: #FFFFFF;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #002664;
      padding-bottom: 14px;
      margin-bottom: 18px;
    }
    .brand { font-size: 22px; font-weight: 800; color: #002664; letter-spacing: -0.5px; }
    .sub { font-size: 12px; color: #434651; margin-top: 2px; }
    .meta { text-align: right; font-size: 11px; color: #434651; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 18px;
    }
    .kpi {
      border: 1px solid #DCE7F7;
      background: #F8FAFF;
      border-radius: 10px;
      padding: 10px 12px;
    }
    .kpi-label { font-size: 10px; font-weight: 700; color: #64748B; text-transform: uppercase; }
    .kpi-val { font-size: 18px; font-weight: 700; margin-top: 4px; font-family: ui-monospace, monospace; }
    .kpi-sub { font-size: 10px; color: #64748B; margin-top: 2px; }
    .card {
      border: 1px solid #DCE7F7;
      border-radius: 10px;
      padding: 14px;
      margin-bottom: 16px;
      page-break-inside: avoid;
    }
    h2 { font-size: 14px; margin: 0 0 10px; color: #002664; }
    .two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-bottom: 16px; }
    ul { margin: 0; padding-left: 18px; font-size: 12px; line-height: 1.6; color: #334155; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th {
      text-align: left;
      padding: 7px 8px;
      background: #EFF4FF;
      color: #434651;
      font-size: 10px;
      text-transform: uppercase;
      border-bottom: 1px solid #DCE7F7;
    }
    td { padding: 6px 8px; border-bottom: 1px solid #EEF2F8; }
    .num { text-align: right; font-family: ui-monospace, monospace; }
    .pos { color: #006D30; font-weight: 600; }
    .neg { color: #BF0715; font-weight: 600; }
    .badge { padding: 2px 7px; border-radius: 999px; font-size: 9px; font-weight: 700; }
    .badge-win { background: #C5FFC9; color: #003916; }
    .badge-loss { background: #FFDAD6; color: #93000B; }
    .footer { margin-top: 20px; text-align: center; font-size: 10px; color: #64748B; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">KILAJO Precision Ledger</div>
      <div class="sub">Quantitative Trading Performance Report • ${esc(activeAccountLabel)}</div>
    </div>
    <div class="meta">
      <div><strong>Period:</strong> ${esc(rangeText)}</div>
      <div><strong>Generated:</strong> ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="kpi-label">Net P&amp;L</div>
      <div class="kpi-val ${(s?.netPnl ?? 0) >= 0 ? 'pos' : 'neg'}">${netPnlStr}</div>
      <div class="kpi-sub">Return ${(s?.returnPct ?? 0) >= 0 ? '+' : ''}${s?.returnPct ?? 0}%</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Win Rate &amp; PF</div>
      <div class="kpi-val">${s?.winRate ?? 0}% / ${s?.profitFactor ?? 0}</div>
      <div class="kpi-sub">${s?.winningTrades ?? 0}W • ${s?.losingTrades ?? 0}L • ${s?.breakEvenTrades ?? 0}BE</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Expectancy &amp; SQN</div>
      <div class="kpi-val">${(s?.expectancyDollar ?? 0) >= 0 ? '+' : '-'}$${Math.abs(s?.expectancyDollar ?? 0)}</div>
      <div class="kpi-sub">SQN ${s?.sqn ?? 0} • Sharpe ${s?.sharpeRatio ?? 0}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Max Drawdown</div>
      <div class="kpi-val neg">-${s?.maxDrawdownPct ?? 0}%</div>
      <div class="kpi-sub">-$${s?.maxDrawdownAmt ?? 0} • ${s?.totalTrades ?? 0} trades</div>
    </div>
  </div>

  <div class="card">
    <h2>Cumulative Equity Curve</h2>
    ${svgBlock}
  </div>

  <div class="two-col">
    <div class="card" style="margin-bottom:0">
      <h2>Measured Facts</h2>
      <ul>
        <li>Recorded ${s?.totalTrades ?? 0} closed trade(s) with ${s?.winRate ?? 0}% win rate and ${s?.profitFactor ?? 0} profit factor.</li>
        <li>Net P&amp;L is ${netPnlStr} with maximum drawdown of -${s?.maxDrawdownPct ?? 0}%.</li>
        ${topPair ? `<li>Top instrument: ${esc(topPair.key)} (${topPair.netPnl >= 0 ? '+' : '-'}$${Math.abs(topPair.netPnl).toFixed(2)} across ${topPair.trades} trades).</li>` : ''}
        ${bestSetup ? `<li>Top setup: ${esc(bestSetup.key)} (${bestSetup.winRate}% win rate).</li>` : ''}
      </ul>
    </div>
    <div class="card" style="margin-bottom:0">
      <h2>Performance by Currency Pair</h2>
      <table>
        <thead><tr><th>Pair</th><th class="num">Trades</th><th class="num">WR</th><th class="num">Exp</th><th class="num">Net P&amp;L</th></tr></thead>
        <tbody>${pairRowsHtml || '<tr><td colspan="5">No pair data</td></tr>'}</tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <h2>Execution Ledger (Latest ${Math.min(60, filteredTrades.length)} of ${filteredTrades.length})</h2>
    <table>
      <thead>
        <tr>
          <th>Date</th><th>Pair</th><th>Side</th><th>Lots</th><th>Entry</th><th>Exit</th><th>Setup</th><th class="num">R:R</th><th class="num">Net P&amp;L</th>
        </tr>
      </thead>
      <tbody>${tradeRowsHtml || '<tr><td colspan="9">No trades in period</td></tr>'}</tbody>
    </table>
  </div>

  <div class="footer">KILAJO Precision Ledger • Automated MT5 &amp; Strategy Analytics Report</div>
  <script>window.onload = function() { setTimeout(function() { window.print(); }, 250); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  return (
    <WorkspaceShell title="Reports & Insights" subtitle="Executive PDF Report Generator, CSV Export & Evidence-Based Insights">
      {/* Interactive Report Controls & Export Bar */}
      <div className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">Generate Performance Report</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Scope: <strong>{activeAccountLabel}</strong> • {s?.totalTrades ?? 0} closed trade(s) in selected period
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <button
              type="button"
              disabled={exportingCsv}
              onClick={() => void handleExportCsv()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">download</span>
              <span>{exportingCsv ? 'Exporting...' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              onClick={handleGeneratePdf}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-light-primary hover:bg-light-primary-container text-light-on-primary font-label text-label-sm shadow-sm transition-colors"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">picture_as_pdf</span>
              <span>Generate PDF Report</span>
            </button>
          </div>
        </div>

        {/* Date Scope Selector */}
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', '7D', '30D', '90D', 'CUSTOM'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={`px-3.5 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                  range === r
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {r === 'ALL' ? 'All Time' : r === 'CUSTOM' ? 'Custom Range' : `Last ${r}`}
              </button>
            ))}
          </div>
          {range === 'CUSTOM' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="Report start date"
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-sm"
              />
              <span className="text-light-on-surface-variant text-[12px]">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="Report end date"
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-sm"
              />
            </div>
          )}
        </div>
      </div>

      {/* Executive Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">NET P&amp;L</span>
            <p className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${(s?.netPnl ?? 0) >= 0 ? 'text-success' : 'text-light-error'}`}>
              {(s?.netPnl ?? 0) >= 0 ? '+' : '-'}${Math.abs(s?.netPnl ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Return {(s?.returnPct ?? 0) >= 0 ? '+' : ''}{s?.returnPct ?? 0}%
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-success-container text-success flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">payments</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">WIN RATE &amp; PF</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">
              {s?.winRate ?? 0}% <span className="text-[13px] font-semibold text-light-primary">• {s?.profitFactor ?? 0}</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {s?.winningTrades ?? 0}W / {s?.losingTrades ?? 0}L / {s?.breakEvenTrades ?? 0}BE
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">verified</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">EXPECTANCY / SQN</span>
            <p className="font-mono text-mono-lg font-bold text-light-primary tabular-nums mt-0.5">
              {(s?.expectancyDollar ?? 0) >= 0 ? '+' : '-'}${Math.abs(s?.expectancyDollar ?? 0)}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              SQN {s?.sqn ?? 0} • Sharpe {s?.sharpeRatio ?? 0}
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">insights</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">MAX DRAWDOWN</span>
            <p className="font-mono text-mono-lg font-bold text-light-error tabular-nums mt-0.5">-{s?.maxDrawdownPct ?? 0}%</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              -${s?.maxDrawdownAmt ?? 0} • Recovery {s?.recoveryFactor ?? 0}x
            </span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-error-container text-light-error flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">south_east</span>
          </span>
        </article>
      </div>

      {/* Measured Facts + Actionable Suggestions + Equity Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-6 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-success-container text-success flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">fact_check</span>
            </span>
            <h3 className="font-title text-title-md text-light-on-surface">Measured Facts (From Recorded Trades)</h3>
          </div>
          {s && s.totalTrades > 0 ? (
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant list-disc pl-5 mt-1">
              <li>Recorded {s.totalTrades} closed trade(s) with a {s.winRate}% win rate and {s.profitFactor} profit factor.</li>
              <li>Net P&amp;L is {s.netPnl >= 0 ? '+' : '-'}${Math.abs(s.netPnl).toFixed(2)} with maximum drawdown of -{s.maxDrawdownPct}%.</li>
              {topPair && <li>Top performing instrument: {topPair.key} ({topPair.netPnl >= 0 ? '+' : '-'}${Math.abs(topPair.netPnl).toFixed(2)} across {topPair.trades} trade(s)).</li>}
              {topSession && <li>Strongest session: {topSession.key} ({topSession.winRate}% win rate, {topSession.netPnl >= 0 ? '+' : '-'}${Math.abs(topSession.netPnl).toFixed(2)}).</li>}
              {bestSetup && <li>Top setup: {bestSetup.key} ({bestSetup.winRate}% win rate).</li>}
            </ul>
          ) : (
            <p className="font-body text-body-sm text-light-on-surface-variant">No closed trades recorded yet to measure.</p>
          )}
        </article>

        <article className="lg:col-span-6 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">tips_and_updates</span>
            </span>
            <h3 className="font-title text-title-md text-light-primary">Actionable Suggestions</h3>
          </div>
          {s && s.totalTrades > 0 ? (
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant list-disc pl-5 mt-1">
              {worstPair && worstPair.netPnl < 0 && (
                <li>Review execution rules on {worstPair.key} (currently -${Math.abs(worstPair.netPnl).toFixed(2)}). Consider reducing risk size until expectancy turns positive.</li>
              )}
              {s.currentLossStreak >= 2 && (
                <li>You have a {s.currentLossStreak}-trade loss streak. Step down risk by 50% until your next A+ setup wins.</li>
              )}
              {(s.avgLossHoldingMinutes ?? 0) > (s.avgWinHoldingMinutes ?? 0) && s.losingTrades > 0 && (
                <li>Average losing trade is held {s.avgLossHoldingMinutes}m vs {s.avgWinHoldingMinutes}m for winners. Tighten invalidation discipline.</li>
              )}
              <li>Continue tagging every MT5-imported trade with ICT/SMC setups and mindset reviews to sharpen setup expectancy.</li>
            </ul>
          ) : (
            <p className="font-body text-body-sm text-light-on-surface-variant">Log or sync trades to receive personalized suggestions.</p>
          )}
        </article>
      </div>

      {/* Report Breakdown Preview: Pairs & Sessions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-7 rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm overflow-hidden">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant">
            <h3 className="font-title text-title-md text-light-on-surface">Instrument Breakdown</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-lg py-2 font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Trades</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Win Rate</th>
                  <th className="px-gutter-lg py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {pairs.length === 0 ? (
                  <tr><td colSpan={4} className="px-gutter-lg py-6 text-center text-[12px] text-light-on-surface-variant">No pair data in range.</td></tr>
                ) : (
                  pairs.map((p) => (
                    <tr key={p.key}>
                      <td className="px-gutter-lg py-2.5 font-mono font-semibold text-light-on-surface">{p.key}</td>
                      <td className="px-gutter-md py-2.5 font-mono text-right">{p.trades}</td>
                      <td className="px-gutter-md py-2.5 font-mono text-right">{p.winRate}%</td>
                      <td className={`px-gutter-lg py-2.5 font-mono font-semibold text-right ${p.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                        {p.netPnl >= 0 ? '+' : '-'}${Math.abs(p.netPnl).toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>

        <article className="lg:col-span-5 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <h3 className="font-title text-title-md text-light-on-surface">Session &amp; Setup Summary</h3>
          <div className="flex flex-col gap-2">
            {sessions.map((ss) => (
              <div key={ss.key} className="flex items-center justify-between p-2.5 rounded-xl bg-light-surface-container-low text-[12px]">
                <span className="font-label text-light-on-surface">{ss.key} ({ss.trades} • {ss.winRate}% WR)</span>
                <span className={`font-mono font-semibold ${ss.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                  {ss.netPnl >= 0 ? '+' : '-'}${Math.abs(ss.netPnl).toFixed(2)}
                </span>
              </div>
            ))}
            {setups.slice(0, 4).map((st) => (
              <div key={st.key} className="flex items-center justify-between p-2.5 rounded-xl bg-light-surface-container-low text-[12px]">
                <span className="font-body text-light-on-surface-variant">Setup: <strong className="text-light-on-surface">{st.key}</strong> ({st.winRate}% WR)</span>
                <span className={`font-mono font-semibold ${st.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                  {st.netPnl >= 0 ? '+' : '-'}${Math.abs(st.netPnl).toFixed(2)}
                </span>
              </div>
            ))}
          </div>
        </article>
      </div>
    </WorkspaceShell>
  );
};
