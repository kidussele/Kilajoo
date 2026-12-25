import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { AnalyticsResponse, useTrading } from '../context/TradingContext';

type RangePreset = 'ALL' | '7D' | '30D' | '90D' | 'CUSTOM';

interface PropFirmRuleMetric {
  id: string;
  account_id: string | null;
  account_label: string;
  dailyLimitAmt: number;
  dailyLossUsedAmt: number;
  dailyLossUsedPct: number;
  maxDdLimitAmt: number;
  maxDdUsedAmt: number;
  maxDdUsedPct: number;
  computedStatus: string;
}

export const KilajoAnalytics: React.FC = () => {
  const { analytics: defaultAnalytics, accounts, trades, selectedAccountId, apiFetch } = useTrading();
  const [preset, setPreset] = useState<RangePreset>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>(selectedAccountId);
  const [pairFilter, setPairFilter] = useState<string>('ALL');
  const [sessionFilter, setSessionFilter] = useState<string>('ALL');
  const [setupFilter, setSetupFilter] = useState<string>('ALL');
  const [filteredAnalytics, setFilteredAnalytics] = useState<AnalyticsResponse | null>(null);
  const [propMetrics, setPropMetrics] = useState<PropFirmRuleMetric[]>([]);
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() };
  });
  const [chartMode, setChartMode] = useState<'equity' | 'drawdown'>('equity');
  const [stepView, setStepView] = useState<'cards' | 'table'>('table');
  const [stepPage, setStepPage] = useState(1);
  const [mcHoverStep, setMcHoverStep] = useState<number | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [qaInput, setQaInput] = useState('');
  const [qaBusy, setQaBusy] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaHistory, setQaHistory] = useState<Array<{ q: string; a: string }>>([]);

  const handleAskCoach = async (customQ?: string) => {
    const q = (customQ ?? qaInput).trim();
    if (!q || qaBusy) return;
    setQaBusy(true);
    setQaError(null);
    try {
      const res = await apiFetch<{ ok: boolean; answer: string }>('/api/analytics/ask', {
        method: 'POST',
        body: JSON.stringify({ question: q, accountId: accountFilter }),
      });
      setQaHistory((prev) => [{ q, a: res.answer }, ...prev]);
      if (!customQ) setQaInput('');
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Failed to reach AI Coach.');
    } finally {
      setQaBusy(false);
    }
  };
  const [cursorHover, setCursorHover] = useState<{
    x: number;
    y: number;
    equity: number;
    drawdownPct: number;
    stepIdx: number;
    label: string;
  } | null>(null);

  useEffect(() => {
    setAccountFilter(selectedAccountId);
  }, [selectedAccountId]);

  useEffect(() => {
    apiFetch<{ propFirms: PropFirmRuleMetric[] }>(
      `/api/prop-firms?accountId=${encodeURIComponent(accountFilter)}`
    )
      .then((res) => setPropMetrics(res.propFirms || []))
      .catch(() => {});
  }, [apiFetch, accountFilter, trades.length]);

  useEffect(() => {
    const isDefault =
      preset === 'ALL' &&
      accountFilter === selectedAccountId &&
      pairFilter === 'ALL' &&
      sessionFilter === 'ALL' &&
      setupFilter === 'ALL';
    if (isDefault) {
      setFilteredAnalytics(null);
      return;
    }

    let fromIso = '';
    let toIso = '';
    if (preset === 'CUSTOM') {
      fromIso = fromDate ? `${fromDate}T00:00:00.000Z` : '';
      toIso = toDate ? `${toDate}T23:59:59.999Z` : '';
    } else if (preset !== 'ALL') {
      const days = preset === '7D' ? 7 : preset === '30D' ? 30 : 90;
      fromIso = new Date(Date.now() - days * 86400000).toISOString();
    }

    const params = new URLSearchParams({ accountId: accountFilter });
    if (pairFilter !== 'ALL') params.set('symbol', pairFilter);
    if (sessionFilter !== 'ALL') params.set('session', sessionFilter);
    if (setupFilter !== 'ALL') params.set('setup', setupFilter);
    if (fromIso) params.set('from', fromIso);
    if (toIso) params.set('to', toIso);

    apiFetch<AnalyticsResponse>(`/api/analytics?${params.toString()}`)
      .then((res) => setFilteredAnalytics(res))
      .catch(() => {});
  }, [preset, fromDate, toDate, accountFilter, pairFilter, sessionFilter, setupFilter, selectedAccountId, apiFetch]);

  const filterOptions = useMemo(() => {
    const pairs = Array.from(new Set(trades.map((t) => t.symbol).filter(Boolean))).sort();
    const setups = Array.from(new Set(trades.map((t) => t.setup_name || 'Untagged'))).sort();
    return { pairs, setups };
  }, [trades]);

  // Performance by tag (combines setup_name, mindset, and explicit confluence/mistake tags)
  const tagPerf = useMemo(() => {
    const map = new Map<string, { trades: number; wins: number; netPnl: number; category: string }>();
    const activeTrades = trades.filter((t) => {
      if (accountFilter !== 'ALL' && t.account_id !== accountFilter) return false;
      if (pairFilter !== 'ALL' && t.symbol !== pairFilter) return false;
      if (sessionFilter !== 'ALL' && t.session !== sessionFilter) return false;
      if (setupFilter !== 'ALL' && (t.setup_name || 'Untagged') !== setupFilter) return false;
      return true;
    });

    const add = (label: string, category: string, pnl: number) => {
      if (!label) return;
      const key = `${category}:${label}`;
      const cur = map.get(key) || { trades: 0, wins: 0, netPnl: 0, category };
      cur.trades += 1;
      if (pnl > 0) cur.wins += 1;
      cur.netPnl += pnl;
      map.set(key, cur);
    };

    for (const t of activeTrades) {
      const pnl = Number(t.net_pnl || 0);
      if (t.setup_name) add(t.setup_name, 'Setup', pnl);
      if (t.mindset) add(t.mindset, 'Mindset', pnl);
      if (Array.isArray(t.tags)) {
        for (const tg of t.tags) add(tg.name, tg.category || 'Tag', pnl);
      }
    }

    return Array.from(map.entries())
      .map(([k, v]) => ({
        label: k.split(':').slice(1).join(':'),
        category: v.category,
        trades: v.trades,
        winRate: v.trades > 0 ? Math.round((v.wins / v.trades) * 100) : 0,
        netPnl: Number(v.netPnl.toFixed(2)),
      }))
      .sort((a, b) => b.netPnl - a.netPnl);
  }, [trades, accountFilter, pairFilter, sessionFilter, setupFilter]);

  const dailyCalendarMap = useMemo(() => {
    const map = new Map<string, { pnl: number; trades: number }>();
    for (const t of trades) {
      if (accountFilter !== 'ALL' && t.account_id !== accountFilter) continue;
      if (pairFilter !== 'ALL' && t.symbol !== pairFilter) continue;
      if (sessionFilter !== 'ALL' && t.session !== sessionFilter) continue;
      if (setupFilter !== 'ALL' && (t.setup_name || 'Untagged') !== setupFilter) continue;
      const d = (t.closed_at || t.opened_at || '').slice(0, 10);
      if (!d) continue;
      const cur = map.get(d) || { pnl: 0, trades: 0 };
      cur.pnl += Number(t.net_pnl || 0);
      cur.trades += 1;
      map.set(d, cur);
    }
    return map;
  }, [trades, accountFilter, pairFilter, sessionFilter, setupFilter]);

  const data = filteredAnalytics ?? defaultAnalytics;
  const s = data?.summary;
  const curve = data?.equityCurve || [];
  const byPair = data?.byPair || [];
  const bySession = data?.bySession || [];
  const byDirection = data?.byDirection || [];
  const byDay = data?.byDayOfWeek || [];
  const byHour = data?.byHour || [];
  const byMonth = data?.byMonth || [];
  const byDate = data?.byDate || [];
  const byHoldingBucket = data?.byHoldingBucket || [];
  const byMindset = data?.byMindset || [];
  const bySetup = data?.bySetup || [];
  const bySetupDetailed = data?.bySetupDetailed || [];
  const riskIntel = data?.riskIntelligence;
  const behavioral = data?.behavioral;
  const heatmap = data?.dayHourHeatmap;
  const ddPeriods = data?.drawdownPeriods || [];
  const monteCarlo = data?.monteCarlo;
  const aiInsights = data?.aiInsights || [];
  const byTimeframe = data?.byTimeframe || [];
  const rDist = data?.rDistribution || [];
  const steps = data?.stepProgression || [];
  const STEP_PAGE_SIZE = 10;
  const totalStepPages = Math.max(1, Math.ceil(steps.length / STEP_PAGE_SIZE));
  const safeStepPage = Math.min(stepPage, totalStepPages);
  const pagedSteps = steps.slice((safeStepPage - 1) * STEP_PAGE_SIZE, safeStepPage * STEP_PAGE_SIZE);
  const [wrHover, setWrHover] = useState<{ x: number; y: number; step: number; wr: number; date: string; symbol: string } | null>(null);

  // Build SVG coordinates for Equity or Drawdown curve
  const chartGeom = (() => {
    if (curve.length < 2) return null;
    if (chartMode === 'equity') {
      const minV = Math.min(...curve.map((p) => p.equity));
      const maxV = Math.max(...curve.map((p) => p.equity));
      const span = Math.max(1, maxV - minV);
      const pts = curve.map((p, idx) => {
        const x = 58 + (idx / (curve.length - 1)) * 566;
        const y = 170 - ((p.equity - minV) / span) * 140;
        return { x, y, point: p };
      });
      return {
        pts,
        polyline: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
        yLabels: [maxV, minV + span * 0.5, minV].map((v) => `$${v.toLocaleString('en-US', { maximumFractionDigits: 0 })}`),
      };
    }

    const maxDd = Math.max(1, ...curve.map((p) => p.drawdownPct));
    const pts = curve.map((p, idx) => {
      const x = 58 + (idx / (curve.length - 1)) * 566;
      const y = 30 + (p.drawdownPct / maxDd) * 140;
      return { x, y, point: p };
    });
    return {
      pts,
      polyline: pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '),
      yLabels: ['0%', `-${(maxDd * 0.5).toFixed(2)}%`, `-${maxDd.toFixed(2)}%`],
    };
  })();

  const winRate = s?.winRate ?? 0;
  const donutDash = 131.95;
  const donutOffset = donutDash - (donutDash * Math.min(100, winRate)) / 100;
  const maxAbsHourPnl = Math.max(1, ...byHour.map((h) => Math.abs(h.netPnl)));
  const maxAbsDayPnl = Math.max(1, ...byDay.map((d) => Math.abs(d.netPnl)));
  const maxRCount = Math.max(1, ...rDist.map((b) => b.count));

  const sqnLabel =
    (s?.sqn ?? 0) >= 3
      ? 'Excellent Edge'
      : (s?.sqn ?? 0) >= 2
      ? 'Strong System'
      : (s?.sqn ?? 0) >= 1
      ? 'Positive Edge'
      : 'Developing';

  return (
    <WorkspaceShell title="Performance Analytics" subtitle="Step-by-Step Quantitative Breakdown from Recorded Trades">
      {/* Global Filter Bar (Date Range + Account, Pair, Session, Setup) */}
      <div className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', '7D', '30D', '90D', 'CUSTOM'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPreset(p)}
                className={`px-3.5 py-1.5 rounded-full font-label text-[12px] transition-colors ${
                  preset === p
                    ? 'bg-light-primary text-light-on-primary shadow-sm'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {p === 'ALL' ? 'All Time' : p === 'CUSTOM' ? 'Custom Range' : `Last ${p}`}
              </button>
            ))}
          </div>
          {preset === 'CUSTOM' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                aria-label="From date"
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-sm"
              />
              <span className="text-light-on-surface-variant text-[12px]">to</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                aria-label="To date"
                className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-mono-sm"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-light-outline-variant/60">
          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            aria-label="Filter analytics by account"
            className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label text-[12px]"
          >
            <option value="ALL">All Accounts ({accounts.length})</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
          <select
            value={pairFilter}
            onChange={(e) => setPairFilter(e.target.value)}
            aria-label="Filter analytics by pair"
            className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono text-[12px]"
          >
            <option value="ALL">All Pairs ({filterOptions.pairs.length})</option>
            {filterOptions.pairs.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select
            value={sessionFilter}
            onChange={(e) => setSessionFilter(e.target.value)}
            aria-label="Filter analytics by session"
            className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label text-[12px]"
          >
            <option value="ALL">All Sessions</option>
            <option value="London">London</option>
            <option value="New York">New York</option>
            <option value="Tokyo">Tokyo</option>
          </select>
          <select
            value={setupFilter}
            onChange={(e) => setSetupFilter(e.target.value)}
            aria-label="Filter analytics by setup tag"
            className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-label text-[12px]"
          >
            <option value="ALL">All Setups ({filterOptions.setups.length})</option>
            {filterOptions.setups.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Deep Performance Diagnosis & Prioritized Coaching Report */}
      {s && s.totalTrades > 0 && (() => {
        const disc = behavioral?.disciplineScore ?? 0;
        const pf = s.profitFactor;
        const payoff = s.avgWinLossRatio > 0 ? s.avgWinLossRatio : 1;
        const breakevenWR = Number(((1 / (1 + payoff)) * 100).toFixed(1));
        const edgeMargin = Number((s.winRate - breakevenWR).toFixed(1));

        const rawGradeScore =
          (pf >= 2 ? 30 : pf >= 1.5 ? 24 : pf >= 1.1 ? 16 : 6) +
          (s.winRate >= breakevenWR + 10 ? 20 : s.winRate >= breakevenWR ? 14 : 6) +
          ((s.sqn ?? 0) >= 2.5 ? 20 : (s.sqn ?? 0) >= 1.5 ? 14 : 8) +
          (disc >= 80 ? 20 : disc >= 60 ? 14 : 8) +
          (s.maxDrawdownPct <= 3 ? 10 : s.maxDrawdownPct <= 6 ? 7 : 3);
        const grade =
          rawGradeScore >= 88 ? 'A+' : rawGradeScore >= 76 ? 'A' : rawGradeScore >= 62 ? 'B' : rawGradeScore >= 48 ? 'C' : 'D';
        const gradeCls =
          grade === 'A+' || grade === 'A'
            ? 'bg-success-container text-on-success-container border-success/30'
            : grade === 'B'
            ? 'bg-[#E6F0FF] text-[#1D6FF2] border-[#1D6FF2]/30'
            : 'bg-warning-container text-on-warning-container border-warning/30';

        const longStat = byDirection.find((d) => d.key === 'LONG');
        const shortStat = byDirection.find((d) => d.key === 'SHORT');
        const bestSession = bySession[0];
        const worstSession = bySession.length > 1 ? bySession[bySession.length - 1] : null;
        const bestDayItem = [...byDay].sort((a, b) => b.netPnl - a.netPnl)[0];
        const worstDayItem = [...byDay].sort((a, b) => a.netPnl - b.netPnl)[0];
        const bestHold = [...byHoldingBucket].sort((a, b) => b.netPnl - a.netPnl)[0];

        const roadmap: Array<{ priority: 'P1 CRITICAL' | 'P2 HIGH' | 'P3 OPTIMIZE'; title: string; evidence: string; change: string; target: string }> = [];

        if ((riskIntel?.noSlCount ?? 0) > 0) {
          roadmap.push({
            priority: 'P1 CRITICAL',
            title: 'Eliminate Unprotected Entries (No Stop Loss)',
            evidence: `${riskIntel?.noSlCount} trade(s) had no Stop Loss attached (SL coverage ${riskIntel?.slCoveragePct ?? 0}%).`,
            change: 'Place hard Stop Loss at order entry before execution — never rely on manual mental stops.',
            target: '100% SL coverage over next 20 trades',
          });
        }
        if ((behavioral?.revengeTrades ?? 0) > 0) {
          roadmap.push({
            priority: 'P1 CRITICAL',
            title: 'Stop Revenge-Window Re-Entries',
            evidence: `${behavioral?.revengeTrades} trade(s) opened ≤15 min after a loss (P&L impact: ${(behavioral?.revengePnl ?? 0) >= 0 ? '+' : '-'}$${Math.abs(behavioral?.revengePnl ?? 0).toFixed(2)}).`,
            change: 'Step away from MT5 for a mandatory 15-minute cooldown after every losing trade.',
            target: '0 revenge entries over next 20 trades',
          });
        }
        if (s.currentLossStreak >= 2) {
          roadmap.push({
            priority: 'P1 CRITICAL',
            title: 'Activate Drawdown Risk Scaling',
            evidence: `Currently on a ${s.currentLossStreak}-trade losing streak (Max streak: ${s.maxConsecutiveLosses}).`,
            change: 'Reduce risk per trade by 50% until you complete 2 consecutive disciplined winning setups.',
            target: 'Protect capital & cap drawdown < 3%',
          });
        }
        if ((s.avgLossHoldingMinutes ?? 0) > (s.avgWinHoldingMinutes ?? 0) && s.losingTrades > 0) {
          roadmap.push({
            priority: 'P2 HIGH',
            title: 'Fix Winner vs. Loser Holding Asymmetry',
            evidence: `Average loser held ${s.avgLossHoldingMinutes}m vs ${s.avgWinHoldingMinutes}m for winners.`,
            change: 'Cut invalid trades strictly at planned SL; avoid closing profitable setups before key liquidity/TP.',
            target: 'Avg win hold ≥ avg loss hold',
          });
        }
        if (data?.rBenchmark && data.rBenchmark.fixed2R > data.rBenchmark.actualTotalR + 0.5) {
          roadmap.push({
            priority: 'P2 HIGH',
            title: 'Test Fixed 2R Take-Profit Framework',
            evidence: `Simulated Fixed 2R TP (${data.rBenchmark.fixed2R >= 0 ? '+' : ''}${data.rBenchmark.fixed2R}R) beats actual (${data.rBenchmark.actualTotalR >= 0 ? '+' : ''}${data.rBenchmark.actualTotalR}R).`,
            change: 'Take partials at 1.5R–2R instead of exiting winners early at small fractions of R.',
            target: `Capture efficiency ≥ 80% (now ${riskIntel?.captureEfficiencyPct ?? 0}%)`,
          });
        }
        if ((data?.feeBreakdown?.feeDragPct ?? 0) > 10) {
          roadmap.push({
            priority: 'P2 HIGH',
            title: 'Reduce Commission & Fee Drag',
            evidence: `Fees consume ${data?.feeBreakdown?.feeDragPct}% of gross wins ($${Math.abs(data?.feeBreakdown?.totalFees ?? 0).toFixed(2)}).`,
            change: 'Avoid low-R micro-scalps where spread + commission consume a disproportionate share of reward.',
            target: 'Keep fee drag < 10% of gross profit',
          });
        }
        if ((s.consistencyRulePct ?? 0) > 40) {
          roadmap.push({
            priority: 'P2 HIGH',
            title: 'Smooth Daily Profit Concentration',
            evidence: `Single best day accounts for ${s.consistencyRulePct}% of winning-day profits (>40% prop warning).`,
            change: 'Standardize risk % across all setups and avoid oversized high-conviction bets on one day.',
            target: 'Consistency Rule ≤ 30%',
          });
        }
        if (worstDayItem && worstDayItem.netPnl < 0) {
          roadmap.push({
            priority: 'P3 OPTIMIZE',
            title: `Tighten Rules on ${worstDayItem.key}`,
            evidence: `${worstDayItem.key} produced -$${Math.abs(worstDayItem.netPnl).toFixed(2)} (${worstDayItem.winRate}% WR across ${worstDayItem.trades} trades).`,
            change: `Trade A+ setups only at half size on ${worstDayItem.key} until expectancy turns positive.`,
            target: `${worstDayItem.key} expectancy ≥ +0.2R`,
          });
        }
        if (bestSession && bestSession.netPnl > 0) {
          roadmap.push({
            priority: 'P3 OPTIMIZE',
            title: `Double Down on ${bestSession.key} Session Edge`,
            evidence: `${bestSession.key} leads with +$${bestSession.netPnl.toFixed(2)} (${bestSession.winRate}% WR).`,
            change: `Concentrate 70%+ of your trading activity in ${bestSession.key}${worstSession && worstSession.netPnl < 0 ? ` and cut back on ${worstSession.key}` : ''}.`,
            target: 'Maintain ≥ 50% session win rate',
          });
        }

        const executiveVerdict =
          edgeMargin >= 5
            ? `Your system currently operates with a positive statistical edge: actual win rate (${s.winRate}%) sits +${edgeMargin}% ABOVE your breakeven requirement (${breakevenWR}%). Focus on preserving consistency and scaling safely.`
            : edgeMargin >= 0
            ? `Your win rate (${s.winRate}%) is marginally above breakeven (${breakevenWR}%). Small execution improvements in exit capture, fees, or session filtering can unlock strong compounding.`
            : `Your win rate (${s.winRate}%) is currently ${Math.abs(edgeMargin)}% BELOW the breakeven threshold (${breakevenWR}%) needed for a ${payoff}:1 payoff ratio. Prioritize eliminating rule leaks before increasing size.`;

        const handleCopyDeepReport = () => {
          const text = [
            `=== KILAJO DEEP PERFORMANCE REPORT (Grade: ${grade} | ${riskIntel?.sampleConfidence ?? 'Low'} Sample: ${s.totalTrades} trades) ===`,
            `Net P&L: ${s.netPnl >= 0 ? '+' : '-'}$${Math.abs(s.netPnl).toFixed(2)} (${s.returnPct >= 0 ? '+' : ''}${s.returnPct}%) | PF: ${s.profitFactor} | Expectancy: ${s.avgR >= 0 ? '+' : ''}${s.avgR}R ($${s.expectancyDollar}/tr)`,
            `Win Rate: ${s.winRate}% vs Breakeven WR: ${breakevenWR}% (Edge Margin: ${edgeMargin >= 0 ? '+' : ''}${edgeMargin}%)`,
            executiveVerdict,
            '',
            '--- DEEP DIAGNOSTICS ---',
            `Long vs Short: LONG ${longStat ? `${longStat.winRate}% WR (${longStat.netPnl >= 0 ? '+' : '-'}$${Math.abs(longStat.netPnl).toFixed(2)})` : 'N/A'} | SHORT ${shortStat ? `${shortStat.winRate}% WR (${shortStat.netPnl >= 0 ? '+' : '-'}$${Math.abs(shortStat.netPnl).toFixed(2)})` : 'N/A'}`,
            `Session Edge: Best ${bestSession?.key || 'N/A'} | Worst ${worstSession?.key || 'N/A'}`,
            `Hold Time: Winners ${s.avgWinHoldingMinutes ?? 0}m vs Losers ${s.avgLossHoldingMinutes ?? 0}m | Best Duration: ${bestHold?.key || 'N/A'}`,
            `Fee Drag: ${data?.feeBreakdown?.feeDragPct ?? 0}% ($${Math.abs(data?.feeBreakdown?.totalFees ?? 0).toFixed(2)})`,
            `Discipline: ${disc}/100 | Patience: ${behavioral?.patienceScore ?? 0}/100 | Violations: ${behavioral?.ruleViolations ?? 0}`,
            `Risk Survival: Consistency ${s.consistencyRulePct ?? 0}% | Risk of Ruin ${riskIntel?.riskOfRuinPct ?? 0}% | 3-Loss Prob ${riskIntel?.consecutiveLossProbPct ?? 0}%`,
            '',
            '--- PRIORITIZED ACTION ROADMAP ---',
            ...roadmap.map((r, i) => `${i + 1}. [${r.priority}] ${r.title}\n   Evidence: ${r.evidence}\n   Change: ${r.change}\n   Target: ${r.target}`),
          ].join('\n');
          void navigator.clipboard.writeText(text);
          setCopiedSummary(true);
          window.setTimeout(() => setCopiedSummary(false), 2000);
        };

        return (
          <section className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
            {/* Header + Executive Verdict */}
            <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="flex items-start gap-3">
                <span className={`px-3.5 py-2 rounded-2xl border font-display text-headline-md font-extrabold shrink-0 ${gradeCls}`}>
                  {grade}
                </span>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-title text-title-lg text-light-on-surface">Deep Performance Analysis &amp; Coaching Report</h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#E6F0FF] text-[#1D6FF2] font-label text-[10px] font-semibold">
                      {riskIntel?.sampleConfidence ?? 'Low'} Sample ({s.totalTrades} trades)
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1 max-w-4xl">
                    {executiveVerdict}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyDeepReport}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-light-outline-variant bg-light-surface-container-low hover:bg-light-surface-container font-label text-[11px] text-light-on-surface shrink-0"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">content_copy</span>
                <span>{copiedSummary ? 'Deep Report Copied ✓' : 'Copy Deep Report'}</span>
              </button>
            </div>

            {/* 4-Pillar Deep Diagnostic Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-gutter-sm">
              <div className="p-3.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase font-bold text-light-primary">1. Statistical Edge</span>
                <p className="font-mono text-[13px] font-bold text-light-on-surface">
                  WR {s.winRate}% vs BE {breakevenWR}%
                </p>
                <span className={`font-mono text-[11px] font-semibold ${edgeMargin >= 0 ? 'text-success' : 'text-light-error'}`}>
                  Edge Margin: {edgeMargin >= 0 ? '+' : ''}{edgeMargin}%
                </span>
                <span className="font-body text-[11px] text-light-on-surface-variant">
                  SQN {s.sqn ?? 0} • Sharpe {s.sharpeRatio ?? 0} • Sortino {s.sortinoRatio ?? 0}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase font-bold text-light-primary">2. Direction &amp; Timing</span>
                <p className="font-mono text-[12px] font-semibold text-light-on-surface">
                  L: {longStat ? `${longStat.winRate}% (${longStat.netPnl >= 0 ? '+' : '-'}$${Math.abs(longStat.netPnl).toFixed(0)})` : '—'}
                </p>
                <p className="font-mono text-[12px] font-semibold text-light-on-surface">
                  S: {shortStat ? `${shortStat.winRate}% (${shortStat.netPnl >= 0 ? '+' : '-'}$${Math.abs(shortStat.netPnl).toFixed(0)})` : '—'}
                </p>
                <span className="font-body text-[11px] text-light-on-surface-variant">
                  Best: {bestDayItem?.key || '—'} • Hold: {bestHold?.key || '—'}
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase font-bold text-light-primary">3. Execution &amp; Costs</span>
                <p className="font-mono text-[12px] font-semibold text-light-on-surface">
                  SL {riskIntel?.slCoveragePct ?? 0}% • Capture {riskIntel?.captureEfficiencyPct ?? 0}%
                </p>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  Win {s.avgWinHoldingMinutes ?? 0}m vs Loss {s.avgLossHoldingMinutes ?? 0}m
                </span>
                <span className={`font-mono text-[11px] font-semibold ${(data?.feeBreakdown?.feeDragPct ?? 0) > 10 ? 'text-light-error' : 'text-success'}`}>
                  Fee Drag: {data?.feeBreakdown?.feeDragPct ?? 0}% (${Math.abs(data?.feeBreakdown?.totalFees ?? 0).toFixed(2)})
                </span>
              </div>

              <div className="p-3.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <span className="font-label text-[10px] uppercase font-bold text-light-primary">4. Risk &amp; Survival</span>
                <p className="font-mono text-[12px] font-semibold text-light-on-surface">
                  Consistency: {s.consistencyRulePct ?? 0}%
                </p>
                <span className="font-mono text-[11px] text-light-on-surface-variant">
                  Risk of Ruin: {riskIntel?.riskOfRuinPct ?? 0}% (10R est.)
                </span>
                <span className="font-mono text-[11px] text-warning font-semibold">
                  3-Loss Prob: {riskIntel?.consecutiveLossProbPct ?? 0}% (next 20tr)
                </span>
              </div>
            </div>

            {/* Prioritized Coaching Roadmap */}
            <div className="flex flex-col gap-2">
              <span className="font-label text-[11px] font-bold uppercase text-light-on-surface-variant tracking-wider">
                Prioritized Deep Coaching Roadmap ({roadmap.length} Action Items)
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
                {roadmap.map((item) => {
                  const pCls =
                    item.priority === 'P1 CRITICAL'
                      ? 'bg-light-error-container text-light-on-error-container'
                      : item.priority === 'P2 HIGH'
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-[#E6F0FF] text-[#1D6FF2]';
                  return (
                    <div
                      key={item.title}
                      className="p-3.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="font-title text-[13px] text-light-on-surface">{item.title}</strong>
                        <span className={`px-2 py-0.5 rounded-full font-label text-[9px] font-bold shrink-0 ${pCls}`}>
                          {item.priority}
                        </span>
                      </div>
                      <p className="font-body text-[11px] text-light-on-surface-variant">
                        <strong>Evidence:</strong> {item.evidence}
                      </p>
                      <p className="font-body text-[11px] text-light-on-surface">
                        <strong>Change:</strong> {item.change}
                      </p>
                      <span className="font-mono text-[10px] font-semibold text-light-primary">
                        Target: {item.target}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        );
      })()}

      {/* 8-Card Comprehensive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">NET P&amp;L</span>
            <p className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${(s?.netPnl ?? 0) >= 0 ? 'text-success' : 'text-light-error'}`}>
              {(s?.netPnl ?? 0) >= 0 ? '+' : '-'}${Math.abs(s?.netPnl ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Return {(s?.returnPct ?? 0) >= 0 ? '+' : ''}{s?.returnPct ?? 0}%
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">trending_up</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">WIN RATE</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">{winRate}%</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {s?.winningTrades ?? 0}W / {s?.losingTrades ?? 0}L / {s?.breakEvenTrades ?? 0}BE
            </span>
          </div>
          <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0 -rotate-90" aria-hidden="true">
            <circle cx="28" cy="28" r="21" fill="none" stroke="#DCE7F7" strokeWidth="6" />
            <circle
              cx="28"
              cy="28"
              r="21"
              fill="none"
              stroke="#1D6FF2"
              strokeWidth="6"
              strokeLinecap="round"
              strokeDasharray={donutDash}
              strokeDashoffset={donutOffset}
            />
          </svg>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between">
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">PROFIT FACTOR</span>
            <span className="font-mono text-mono-md font-bold text-light-primary">{s?.profitFactor ?? 0}</span>
          </div>
          <div className="w-full h-2 rounded-full bg-light-error-container overflow-hidden">
            <div
              className="h-full bg-success rounded-full"
              style={{
                width: `${
                  (s?.grossProfit ?? 0) + (s?.grossLoss ?? 0) > 0
                    ? Math.round(((s?.grossProfit ?? 0) / ((s?.grossProfit ?? 0) + (s?.grossLoss ?? 0))) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
          <div className="flex justify-between font-mono text-[11px]">
            <span className="text-success">+${s?.grossProfit ?? 0}</span>
            <span className="text-light-error">-${s?.grossLoss ?? 0}</span>
          </div>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">AVG WIN / AVG LOSS</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">{s?.avgWinLossRatio ?? 0} : 1</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              ${s?.avgWin ?? 0} / ${s?.avgLoss ?? 0}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">emoji_events</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">EXPECTANCY</span>
            <p className={`font-mono text-mono-lg font-bold tabular-nums mt-0.5 ${(s?.expectancyDollar ?? 0) >= 0 ? 'text-light-primary' : 'text-light-error'}`}>
              {(s?.expectancyDollar ?? 0) >= 0 ? '+' : '-'}${Math.abs(s?.expectancyDollar ?? 0)}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Avg {(s?.avgR ?? 0) >= 0 ? '+' : ''}{s?.avgR ?? 0}R • Hold {s?.avgHoldingMinutes ?? 0}m
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">star</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">MAX DRAWDOWN</span>
            <p className="font-mono text-mono-lg font-bold text-light-error tabular-nums mt-0.5">-{s?.maxDrawdownPct ?? 0}%</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              -${s?.maxDrawdownAmt ?? 0} • Max Loss Streak: {s?.maxConsecutiveLosses ?? 0}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-light-error-container text-light-error flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">south_east</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">SYSTEM QUALITY (SQN)</span>
            <p className="font-mono text-mono-lg font-bold text-light-primary tabular-nums mt-0.5">{s?.sqn ?? 0}</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {sqnLabel} • Max Win Streak: {s?.maxConsecutiveWins ?? 0}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">analytics</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">BEST / WORST &amp; FEES</span>
            <p className="font-mono text-mono-md font-bold text-light-on-surface tabular-nums mt-0.5">
              <span className="text-success">+${s?.bestTrade ?? 0}</span> / <span className="text-light-error">-${Math.abs(s?.worstTrade ?? 0)}</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Vol {s?.totalVolume ?? 0} lots • Fees ${((s?.totalCommission ?? 0) + (s?.totalSwap ?? 0)).toFixed(2)}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">payments</span>
          </span>
        </article>
      </div>

      {/* Interactive Equity & Drawdown Chart + Session/Direction */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="lg:col-span-8 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">
                {chartMode === 'equity' ? 'Cumulative Equity Curve' : 'Underwater Drawdown (%)'}
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {s?.totalTrades ?? 0} closed trades • Starting ${s?.startingBalance?.toLocaleString('en-US') ?? '0'} • Current ${s?.currentBalance?.toLocaleString('en-US') ?? '0'}
              </p>
            </div>
            <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
              <button
                type="button"
                onClick={() => setChartMode('equity')}
                className={`px-3 py-1 rounded-full font-label text-[11px] ${
                  chartMode === 'equity' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
                }`}
              >
                Equity ($)
              </button>
              <button
                type="button"
                onClick={() => setChartMode('drawdown')}
                className={`px-3 py-1 rounded-full font-label text-[11px] ${
                  chartMode === 'drawdown' ? 'bg-light-error text-white' : 'text-light-on-surface-variant'
                }`}
              >
                Drawdown (%)
              </button>
            </div>
          </div>

          {chartGeom ? (
            <div className="relative w-full">
              <svg
                viewBox="0 0 640 195"
                className="w-full h-56 cursor-crosshair select-none"
                role="img"
                aria-label="Equity and drawdown curve"
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (!rect.width || chartGeom.pts.length < 2) return;
                  const rawX = ((e.clientX - rect.left) / rect.width) * 640;
                  const clampedX = Math.max(58, Math.min(624, rawX));
                  const ratio = (clampedX - 58) / 566;
                  const exactIdx = ratio * (chartGeom.pts.length - 1);
                  const i0 = Math.min(chartGeom.pts.length - 2, Math.max(0, Math.floor(exactIdx)));
                  const i1 = i0 + 1;
                  const frac = exactIdx - i0;
                  const p0 = chartGeom.pts[i0];
                  const p1 = chartGeom.pts[i1];
                  const y = p0.y + (p1.y - p0.y) * frac;
                  const equity = p0.point.equity + (p1.point.equity - p0.point.equity) * frac;
                  const drawdownPct = p0.point.drawdownPct + (p1.point.drawdownPct - p0.point.drawdownPct) * frac;
                  const nearestIdx = Math.round(exactIdx);
                  setCursorHover({
                    x: clampedX,
                    y,
                    equity,
                    drawdownPct,
                    stepIdx: nearestIdx,
                    label: chartGeom.pts[nearestIdx].point.label,
                  });
                }}
                onMouseLeave={() => setCursorHover(null)}
              >
                <defs>
                  <linearGradient id="anaCurveFill2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={chartMode === 'equity' ? '#1D6FF2' : '#E11D48'} stopOpacity="0.20" />
                    <stop offset="100%" stopColor={chartMode === 'equity' ? '#1D6FF2' : '#E11D48'} stopOpacity="0" />
                  </linearGradient>
                </defs>
                {[30, 100, 170].map((y, idx) => (
                  <g key={y}>
                    <text x="4" y={y + 4} fill="#64748B" fontSize="10" fontFamily="Red Hat Mono, monospace">
                      {chartGeom.yLabels[idx]}
                    </text>
                    <line x1="58" y1={y} x2="624" y2={y} stroke="#DCE7F7" strokeOpacity="0.7" strokeDasharray="4 4" />
                  </g>
                ))}
                <polygon
                  fill="url(#anaCurveFill2)"
                  points={
                    chartMode === 'equity'
                      ? `${chartGeom.polyline} 624,175 58,175`
                      : `58,30 ${chartGeom.polyline} 624,30`
                  }
                />
                <polyline
                  fill="none"
                  stroke={chartMode === 'equity' ? '#1D6FF2' : '#E11D48'}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chartGeom.polyline}
                />
                {cursorHover && (
                  <g pointerEvents="none">
                    <line
                      x1={cursorHover.x}
                      y1="24"
                      x2={cursorHover.x}
                      y2="175"
                      stroke="#94A3B8"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1="58"
                      y1={cursorHover.y}
                      x2="624"
                      y2={cursorHover.y}
                      stroke="#94A3B8"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    <circle
                      cx={cursorHover.x}
                      cy={cursorHover.y}
                      r="9"
                      fill={chartMode === 'equity' ? '#1D6FF2' : '#E11D48'}
                      fillOpacity="0.18"
                    />
                    <circle
                      cx={cursorHover.x}
                      cy={cursorHover.y}
                      r="4.5"
                      fill={chartMode === 'equity' ? '#1D6FF2' : '#E11D48'}
                      stroke="#FFFFFF"
                      strokeWidth="2"
                    />
                  </g>
                )}
              </svg>

              {cursorHover && (
                <div
                  className="pointer-events-none absolute z-10 px-3 py-2 rounded-xl bg-light-inverse-surface text-light-inverse-on-surface shadow-lg border border-white/10 text-[11px] font-mono whitespace-nowrap"
                  style={{
                    left: `${Math.min(76, Math.max(10, (cursorHover.x / 640) * 100))}%`,
                    top: `${Math.max(4, (cursorHover.y / 195) * 100 - 26)}%`,
                    transform: 'translate(-50%, -100%)',
                  }}
                >
                  <div className="font-semibold text-[12px]">
                    {chartMode === 'equity'
                      ? `$${cursorHover.equity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `-${cursorHover.drawdownPct.toFixed(2)}%`}
                  </div>
                  <div className="opacity-80 text-[10px]">
                    Step #{cursorHover.stepIdx} • {cursorHover.label} •{' '}
                    {chartMode === 'equity'
                      ? `DD -${cursorHover.drawdownPct.toFixed(2)}%`
                      : `Eq $${cursorHover.equity.toLocaleString('en-US', { maximumFractionDigits: 0 })}`}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="h-56 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
              No closed trades in this range.
            </div>
          )}
        </article>

        {/* Session & Direction Breakdown */}
        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-3">
            <h2 className="font-title text-title-md text-light-on-surface">Session Performance</h2>
            {bySession.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">No session data yet.</p>
            ) : (
              bySession.map((item) => {
                const maxSess = Math.max(1, ...bySession.map((x) => Math.abs(x.netPnl)));
                const pct = Math.min(100, Math.round((Math.abs(item.netPnl) / maxSess) * 100));
                return (
                  <div key={item.key} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-label text-light-on-surface">
                        {item.key} <span className="text-light-on-surface-variant">({item.trades} • {item.winRate}% WR)</span>
                      </span>
                      <span className={`font-mono font-semibold ${item.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                        {item.netPnl >= 0 ? '+' : '-'}${Math.abs(item.netPnl).toFixed(2)}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-light-surface-container overflow-hidden">
                      <div
                        className={`h-full rounded-full ${item.netPnl >= 0 ? 'bg-success' : 'bg-light-error'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {byDirection.length > 0 && (
            <div className="pt-3 border-t border-light-outline-variant flex flex-col gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant uppercase">Long vs Short</span>
              <div className="grid grid-cols-2 gap-2">
                {byDirection.map((d) => (
                  <div key={d.key} className="p-2.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
                    <div className="flex items-center justify-between">
                      <span className="font-label text-[11px] text-light-on-surface">{d.key}</span>
                      <span className="font-mono text-[11px] text-light-on-surface-variant">{d.trades}</span>
                    </div>
                    <p className={`font-mono text-mono-sm font-bold mt-0.5 ${d.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {d.netPnl >= 0 ? '+' : '-'}${Math.abs(d.netPnl).toFixed(2)}
                    </p>
                    <span className="font-body text-[11px] text-light-on-surface-variant">{d.winRate}% WR</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </article>
      </div>

      {/* Hourly Performance & Day of Week Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-7 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface">Performance by Hour (UTC)</h2>
            <span className="font-body text-[11px] text-light-on-surface-variant">Net P&amp;L per entry hour</span>
          </div>
          {byHour.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No hourly data yet.</p>
          ) : (
            <div className="flex items-end gap-2 h-40 pt-4 overflow-x-auto pb-1">
              {byHour.map((h) => {
                const barH = Math.max(8, Math.round((Math.abs(h.netPnl) / maxAbsHourPnl) * 96));
                return (
                  <div key={h.key} className="flex flex-col items-center justify-end min-w-[44px] flex-1 gap-1" title={`${h.key}: ${h.trades} trades, ${h.winRate}% WR, $${h.netPnl}`}>
                    <span className={`font-mono text-[10px] ${h.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {h.netPnl >= 0 ? '+' : '-'}${Math.abs(h.netPnl).toFixed(0)}
                    </span>
                    <div
                      style={{ height: `${barH}px` }}
                      className={`w-6 rounded-t-lg ${h.netPnl >= 0 ? 'bg-gradient-to-t from-[#0EA96B] to-[#34D399]' : 'bg-gradient-to-t from-[#E11D48] to-[#FB7185]'}`}
                    />
                    <span className="font-mono text-[10px] text-light-on-surface-variant">{h.key.slice(0, 2)}h</span>
                  </div>
                );
              })}
            </div>
          )}
        </article>

        <article className="lg:col-span-5 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">Day of Week Breakdown</h2>
          {byDay.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No daily breakdown yet.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {byDay.map((d) => {
                const wPct = Math.max(6, Math.round((Math.abs(d.netPnl) / maxAbsDayPnl) * 100));
                return (
                  <div key={d.key} className="flex items-center gap-3">
                    <span className="w-10 font-label text-label-sm text-light-on-surface">{d.key}</span>
                    <div className="flex-1 h-2.5 rounded-full bg-light-surface-container overflow-hidden">
                      <div
                        className={`h-full rounded-full ${d.netPnl >= 0 ? 'bg-light-primary' : 'bg-light-error'}`}
                        style={{ width: `${wPct}%` }}
                      />
                    </div>
                    <span className="w-16 text-right font-body text-[11px] text-light-on-surface-variant">{d.winRate}% ({d.trades})</span>
                    <span className={`w-20 text-right font-mono text-mono-sm font-semibold ${d.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {d.netPnl >= 0 ? '+' : '-'}${Math.abs(d.netPnl).toFixed(2)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>

      {/* Risk-Adjusted & Behavioral Ratios Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">SHARPE / SORTINO</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">
              {s?.sharpeRatio ?? 0} <span className="text-[13px] font-medium text-light-on-surface-variant">/ {s?.sortinoRatio ?? 0}</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Risk-adjusted trade return</span>
          </div>
          <span className="w-10 h-10 rounded-full bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">speed</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">RECOVERY / CALMAR</span>
            <p className="font-mono text-mono-lg font-bold text-success tabular-nums mt-0.5">
              {s?.recoveryFactor ?? 0}x <span className="text-[13px] font-medium text-light-on-surface-variant">/ {s?.calmarRatio ?? 0}</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Net P&amp;L vs Max Drawdown</span>
          </div>
          <span className="w-10 h-10 rounded-full bg-success-container text-success flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">shield</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">WIN vs LOSS HOLD TIME</span>
            <p className="font-mono text-mono-md font-bold text-light-on-surface tabular-nums mt-0.5">
              <span className="text-success">{s?.avgWinHoldingMinutes ?? 0}m</span> / <span className="text-light-error">{s?.avgLossHoldingMinutes ?? 0}m</span>
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              {(s?.avgWinHoldingMinutes ?? 0) >= (s?.avgLossHoldingMinutes ?? 0)
                ? 'Letting winners run longer'
                : 'Cutting winners faster than losers'}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">schedule</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">CURRENT STREAK</span>
            <p className="font-mono text-mono-lg font-bold tabular-nums mt-0.5">
              {(s?.currentWinStreak ?? 0) > 0 ? (
                <span className="text-success">{s?.currentWinStreak}W Streak</span>
              ) : (s?.currentLossStreak ?? 0) > 0 ? (
                <span className="text-light-error">{s?.currentLossStreak}L Streak</span>
              ) : (
                <span className="text-light-on-surface-variant">Neutral</span>
              )}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">
              Comm ${s?.totalCommission ?? 0} • Swap ${s?.totalSwap ?? 0}
            </span>
          </div>
          <span className="w-10 h-10 rounded-full bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">bolt</span>
          </span>
        </article>
      </div>

      {/* Daily Net P&L & Monthly Performance Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-7 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface">Daily Net P&amp;L (Last {byDate.length} Active Days)</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Winning vs losing trading days</p>
            </div>
          </div>
          {byDate.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No daily data yet.</p>
          ) : (
            (() => {
              const maxAbsDay = Math.max(1, ...byDate.map((d) => Math.abs(d.netPnl)));
              return (
                <div className="flex items-end gap-1.5 h-44 pt-4 overflow-x-auto pb-1">
                  {byDate.map((d) => {
                    const barH = Math.max(8, Math.round((Math.abs(d.netPnl) / maxAbsDay) * 116));
                    return (
                      <div
                        key={d.key}
                        className="flex-1 min-w-[26px] flex flex-col items-center justify-end gap-1 group relative"
                        title={`${d.key}: ${d.netPnl >= 0 ? '+' : '-'}$${Math.abs(d.netPnl).toFixed(2)} (${d.trades} trades, ${d.winRate}% WR)`}
                      >
                        <span className={`font-mono text-[9px] font-semibold ${d.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                          {d.netPnl >= 0 ? '+' : '-'}${Math.abs(d.netPnl).toFixed(0)}
                        </span>
                        <div
                          style={{ height: `${barH}px` }}
                          className={`w-full max-w-[26px] rounded-t-md transition-opacity group-hover:opacity-80 ${
                            d.netPnl >= 0 ? 'bg-success' : 'bg-light-error'
                          }`}
                        />
                        <span className="font-mono text-[9px] text-light-on-surface-variant">{d.key.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </article>

        <article className="lg:col-span-5 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Monthly Performance</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">Net P&amp;L, trades, and win rate per month</p>
          </div>
          {byMonth.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">No monthly data yet.</p>
          ) : (
            (() => {
              const maxAbsMon = Math.max(1, ...byMonth.map((m) => Math.abs(m.netPnl)));
              return (
                <div className="flex flex-col gap-2.5">
                  {byMonth.map((m) => {
                    const wPct = Math.max(6, Math.round((Math.abs(m.netPnl) / maxAbsMon) * 100));
                    return (
                      <div key={m.key} className="flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[12px]">
                          <span className="font-mono font-semibold text-light-on-surface">
                            {m.key} <span className="font-body font-normal text-light-on-surface-variant">({m.trades} trades • {m.winRate}% WR)</span>
                          </span>
                          <span className={`font-mono font-bold ${m.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                            {m.netPnl >= 0 ? '+' : '-'}${Math.abs(m.netPnl).toFixed(2)}
                          </span>
                        </div>
                        <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden">
                          <div
                            className={`h-full rounded-full ${m.netPnl >= 0 ? 'bg-light-primary' : 'bg-light-error'}`}
                            style={{ width: `${wPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </article>
      </div>

      {/* Running Win Rate Curve + Holding Duration & Mindset */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-6 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Running Win Rate Progression</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">Hover curve to inspect win rate at each trade step</p>
          </div>
          {steps.length < 2 ? (
            <div className="h-44 rounded-xl bg-light-surface-container-low flex items-center justify-center font-body text-body-sm text-light-on-surface-variant">
              Need at least 2 closed trades to plot win rate progression.
            </div>
          ) : (
            (() => {
              const wrPts = steps.map((st, idx) => ({
                x: 42 + (idx / (steps.length - 1)) * 566,
                y: 145 - (st.runningWinRate / 100) * 120,
                st,
              }));
              const wrPoly = wrPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              return (
                <div className="relative w-full">
                  <svg
                    viewBox="0 0 620 165"
                    className="w-full h-44 cursor-crosshair select-none"
                    onMouseMove={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      if (!rect.width) return;
                      const rawX = ((e.clientX - rect.left) / rect.width) * 620;
                      const clampedX = Math.max(42, Math.min(608, rawX));
                      const idx = Math.round(((clampedX - 42) / 566) * (wrPts.length - 1));
                      const pt = wrPts[Math.min(wrPts.length - 1, Math.max(0, idx))];
                      setWrHover({
                        x: pt.x,
                        y: pt.y,
                        step: pt.st.step,
                        wr: pt.st.runningWinRate,
                        date: pt.st.date,
                        symbol: pt.st.symbol,
                      });
                    }}
                    onMouseLeave={() => setWrHover(null)}
                  >
                    <defs>
                      <linearGradient id="wrFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#006D30" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#006D30" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[
                      { y: 25, label: '100%' },
                      { y: 85, label: '50%' },
                      { y: 145, label: '0%' },
                    ].map((g) => (
                      <g key={g.label}>
                        <text x="4" y={g.y + 4} fill="#64748B" fontSize="10" fontFamily="Red Hat Mono, monospace">
                          {g.label}
                        </text>
                        <line x1="42" y1={g.y} x2="608" y2={g.y} stroke="#DCE7F7" strokeOpacity="0.7" strokeDasharray="4 4" />
                      </g>
                    ))}
                    <polygon fill="url(#wrFill)" points={`${wrPoly} 608,145 42,145`} />
                    <polyline fill="none" stroke="#006D30" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" points={wrPoly} />
                    {wrHover && (
                      <g pointerEvents="none">
                        <line x1={wrHover.x} y1="20" x2={wrHover.x} y2="145" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
                        <circle cx={wrHover.x} cy={wrHover.y} r="8" fill="#006D30" fillOpacity="0.18" />
                        <circle cx={wrHover.x} cy={wrHover.y} r="4" fill="#006D30" stroke="#FFFFFF" strokeWidth="2" />
                      </g>
                    )}
                  </svg>
                  {wrHover && (
                    <div
                      className="pointer-events-none absolute z-10 px-2.5 py-1.5 rounded-xl bg-light-inverse-surface text-light-inverse-on-surface shadow-lg text-[11px] font-mono whitespace-nowrap"
                      style={{
                        left: `${Math.min(78, Math.max(12, (wrHover.x / 620) * 100))}%`,
                        top: `${Math.max(4, (wrHover.y / 165) * 100 - 24)}%`,
                        transform: 'translate(-50%, -100%)',
                      }}
                    >
                      <span className="font-bold">{wrHover.wr}% WR</span> • #{wrHover.step} {wrHover.symbol}
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </article>

        <article className="lg:col-span-6 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">Holding Duration &amp; Mindset Breakdown</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">By Hold Time</span>
              {byHoldingBucket.map((hb) => (
                <div key={hb.key} className="flex justify-between p-2 rounded-xl bg-light-surface-container-low text-[12px]">
                  <span>{hb.key} ({hb.trades} • {hb.winRate}%)</span>
                  <span className={`font-mono font-semibold ${hb.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {hb.netPnl >= 0 ? '+' : '-'}${Math.abs(hb.netPnl).toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">By Mindset</span>
              {byMindset.slice(0, 5).map((ms) => (
                <div key={ms.key} className="flex justify-between p-2 rounded-xl bg-light-surface-container-low text-[12px]">
                  <span className="truncate">{ms.key} ({ms.trades} • {ms.winRate}%)</span>
                  <span className={`font-mono font-semibold ${ms.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {ms.netPnl >= 0 ? '+' : '-'}${Math.abs(ms.netPnl).toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>

      {/* R-Multiple Distribution & Strategy/Timeframe */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        <article className="lg:col-span-6 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <h2 className="font-title text-title-md text-light-on-surface">R-Multiple Distribution</h2>
          <div className="grid grid-cols-5 gap-2 items-end h-36 pt-4">
            {rDist.map((b) => {
              const barH = Math.max(6, Math.round((b.count / maxRCount) * 88));
              const isNeg = b.key.includes('-');
              return (
                <div key={b.key} className="flex flex-col items-center justify-end gap-1">
                  <span className="font-mono text-[11px] font-semibold text-light-on-surface">{b.count}</span>
                  <div
                    style={{ height: `${barH}px` }}
                    className={`w-full max-w-[40px] rounded-t-lg ${isNeg ? 'bg-light-error' : 'bg-light-primary'}`}
                  />
                  <span className="font-mono text-[10px] text-light-on-surface-variant text-center">{b.key}</span>
                </div>
              );
            })}
          </div>
        </article>

        <article className="lg:col-span-6 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
          <h2 className="font-title text-title-md text-light-on-surface">Setup &amp; Timeframe Performance</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">By Setup</span>
              {bySetup.slice(0, 4).map((st) => (
                <div key={st.key} className="flex justify-between p-2 rounded-xl bg-light-surface-container-low text-[12px]">
                  <span className="truncate">{st.key} ({st.trades})</span>
                  <span className={`font-mono font-semibold ${st.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {st.netPnl >= 0 ? '+' : '-'}${Math.abs(st.netPnl).toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">By Timeframe</span>
              {byTimeframe.slice(0, 4).map((tf) => (
                <div key={tf.key} className="flex justify-between p-2 rounded-xl bg-light-surface-container-low text-[12px]">
                  <span>{tf.key} ({tf.winRate}% WR)</span>
                  <span className={`font-mono font-semibold ${tf.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {tf.netPnl >= 0 ? '+' : '-'}${Math.abs(tf.netPnl).toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>
      </div>

      {/* AI Trading Performance Coach */}
      {aiInsights.length > 0 && (
        <section id="ai-coach" className="flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-light-primary text-[22px]" aria-hidden="true">auto_awesome</span>
                <span>AI Trading Review &amp; Action Plan</span>
              </h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">
                Evidence-based insights generated strictly from your recorded trades
                {riskIntel ? ` • Sample confidence: ${riskIntel.sampleConfidence} (${s?.totalTrades ?? 0} trades)` : ''}
              </p>
            </div>
            {riskIntel && riskIntel.sampleConfidence === 'Low' && (
              <span className="px-3 py-1 rounded-full bg-warning-container text-on-warning-container font-label text-[11px]">
                Small sample (&lt;30 trades) — treat stats carefully
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            {aiInsights.map((ins) => {
              const iconBg =
                ins.tone === 'positive'
                  ? 'bg-success-container text-success'
                  : ins.tone === 'negative'
                  ? 'bg-light-error-container text-light-error'
                  : 'bg-warning-container text-warning';
              const iconName =
                ins.tone === 'positive' ? 'trending_up' : ins.tone === 'negative' ? 'trending_down' : 'warning';
              const sevCls =
                ins.severity === 'HIGH'
                  ? 'bg-light-error-container text-light-on-error-container'
                  : ins.severity === 'MEDIUM'
                  ? 'bg-warning-container text-on-warning-container'
                  : 'bg-[#E6F0FF] text-[#1D6FF2]';

              return (
                <article
                  key={ins.id}
                  className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${iconBg}`}>
                        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{iconName}</span>
                      </span>
                      <div>
                        <span className="font-label text-[10px] text-light-on-surface-variant uppercase">{ins.category}</span>
                        <h3 className="font-title text-title-md text-light-on-surface">{ins.title}</h3>
                      </div>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full font-label text-[10px] font-bold shrink-0 ${sevCls}`}>
                      {ins.severity}
                    </span>
                  </div>

                  <p className="font-body text-body-sm text-light-on-surface-variant">{ins.summary}</p>

                  <div className="pt-2 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-light-primary">{ins.metricLabel}</span>
                    <span className="font-body text-[11px] text-light-on-surface">
                      <strong>Next:</strong> {ins.action}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* AI Trade Q&A Chat */}
      <section id="ai-qa-chat" className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface flex items-center gap-2">
              <span className="material-symbols-outlined text-light-primary text-[22px]" aria-hidden="true">forum</span>
              <span>AI Trade Q&amp;A Coach</span>
            </h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Ask any question about your own recorded trades — grounded strictly in your real stats
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            'What is my biggest leak right now?',
            'Compare my LONG vs SHORT performance',
            'Which session should I focus on?',
            'How can I improve my R-multiple?',
          ].map((starter) => (
            <button
              key={starter}
              type="button"
              disabled={qaBusy}
              onClick={() => void handleAskCoach(starter)}
              className="px-3 py-1 rounded-full bg-light-surface-container-low hover:bg-light-surface-container border border-light-outline-variant font-label text-[11px] text-light-on-surface transition-colors disabled:opacity-50"
            >
              {starter}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleAskCoach();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={qaInput}
            onChange={(e) => setQaInput(e.target.value)}
            placeholder="Ask about your pairs, sessions, win rate, mistakes, or prop rules..."
            className="flex-1 rounded-full px-4 py-2 border-light-outline-variant bg-light-surface-container-low font-body text-body-sm"
          />
          <button
            type="submit"
            disabled={qaBusy || !qaInput.trim()}
            className="px-5 py-2 rounded-full bg-light-primary hover:bg-light-primary-container text-white font-label text-label-sm disabled:opacity-60 shrink-0"
          >
            {qaBusy ? 'Analyzing...' : 'Ask AI Coach'}
          </button>
        </form>

        {qaError && (
          <div className="p-3 rounded-xl bg-warning-container text-on-warning-container font-body text-[12px]">
            {qaError}
          </div>
        )}

        {qaHistory.length > 0 && (
          <div className="flex flex-col gap-2.5 max-h-96 overflow-y-auto pr-1">
            {qaHistory.map((item, idx) => (
              <div key={idx} className="p-3.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5">
                <p className="font-label text-[12px] font-bold text-light-primary">
                  Q: {item.q}
                </p>
                <p className="font-body text-[13px] text-light-on-surface whitespace-pre-line leading-relaxed">
                  {item.a}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Behavioral Intelligence */}
      {behavioral && (
        <section id="behavioral-intel" className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface">Behavioral Intelligence</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Automated psychology, discipline &amp; tilt diagnostics from trade execution</p>
            </div>
            <Link to="/psychology" className="font-label text-[12px] text-light-primary hover:underline">
              Open Psychology Control →
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-gutter-sm">
            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Discipline Score</span>
              <p className="font-mono text-title-lg font-bold text-light-primary mt-0.5">{behavioral.disciplineScore}/100</p>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Patience Score</span>
              <p className="font-mono text-title-lg font-bold text-success mt-0.5">{behavioral.patienceScore}/100</p>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Rule Violations</span>
              <p className={`font-mono text-title-lg font-bold mt-0.5 ${behavioral.ruleViolations > 0 ? 'text-light-error' : 'text-success'}`}>
                {behavioral.ruleViolations}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Revenge Trades</span>
              <p className={`font-mono text-title-lg font-bold mt-0.5 ${behavioral.revengeTrades > 0 ? 'text-light-error' : 'text-light-on-surface'}`}>
                {behavioral.revengeTrades}
              </p>
              <span className="font-mono text-[10px] text-light-on-surface-variant">
                {behavioral.revengePnl >= 0 ? '+' : '-'}${Math.abs(behavioral.revengePnl).toFixed(0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-[10px] text-light-on-surface-variant uppercase">FOMO / No-SL</span>
              <p className={`font-mono text-title-lg font-bold mt-0.5 ${behavioral.fomoTrades > 0 ? 'text-warning' : 'text-light-on-surface'}`}>
                {behavioral.fomoTrades}
              </p>
              <span className="font-mono text-[10px] text-light-on-surface-variant">
                {behavioral.fomoPnl >= 0 ? '+' : '-'}${Math.abs(behavioral.fomoPnl).toFixed(0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant">
              <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Overtrading Days</span>
              <p className={`font-mono text-title-lg font-bold mt-0.5 ${behavioral.overtradingDays > 0 ? 'text-warning' : 'text-light-on-surface'}`}>
                {behavioral.overtradingDays}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Strategy & Setup Performance Table */}
      {bySetupDetailed.length > 0 && (
        <section id="setup-performance" className="overflow-x-auto rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest shadow-sm">
          <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface">Strategy &amp; Setup Performance</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Discover which ICT / SMC setups generate consistent expectancy</p>
            </div>
          </div>
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Setup</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Trades</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Win Rate</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Profit Factor</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Avg R:R</th>
                <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Expectancy</th>
                <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {bySetupDetailed.map((st) => (
                <tr key={st.key} className="hover:bg-light-surface-container-low">
                  <td className="px-gutter-lg py-3 font-label font-semibold text-light-on-surface">{st.key}</td>
                  <td className="px-gutter-md py-3 font-mono text-right">{st.trades}</td>
                  <td className="px-gutter-md py-3 font-mono text-right">{st.winRate}%</td>
                  <td className="px-gutter-md py-3 font-mono text-right text-light-primary font-semibold">{st.profitFactor}</td>
                  <td className={`px-gutter-md py-3 font-mono text-right font-semibold ${st.avgRR >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {st.avgRR >= 0 ? '+' : ''}{st.avgRR}R
                  </td>
                  <td className={`px-gutter-md py-3 font-mono text-right ${st.expectancyDollar >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {st.expectancyDollar >= 0 ? '+' : '-'}${Math.abs(st.expectancyDollar).toFixed(2)}
                  </td>
                  <td className={`px-gutter-lg py-3 font-mono font-bold text-right ${st.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {st.netPnl >= 0 ? '+' : '-'}${Math.abs(st.netPnl).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {/* Risk Intelligence & Entry/Exit Quality + Drawdown Recovery */}
      {riskIntel && (
        <section id="risk-intel" className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
          <article className="lg:col-span-7 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface">Risk &amp; Execution Quality Intelligence</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Planned vs realized execution, SL/TP coverage &amp; risk probabilities</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-gutter-sm">
              <div className="p-3 rounded-xl bg-light-surface-container-low">
                <span className="font-label text-[10px] text-light-on-surface-variant uppercase">SL Coverage</span>
                <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5">{riskIntel.slCoveragePct}%</p>
                <span className="font-mono text-[10px] text-light-on-surface-variant">{riskIntel.noSlCount} without SL</span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low">
                <span className="font-label text-[10px] text-light-on-surface-variant uppercase">TP Coverage</span>
                <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5">{riskIntel.tpCoveragePct}%</p>
                <span className="font-mono text-[10px] text-light-on-surface-variant">{riskIntel.earlyExitCount} early exits</span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low">
                <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Risk Consistency</span>
                <p className="font-mono text-title-md font-bold text-light-primary mt-0.5">{riskIntel.riskConsistencyScore}/100</p>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low">
                <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Planned vs Actual R</span>
                <p className="font-mono text-title-md font-bold text-light-on-surface mt-0.5">
                  {riskIntel.avgPlannedRR}R / <span className={riskIntel.avgRealizedRR >= 0 ? 'text-success' : 'text-light-error'}>{riskIntel.avgRealizedRR}R</span>
                </p>
                <span className="font-mono text-[10px] text-light-on-surface-variant">Capture {riskIntel.captureEfficiencyPct}%</span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low">
                <span className="font-label text-[10px] text-light-on-surface-variant uppercase">3-Loss Streak Prob.</span>
                <p className="font-mono text-title-md font-bold text-warning mt-0.5">{riskIntel.consecutiveLossProbPct}%</p>
                <span className="font-mono text-[10px] text-light-on-surface-variant">Next 20 trades (est.)</span>
              </div>
              <div className="p-3 rounded-xl bg-light-surface-container-low">
                <span className="font-label text-[10px] text-light-on-surface-variant uppercase">Risk of Ruin (Est.)</span>
                <p className={`font-mono text-title-md font-bold mt-0.5 ${riskIntel.riskOfRuinPct > 20 ? 'text-light-error' : 'text-success'}`}>
                  {riskIntel.riskOfRuinPct}%
                </p>
                <span className="font-mono text-[10px] text-light-on-surface-variant">10R drawdown est.</span>
              </div>
            </div>
          </article>

          <article className="lg:col-span-5 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-md text-light-on-surface">Drawdown Recovery Episodes</h2>
              <p className="font-body text-[12px] text-light-on-surface-variant">Depth and recovery length across drawdown cycles</p>
            </div>
            {ddPeriods.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">No drawdown episodes recorded yet.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {ddPeriods.map((ep, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between text-[12px]">
                    <div>
                      <span className="font-mono font-semibold text-light-on-surface">{ep.startLabel} → {ep.endLabel}</span>
                      <span className="block font-body text-[11px] text-light-on-surface-variant">
                        {ep.durationTrades} trade(s) • {ep.recovered ? 'Recovered' : 'Active'}
                      </span>
                    </div>
                    <span className="font-mono font-bold text-light-error">-{ep.depthPct}%</span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>
      )}

      {/* Day × Hour Trading Heatmap & Monte Carlo Simulation Side-by-Side */}
      {((heatmap && heatmap.cells.length > 0) || monteCarlo) && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-lg items-stretch">
          {heatmap && heatmap.cells.length > 0 && (
            <section id="trading-heatmap" className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-title text-title-md text-light-on-surface">Trading Heatmap (Day × Hour UTC)</h2>
                  <p className="font-body text-[12px] text-light-on-surface-variant">Best &amp; weakest day/time windows</p>
                </div>
                <div className="flex items-center gap-2.5 text-[11px] font-label text-light-on-surface-variant">
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-light-error/80" />Loss</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-light-surface-container" />None</span>
                  <span className="inline-flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-success/80" />Profit</span>
                </div>
              </div>

              <div className="min-w-[380px]">
                <div className="grid grid-cols-7 gap-1 mb-1">
                  <div />
                  {heatmap.blocks.map((b) => (
                    <div key={b} className="text-center font-mono text-[10px] text-light-on-surface-variant font-semibold">
                      {b}
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  {heatmap.days.map((d) => (
                    <div key={d} className="grid grid-cols-7 gap-1 items-center">
                      <span className="font-label text-[11px] font-semibold text-light-on-surface-variant">{d}</span>
                      {heatmap.blocks.map((b) => {
                        const cell = heatmap.cells.find((c) => c.day === d && c.block === b);
                        const has = cell && cell.trades > 0;
                        const bg = !has
                          ? 'bg-light-surface-container-low text-light-on-surface-variant/40'
                          : cell.netPnl > 0
                          ? 'bg-success-container text-on-success-container border border-success/30'
                          : cell.netPnl < 0
                          ? 'bg-light-error-container text-light-on-error-container border border-light-error/30'
                          : 'bg-warning-container text-on-warning-container';
                        return (
                          <div
                            key={b}
                            title={
                              has
                                ? `${d} ${b} UTC: ${cell.netPnl >= 0 ? '+' : '-'}$${Math.abs(cell.netPnl).toFixed(2)} (${cell.trades} trades, ${cell.winRate}% WR)`
                                : `${d} ${b} UTC: No trades`
                            }
                            className={`h-9 rounded-lg flex flex-col items-center justify-center font-mono text-[9px] font-semibold leading-tight ${bg}`}
                          >
                            {has ? (
                              <>
                                <span>{cell.netPnl >= 0 ? '+' : '-'}${Math.abs(cell.netPnl).toFixed(0)}</span>
                                <span className="text-[8px] opacity-75">{cell.trades}tr</span>
                              </>
                            ) : (
                              '—'
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {monteCarlo && (
            <section id="monte-carlo" className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-gutter-md">
              <div className="flex flex-col gap-2">
                <div>
                  <h2 className="font-title text-title-md text-light-on-surface">
                    Monte Carlo Simulation ({monteCarlo.simulations} × {monteCarlo.horizonTrades})
                  </h2>
                  <p className="font-body text-[12px] text-light-on-surface-variant">
                    Bootstrap projection from historical trades — estimate, not a guarantee
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                  <span className="px-2.5 py-0.5 rounded-full bg-light-error-container text-light-on-error-container">
                    P10: ${monteCarlo.p10Equity.toLocaleString('en-US')}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E6F0FF] text-[#1D6FF2] font-bold">
                    Median: ${monteCarlo.medianEndingEquity.toLocaleString('en-US')}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container">
                    P90: ${monteCarlo.p90Equity.toLocaleString('en-US')}
                  </span>
                </div>
              </div>

              {(() => {
                const allVals = monteCarlo.samplePaths.flat();
                const minV = Math.min(...allVals);
                const maxV = Math.max(...allVals);
                const span = Math.max(1, maxV - minV);
                const colors = ['#6366F1', '#1D6FF2', '#0EA96B', '#F59E0B', '#EC4899', '#14B8A6', '#8B5CF6', '#3B82F6'];
                const pathLen = monteCarlo.samplePaths[0]?.length || 1;
                const activeStep = mcHoverStep != null ? Math.min(pathLen - 1, Math.max(0, mcHoverStep)) : null;
                const activeX = activeStep != null ? 66 + (activeStep / Math.max(1, pathLen - 1)) * 560 : 0;
                const stepVals =
                  activeStep != null
                    ? monteCarlo.samplePaths.map((p) => p[activeStep] ?? monteCarlo.startEquity).sort((a, b) => a - b)
                    : [];
                const stepMin = stepVals.length > 0 ? stepVals[0] : 0;
                const stepMax = stepVals.length > 0 ? stepVals[stepVals.length - 1] : 0;
                const stepMed = stepVals.length > 0 ? stepVals[Math.floor(stepVals.length / 2)] : 0;
                const stepDeltaPct =
                  activeStep != null && monteCarlo.startEquity > 0
                    ? (((stepMed - monteCarlo.startEquity) / monteCarlo.startEquity) * 100).toFixed(2)
                    : '0.00';

                return (
                  <div className="relative w-full">
                    <svg
                      viewBox="0 0 640 210"
                      className="w-full h-60 cursor-crosshair select-none"
                      role="img"
                      aria-label="Monte Carlo equity simulation paths"
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        if (!rect.width || pathLen < 2) return;
                        const rawX = ((e.clientX - rect.left) / rect.width) * 640;
                        const clampedX = Math.max(66, Math.min(626, rawX));
                        const stepIdx = Math.round(((clampedX - 66) / 560) * (pathLen - 1));
                        setMcHoverStep(stepIdx);
                      }}
                      onMouseLeave={() => setMcHoverStep(null)}
                    >
                      {[24, 108, 192].map((y, idx) => {
                        const val = idx === 0 ? maxV : idx === 1 ? minV + span * 0.5 : minV;
                        return (
                          <g key={y}>
                            <text x="4" y={y + 4} fill="#64748B" fontSize="11" fontFamily="Red Hat Mono, monospace">
                              ${val.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                            </text>
                            <line x1="66" y1={y} x2="626" y2={y} stroke="#DCE7F7" strokeOpacity="0.6" strokeDasharray="4 4" />
                          </g>
                        );
                      })}
                      {monteCarlo.samplePaths.map((path, pIdx) => {
                        const pts = path
                          .map((v, stepIdx) => {
                            const x = 66 + (stepIdx / Math.max(1, path.length - 1)) * 560;
                            const y = 192 - ((v - minV) / span) * 168;
                            return `${x.toFixed(1)},${y.toFixed(1)}`;
                          })
                          .join(' ');
                        return (
                          <polyline
                            key={pIdx}
                            fill="none"
                            stroke={colors[pIdx % colors.length]}
                            strokeOpacity={activeStep != null ? '0.85' : '0.7'}
                            strokeWidth="2"
                            points={pts}
                          />
                        );
                      })}
                      {activeStep != null && (
                        <g pointerEvents="none">
                          <line x1={activeX} y1="18" x2={activeX} y2="196" stroke="#94A3B8" strokeWidth="1.2" strokeDasharray="3 3" />
                          {monteCarlo.samplePaths.map((path, pIdx) => {
                            const v = path[activeStep] ?? monteCarlo.startEquity;
                            const cy = 192 - ((v - minV) / span) * 168;
                            return (
                              <circle
                                key={pIdx}
                                cx={activeX}
                                cy={cy}
                                r="3.8"
                                fill={colors[pIdx % colors.length]}
                                stroke="#FFFFFF"
                                strokeWidth="1.5"
                              />
                            );
                          })}
                        </g>
                      )}
                    </svg>

                    {activeStep != null && (
                      <div
                        className="pointer-events-none absolute top-2 z-10 px-3 py-2 rounded-xl bg-light-inverse-surface text-light-inverse-on-surface shadow-lg border border-white/10 font-mono text-[11px] whitespace-nowrap"
                        style={{
                          left: activeX > 380 ? undefined : `${Math.min(72, Math.max(12, (activeX / 640) * 100 + 2))}%`,
                          right: activeX > 380 ? `${Math.max(4, ((640 - activeX) / 640) * 100 + 2)}%` : undefined,
                        }}
                      >
                        <div className="font-bold text-[11px] mb-1">
                          {activeStep === 0 ? 'Start Equity' : `Trade +${activeStep} of ${pathLen - 1}`}
                          <span className={`ml-2 ${Number(stepDeltaPct) >= 0 ? 'text-[#6FDD87]' : 'text-[#FFB4AB]'}`}>
                            {Number(stepDeltaPct) >= 0 ? '+' : ''}{stepDeltaPct}%
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5 text-[10px] opacity-90">
                          <span>Best Path: <strong className="text-[#6FDD87]">${stepMax.toLocaleString('en-US', { maximumFractionDigits: 0 })}</strong></span>
                          <span>Median: <strong>${stepMed.toLocaleString('en-US', { maximumFractionDigits: 0 })}</strong></span>
                          <span>Worst Path: <strong className="text-[#FFB4AB]">${stepMin.toLocaleString('en-US', { maximumFractionDigits: 0 })}</strong></span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          )}
        </div>
      )}

      {/* Prop-Firm Rule Metrics, Gross vs Net Fee Drag & Excursion (MAE/MFE Proxy) */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg items-stretch">
        {/* Prop-Firm Rule Metrics */}
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Prop-Firm Rule Metrics</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Daily DD, Max DD &amp; Consistency Rule %</p>
          </div>
          {propMetrics.length > 0 ? (
            <div className="flex flex-col gap-2.5 text-[12px] font-mono">
              {(() => {
                const pm = propMetrics[0];
                const consistPct = s?.consistencyRulePct ?? 0;
                return (
                  <>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-light-on-surface-variant">Daily DD Used</span>
                        <strong>${pm.dailyLossUsedAmt.toFixed(0)} / ${pm.dailyLimitAmt.toFixed(0)} ({pm.dailyLossUsedPct}%)</strong>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div className="h-full bg-light-primary rounded-full" style={{ width: `${Math.min(100, pm.dailyLossUsedPct)}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-light-on-surface-variant">Max DD Used</span>
                        <strong>${pm.maxDdUsedAmt.toFixed(0)} / ${pm.maxDdLimitAmt.toFixed(0)} ({pm.maxDdUsedPct}%)</strong>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div className="h-full bg-light-error rounded-full" style={{ width: `${Math.min(100, pm.maxDdUsedPct)}%` }} />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-light-on-surface-variant">Consistency Rule %</span>
                        <strong className={consistPct > 40 ? 'text-warning' : 'text-success'}>{consistPct}%</strong>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div className={`h-full rounded-full ${consistPct > 40 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${Math.min(100, consistPct)}%` }} />
                      </div>
                      <span className="text-[10px] text-light-on-surface-variant">Best winning day ÷ total winning days</span>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : (
            <p className="font-body text-[12px] text-light-on-surface-variant">
              Consistency Rule: <strong className="font-mono">{s?.consistencyRulePct ?? 0}%</strong>
            </p>
          )}
        </article>

        {/* Gross vs Net P&L Breakdown */}
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Gross vs. Net P&amp;L &amp; Fee Drag</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Commission &amp; swap impact on realized edge</p>
          </div>
          {data?.feeBreakdown ? (
            <div className="flex flex-col gap-2 font-mono text-[12px]">
              <div className="flex justify-between p-2 rounded-xl bg-light-surface-container-low">
                <span className="text-light-on-surface-variant">Gross (Before Fees)</span>
                <strong className={data.feeBreakdown.grossBeforeFees >= 0 ? 'text-success' : 'text-light-error'}>
                  {data.feeBreakdown.grossBeforeFees >= 0 ? '+' : '-'}${Math.abs(data.feeBreakdown.grossBeforeFees).toFixed(2)}
                </strong>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-light-surface-container-low">
                <span className="text-light-on-surface-variant">Commission / Swap</span>
                <strong className="text-light-error">
                  ${data.feeBreakdown.commission.toFixed(2)} / ${data.feeBreakdown.swap.toFixed(2)}
                </strong>
              </div>
              <div className="flex justify-between p-2 rounded-xl bg-light-surface-container-low">
                <span className="text-light-on-surface-variant">Net P&amp;L (After Fees)</span>
                <strong className={data.feeBreakdown.netAfterFees >= 0 ? 'text-success' : 'text-light-error'}>
                  {data.feeBreakdown.netAfterFees >= 0 ? '+' : '-'}${Math.abs(data.feeBreakdown.netAfterFees).toFixed(2)}
                </strong>
              </div>
              <div className="flex justify-between items-center pt-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Fee Drag %</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${data.feeBreakdown.feeDragPct > 15 ? 'bg-light-error-container text-light-on-error-container' : 'bg-[#E6F0FF] text-[#1D6FF2]'}`}>
                  {data.feeBreakdown.feeDragPct}% of gross wins
                </span>
              </div>
            </div>
          ) : (
            <p className="font-body text-[12px] text-light-on-surface-variant">No fee data recorded yet.</p>
          )}
        </article>

        {/* MAE / MFE Excursion Proxy */}
        <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">MAE / MFE Excursion Analysis</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Realized excursion from entry, exit, SL &amp; TP</p>
          </div>
          {data?.excursionProxy ? (
            <div className="grid grid-cols-2 gap-2 text-[12px] font-mono">
              <div className="p-2.5 rounded-xl bg-light-error-container/40">
                <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Avg Adverse (Loss)</span>
                <strong className="text-light-error">-{data.excursionProxy.avgLossPips} pips</strong>
                <span className="block text-[10px] text-light-on-surface-variant">{data.excursionProxy.avgLossR}R avg</span>
              </div>
              <div className="p-2.5 rounded-xl bg-success-container/40">
                <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Avg Favorable (Win)</span>
                <strong className="text-success">+{data.excursionProxy.avgWinPips} pips</strong>
                <span className="block text-[10px] text-light-on-surface-variant">+{data.excursionProxy.avgWinR}R avg</span>
              </div>
              <div className="p-2.5 rounded-xl bg-light-surface-container-low">
                <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">SL Utilization</span>
                <strong>{data.excursionProxy.slUtilizationPct}%</strong>
              </div>
              <div className="p-2.5 rounded-xl bg-light-surface-container-low">
                <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">TP Capture</span>
                <strong className="text-light-primary">{data.excursionProxy.tpCapturePct}%</strong>
              </div>
            </div>
          ) : (
            <p className="font-body text-[12px] text-light-on-surface-variant">No excursion data yet.</p>
          )}
          <span className="text-[10px] text-light-on-surface-variant">
            Proxy from entry/exit/SL/TP levels; live intratrade tick MAE/MFE requires EA excursion logging.
          </span>
        </article>
      </section>

      {/* Risk % Distribution, R Benchmark Simulation & Performance by Tag */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Risk % Distribution</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Position sizing consistency across trades</p>
          </div>
          {(() => {
            const rDistRisk = data?.riskDistribution || [];
            const maxRiskCnt = Math.max(1, ...rDistRisk.map((x) => x.count));
            return (
              <div className="grid grid-cols-5 gap-2 items-end h-32 pt-3">
                {rDistRisk.map((b) => (
                  <div key={b.key} className="flex flex-col items-center justify-end gap-1">
                    <span className="font-mono text-[10px] font-semibold">{b.count}</span>
                    <div
                      style={{ height: `${Math.max(6, Math.round((b.count / maxRiskCnt) * 76))}px` }}
                      className="w-full max-w-[32px] rounded-t-md bg-light-primary"
                    />
                    <span className="font-mono text-[9px] text-light-on-surface-variant text-center">{b.key}</span>
                  </div>
                ))}
              </div>
            );
          })()}
        </article>

        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col justify-between gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">R Benchmark Simulation</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Actual R vs fixed 1R / 2R / 3R TP targets (est.)</p>
          </div>
          {data?.rBenchmark ? (
            (() => {
              const items = [
                { label: 'Actual R', val: data.rBenchmark.actualTotalR, color: 'bg-light-primary' },
                { label: 'Fixed 1R TP', val: data.rBenchmark.fixed1R, color: 'bg-success' },
                { label: 'Fixed 2R TP', val: data.rBenchmark.fixed2R, color: 'bg-[#6366F1]' },
                { label: 'Fixed 3R TP', val: data.rBenchmark.fixed3R, color: 'bg-warning' },
              ];
              const maxAbs = Math.max(1, ...items.map((i) => Math.abs(i.val)));
              return (
                <div className="flex flex-col gap-2">
                  {items.map((i) => (
                    <div key={i.label} className="flex flex-col gap-0.5 text-[11px]">
                      <div className="flex justify-between font-mono">
                        <span className="text-light-on-surface-variant">{i.label}</span>
                        <strong className={i.val >= 0 ? 'text-success' : 'text-light-error'}>
                          {i.val >= 0 ? '+' : ''}{i.val}R
                        </strong>
                      </div>
                      <div className="h-2 rounded-full bg-light-surface-container overflow-hidden">
                        <div className={`h-full rounded-full ${i.color}`} style={{ width: `${Math.max(5, Math.round((Math.abs(i.val) / maxAbs) * 100))}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()
          ) : (
            <p className="font-body text-[12px] text-light-on-surface-variant">No R-multiple data yet.</p>
          )}
        </article>

        <article className="lg:col-span-4 p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-3">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Performance by Tag</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Setups, mindsets &amp; confluence tags</p>
          </div>
          {tagPerf.length === 0 ? (
            <p className="font-body text-[12px] text-light-on-surface-variant">Tag trades in Journal to see breakdown.</p>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto pr-1">
              {tagPerf.slice(0, 8).map((tg) => (
                <div key={`${tg.category}-${tg.label}`} className="flex items-center justify-between p-2 rounded-xl bg-light-surface-container-low text-[11px]">
                  <span className="truncate">
                    <span className="font-label text-[9px] uppercase text-light-on-surface-variant mr-1">{tg.category}</span>
                    <strong>{tg.label}</strong> ({tg.winRate}%)
                  </span>
                  <span className={`font-mono font-bold shrink-0 ${tg.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                    {tg.netPnl >= 0 ? '+' : '-'}${Math.abs(tg.netPnl).toFixed(0)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      {/* Compact Monthly Daily P&L Calendar Heatmap */}
      <section className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Daily P&amp;L Calendar Heatmap</h2>
            <p className="font-body text-[11px] text-light-on-surface-variant">Monthly trading grid synced with your global filters</p>
          </div>
          <div className="flex items-center gap-2 font-mono text-[12px]">
            <button
              type="button"
              onClick={() =>
                setCalMonth((c) => (c.month === 0 ? { year: c.year - 1, month: 11 } : { year: c.year, month: c.month - 1 }))
              }
              className="px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low"
            >
              ‹
            </button>
            <strong className="min-w-[82px] text-center">
              {calMonth.year}-{String(calMonth.month + 1).padStart(2, '0')}
            </strong>
            <button
              type="button"
              onClick={() =>
                setCalMonth((c) => (c.month === 11 ? { year: c.year + 1, month: 0 } : { year: c.year, month: c.month + 1 }))
              }
              className="px-2.5 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-low"
            >
              ›
            </button>
          </div>
        </div>

        {(() => {
          const firstDay = new Date(Date.UTC(calMonth.year, calMonth.month, 1)).getUTCDay();
          const daysInMonth = new Date(Date.UTC(calMonth.year, calMonth.month + 1, 0)).getUTCDate();
          const cells: Array<{ d: number | null; key: string }> = [];
          for (let i = 0; i < firstDay; i++) cells.push({ d: null, key: `pad-${i}` });
          for (let d = 1; d <= daysInMonth; d++) {
            const key = `${calMonth.year}-${String(calMonth.month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            cells.push({ d, key });
          }
          return (
            <div className="grid grid-cols-7 gap-1">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => (
                <div key={w} className="text-center font-label text-[10px] text-light-on-surface-variant uppercase py-1">{w}</div>
              ))}
              {cells.map((c) => {
                if (!c.d) return <div key={c.key} className="h-11 rounded-lg bg-light-surface-container-low/30" />;
                const info = dailyCalendarMap.get(c.key);
                const bg = !info
                  ? 'bg-light-surface-container-low text-light-on-surface-variant/50'
                  : info.pnl > 0
                  ? 'bg-success-container text-on-success-container border border-success/30'
                  : info.pnl < 0
                  ? 'bg-light-error-container text-light-on-error-container border border-light-error/30'
                  : 'bg-warning-container text-on-warning-container';
                return (
                  <div
                    key={c.key}
                    title={info ? `${c.key}: ${info.pnl >= 0 ? '+' : '-'}$${Math.abs(info.pnl).toFixed(2)} (${info.trades} tr)` : c.key}
                    className={`h-11 p-1 rounded-lg flex flex-col items-center justify-center font-mono text-[10px] ${bg}`}
                  >
                    <span className="opacity-70 text-[9px]">{c.d}</span>
                    {info && (
                      <strong className="text-[10px] leading-tight">
                        {info.pnl >= 0 ? '+' : '-'}${Math.abs(info.pnl).toFixed(0)}
                      </strong>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>

      {/* Currency Pair Table */}
      <div className="overflow-x-auto rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between">
          <h2 className="font-title text-title-md text-light-on-surface">Performance by Currency Pair</h2>
          <Link to="/journal" className="font-label text-[12px] text-light-primary hover:underline">
            View All Trades →
          </Link>
        </div>
        <table className="w-full text-left border-collapse">
          <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
            <tr>
              <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Trades</th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Win Rate</th>
              <th className="px-gutter-md py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Expectancy</th>
              <th className="px-gutter-lg py-gutter-sm font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-outline-variant">
            {byPair.map((row) => (
              <tr key={row.key}>
                <td className="px-gutter-lg py-3 font-mono text-mono-md font-semibold text-light-on-surface">{row.key}</td>
                <td className="px-gutter-md py-3 font-mono text-mono-md text-right">{row.trades}</td>
                <td className="px-gutter-md py-3 font-mono text-mono-md text-right">{row.winRate}%</td>
                <td className={`px-gutter-md py-3 font-mono text-mono-md font-semibold text-right ${row.expectancyR >= 0 ? 'text-success' : 'text-light-error'}`}>
                  {row.expectancyR >= 0 ? '+' : ''}{row.expectancyR}R
                </td>
                <td className={`px-gutter-lg py-3 font-mono text-mono-md font-semibold text-right ${row.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                  {row.netPnl >= 0 ? '+' : '-'}${Math.abs(row.netPnl).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Step-by-Step Trade-by-Trade Analysis */}
      <section className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <div>
            <h2 className="font-title text-title-md text-light-on-surface">Step-by-Step Trade Progression ({steps.length})</h2>
            <p className="font-body text-[12px] text-light-on-surface-variant">Every single trade in chronological order with running equity, win rate, and drawdown</p>
          </div>
          <div className="flex items-center gap-1 bg-light-surface-container-low p-1 rounded-full border border-light-outline-variant">
            <button
              type="button"
              onClick={() => setStepView('cards')}
              className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                stepView === 'cards' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
              }`}
            >
              Cards
            </button>
            <button
              type="button"
              onClick={() => setStepView('table')}
              className={`px-3 py-1 rounded-full font-label text-[11px] transition-colors ${
                stepView === 'table' ? 'bg-light-primary text-white' : 'text-light-on-surface-variant'
              }`}
            >
              Table
            </button>
          </div>
        </div>

        {steps.length === 0 ? (
          <div className="p-gutter-xl text-center font-body text-body-sm text-light-on-surface-variant">
            No closed trades in this range.
          </div>
        ) : stepView === 'cards' ? (
          <div className="p-gutter-lg grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
            {pagedSteps.map((st) => {
              const isWin = st.netPnl > 0;
              const isLoss = st.netPnl < 0;
              const accentBorder = isWin
                ? 'border-l-4 border-l-success'
                : isLoss
                ? 'border-l-4 border-l-light-error'
                : 'border-l-4 border-l-light-outline-variant';

              return (
                <article
                  key={st.id}
                  className={`p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant ${accentBorder} shadow-sm hover:shadow-md hover:border-light-primary/40 transition-all flex flex-col gap-3`}
                >
                  {/* Card Header: Step, Symbol, Direction & Net P&L */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md bg-light-surface-container-low font-mono text-[11px] font-semibold text-light-on-surface-variant">
                          #{st.step}
                        </span>
                        <span className="font-mono text-title-md font-bold text-light-on-surface">
                          {st.symbol}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-label font-semibold ${
                            st.direction === 'LONG'
                              ? 'bg-success-container text-on-success-container'
                              : 'bg-light-error-container text-light-on-error-container'
                          }`}
                        >
                          {st.direction}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-light-on-surface-variant">
                        Closed {st.date}
                      </span>
                    </div>

                    <div className="text-right">
                      <p
                        className={`font-mono text-title-md font-bold tabular-nums ${
                          isWin ? 'text-success' : isLoss ? 'text-light-error' : 'text-light-on-surface-variant'
                        }`}
                      >
                        {st.netPnl >= 0 ? '+' : '-'}${Math.abs(st.netPnl).toFixed(2)}
                      </p>
                      {st.rMultiple !== 0 && (
                        <span
                          className={`inline-block font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                            st.rMultiple > 0
                              ? 'bg-success-container/60 text-on-success-container'
                              : 'bg-light-error-container/60 text-light-on-error-container'
                          }`}
                        >
                          {st.rMultiple > 0 ? '+' : ''}
                          {st.rMultiple.toFixed(2)}R
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Metrics Strip */}
                  <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-light-surface-container-low">
                    <div>
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Equity</span>
                      <span className="font-mono text-[12px] font-semibold text-light-on-surface tabular-nums">
                        ${st.cumulativeEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div>
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Running WR</span>
                      <span className="font-mono text-[12px] font-semibold text-light-primary tabular-nums">
                        {st.runningWinRate}%
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block font-label text-[10px] text-light-on-surface-variant uppercase">Drawdown</span>
                      <span
                        className={`font-mono text-[12px] font-semibold tabular-nums ${
                          st.drawdownPct > 0 ? 'text-light-error' : 'text-success'
                        }`}
                      >
                        {st.drawdownPct > 0 ? `-${st.drawdownPct}%` : '0%'}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase">Step</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase">Closed</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase">Pair</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase">Side</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Net P&amp;L</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Running WR</th>
                  <th className="px-gutter-md py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Drawdown</th>
                  <th className="px-gutter-lg py-2 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Equity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {pagedSteps.map((st) => (
                  <tr key={st.id} className="hover:bg-light-surface-container-low">
                    <td className="px-gutter-md py-2.5 font-mono text-mono-sm text-light-on-surface-variant">#{st.step}</td>
                    <td className="px-gutter-md py-2.5 font-mono text-[12px] text-light-on-surface-variant">{st.date}</td>
                    <td className="px-gutter-md py-2.5 font-mono text-mono-sm font-semibold text-light-on-surface">{st.symbol}</td>
                    <td className="px-gutter-md py-2.5">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-label ${st.direction === 'LONG' ? 'bg-success-container text-on-success-container' : 'bg-light-error-container text-light-on-error-container'}`}>
                        {st.direction}
                      </span>
                    </td>
                    <td className={`px-gutter-md py-2.5 font-mono text-mono-sm font-semibold text-right ${st.netPnl >= 0 ? 'text-success' : 'text-light-error'}`}>
                      {st.netPnl >= 0 ? '+' : '-'}${Math.abs(st.netPnl).toFixed(2)}
                    </td>
                    <td className="px-gutter-md py-2.5 font-mono text-mono-sm text-right">{st.runningWinRate}%</td>
                    <td className="px-gutter-md py-2.5 font-mono text-mono-sm text-light-error text-right">-{st.drawdownPct}%</td>
                    <td className="px-gutter-lg py-2.5 font-mono text-mono-sm font-semibold text-right">
                      ${st.cumulativeEquity.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {steps.length > STEP_PAGE_SIZE && (
          <div className="px-gutter-lg py-3 border-t border-light-outline-variant bg-light-surface-container-low/50 flex flex-wrap items-center justify-between gap-2 text-[12px] font-mono">
            <span className="text-light-on-surface-variant">
              Showing {(safeStepPage - 1) * STEP_PAGE_SIZE + 1}–{Math.min(safeStepPage * STEP_PAGE_SIZE, steps.length)} of {steps.length} trades
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeStepPage <= 1}
                onClick={() => setStepPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-[11px] disabled:opacity-40"
              >
                ← Prev
              </button>
              <span className="text-light-on-surface font-semibold">
                Page {safeStepPage} / {totalStepPages}
              </span>
              <button
                type="button"
                disabled={safeStepPage >= totalStepPages}
                onClick={() => setStepPage((p) => Math.min(totalStepPages, p + 1))}
                className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-[11px] disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </section>
    </WorkspaceShell>
  );
};
