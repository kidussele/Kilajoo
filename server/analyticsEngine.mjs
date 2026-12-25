export function computeAnalytics(trades, startingBalance = 100000) {
  const closedTrades = trades.filter((t) => t.status === 'closed' || t.status === 'partial');
  const sorted = [...closedTrades].sort(
    (a, b) => new Date(a.closed_at || a.opened_at).getTime() - new Date(b.closed_at || b.opened_at).getTime()
  );

  const totalTrades = sorted.length;
  const wins = sorted.filter((t) => Number(t.net_pnl) > 0);
  const losses = sorted.filter((t) => Number(t.net_pnl) < 0);
  const breakEven = sorted.filter((t) => Number(t.net_pnl) === 0);

  const netPnl = Number(sorted.reduce((s, t) => s + Number(t.net_pnl || 0), 0).toFixed(2));
  const grossProfit = Number(wins.reduce((s, t) => s + Number(t.net_pnl || 0), 0).toFixed(2));
  const grossLoss = Number(Math.abs(losses.reduce((s, t) => s + Number(t.net_pnl || 0), 0)).toFixed(2));
  const totalCommission = Number(sorted.reduce((s, t) => s + Number(t.commission || 0), 0).toFixed(2));
  const totalSwap = Number(sorted.reduce((s, t) => s + Number(t.swap || 0), 0).toFixed(2));
  const totalVolume = Number(sorted.reduce((s, t) => s + Number(t.volume || 0), 0).toFixed(2));

  const winRate = totalTrades > 0 ? Number(((wins.length / totalTrades) * 100).toFixed(1)) : 0;
  const profitFactor =
    grossLoss > 0 ? Number((grossProfit / grossLoss).toFixed(2)) : grossProfit > 0 ? 99.99 : 0;

  const avgWin = wins.length > 0 ? grossProfit / wins.length : 0;
  const avgLoss = losses.length > 0 ? grossLoss / losses.length : 0;
  const avgWinLossRatio = avgLoss > 0 ? Number((avgWin / avgLoss).toFixed(2)) : avgWin > 0 ? 99.99 : 0;

  const expectancyDollar = totalTrades > 0 ? Number((netPnl / totalTrades).toFixed(2)) : 0;
  const avgR =
    totalTrades > 0
      ? Number((sorted.reduce((s, t) => s + Number(t.r_multiple || 0), 0) / totalTrades).toFixed(2))
      : 0;

  const avgHoldingMinutes =
    totalTrades > 0
      ? Math.round(sorted.reduce((s, t) => s + Number(t.holding_minutes || 0), 0) / totalTrades)
      : 0;
  const avgWinHoldingMinutes =
    wins.length > 0
      ? Math.round(wins.reduce((s, t) => s + Number(t.holding_minutes || 0), 0) / wins.length)
      : 0;
  const avgLossHoldingMinutes =
    losses.length > 0
      ? Math.round(losses.reduce((s, t) => s + Number(t.holding_minutes || 0), 0) / losses.length)
      : 0;

  // System Quality Number (SQN), Sharpe, Sortino & Best/Worst
  let bestTrade = 0;
  let worstTrade = 0;
  if (totalTrades > 0) {
    bestTrade = Math.max(...sorted.map((t) => Number(t.net_pnl || 0)));
    worstTrade = Math.min(...sorted.map((t) => Number(t.net_pnl || 0)));
  }
  const meanPnl = totalTrades > 0 ? netPnl / totalTrades : 0;
  const variance =
    totalTrades > 1
      ? sorted.reduce((s, t) => s + Math.pow(Number(t.net_pnl || 0) - meanPnl, 2), 0) / (totalTrades - 1)
      : 0;
  const stdDev = Math.sqrt(variance);
  const sqn = stdDev > 0 && totalTrades > 0 ? Number(((Math.sqrt(totalTrades) * meanPnl) / stdDev).toFixed(2)) : 0;
  const sharpeRatio = stdDev > 0 && totalTrades > 0 ? Number((meanPnl / stdDev).toFixed(2)) : 0;
  const downsideSqSum = sorted.reduce((s, t) => {
    const p = Number(t.net_pnl || 0);
    return p < 0 ? s + p * p : s;
  }, 0);
  const downsideDev = totalTrades > 1 ? Math.sqrt(downsideSqSum / (totalTrades - 1)) : 0;
  const sortinoRatio = downsideDev > 0 && totalTrades > 0 ? Number((meanPnl / downsideDev).toFixed(2)) : 0;

  // Equity curve, Drawdown, Streaks & Step-by-step progression
  let equity = startingBalance;
  let peak = startingBalance;
  let maxDrawdownAmt = 0;
  let maxDrawdownPct = 0;

  const equityCurve = [
    {
      label: 'Start',
      date: sorted[0]?.opened_at || new Date().toISOString(),
      equity: Number(equity.toFixed(2)),
      drawdownPct: 0,
    },
  ];

  let currentLossStreak = 0;
  let maxConsecutiveLosses = 0;
  let currentWinStreak = 0;
  let maxConsecutiveWins = 0;
  let runningWins = 0;
  const stepProgression = [];

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const pnl = Number(t.net_pnl || 0);
    equity += pnl;
    if (equity > peak) peak = equity;
    const ddAmt = peak - equity;
    const ddPct = peak > 0 ? (ddAmt / peak) * 100 : 0;
    if (ddAmt > maxDrawdownAmt) maxDrawdownAmt = ddAmt;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

    if (pnl < 0) {
      currentLossStreak += 1;
      currentWinStreak = 0;
      if (currentLossStreak > maxConsecutiveLosses) maxConsecutiveLosses = currentLossStreak;
    } else if (pnl > 0) {
      runningWins += 1;
      currentWinStreak += 1;
      currentLossStreak = 0;
      if (currentWinStreak > maxConsecutiveWins) maxConsecutiveWins = currentWinStreak;
    }

    equityCurve.push({
      label: (t.closed_at || t.opened_at || '').slice(0, 10),
      date: t.closed_at || t.opened_at,
      equity: Number(equity.toFixed(2)),
      drawdownPct: Number(ddPct.toFixed(2)),
    });

    stepProgression.push({
      step: i + 1,
      id: t.id,
      date: (t.closed_at || t.opened_at || '').slice(0, 16).replace('T', ' '),
      symbol: t.symbol,
      direction: t.direction,
      netPnl: Number(pnl.toFixed(2)),
      rMultiple: Number(Number(t.r_multiple || 0).toFixed(2)),
      cumulativeEquity: Number(equity.toFixed(2)),
      drawdownPct: Number(ddPct.toFixed(2)),
      runningWinRate: Number(((runningWins / (i + 1)) * 100).toFixed(1)),
    });
  }

  // Groupings helper
  const groupBy = (keyFn) => {
    const map = new Map();
    for (const t of sorted) {
      const k = keyFn(t) || 'Unknown';
      const cur = map.get(k) || { key: k, trades: 0, wins: 0, netPnl: 0, totalR: 0 };
      cur.trades += 1;
      if (Number(t.net_pnl) > 0) cur.wins += 1;
      cur.netPnl += Number(t.net_pnl || 0);
      cur.totalR += Number(t.r_multiple || 0);
      map.set(k, cur);
    }
    return Array.from(map.values()).map((g) => ({
      ...g,
      netPnl: Number(g.netPnl.toFixed(2)),
      winRate: g.trades > 0 ? Number(((g.wins / g.trades) * 100).toFixed(1)) : 0,
      expectancyR: g.trades > 0 ? Number((g.totalR / g.trades).toFixed(2)) : 0,
    }));
  };

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const byDayRaw = groupBy((t) => dayNames[new Date(t.opened_at).getUTCDay()] || 'Mon');
  const byDayOfWeek = byDayRaw.sort((a, b) => dayOrder.indexOf(a.key) - dayOrder.indexOf(b.key));

  const byHour = groupBy((t) => {
    const h = new Date(t.opened_at).getUTCHours();
    return Number.isNaN(h) ? '00:00' : `${String(h).padStart(2, '0')}:00`;
  }).sort((a, b) => a.key.localeCompare(b.key));

  const byMonth = groupBy((t) => (t.closed_at || t.opened_at || '').slice(0, 7)).sort((a, b) =>
    a.key.localeCompare(b.key)
  );

  const byDate = groupBy((t) => (t.closed_at || t.opened_at || '').slice(0, 10))
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-30);

  const holdingBucketOrder = ['< 15m', '15m - 1h', '1h - 4h', '4h - 24h', '24h+'];
  const byHoldingBucket = groupBy((t) => {
    const m = Number(t.holding_minutes || 0);
    if (m < 15) return '< 15m';
    if (m < 60) return '15m - 1h';
    if (m < 240) return '1h - 4h';
    if (m < 1440) return '4h - 24h';
    return '24h+';
  }).sort((a, b) => holdingBucketOrder.indexOf(a.key) - holdingBucketOrder.indexOf(b.key));

  const byMindset = groupBy((t) => t.mindset || 'Untagged').sort((a, b) => b.netPnl - a.netPnl);

  const returnPct = startingBalance > 0 ? Number(((netPnl / startingBalance) * 100).toFixed(2)) : 0;
  const recoveryFactor =
    maxDrawdownAmt > 0 ? Number((netPnl / maxDrawdownAmt).toFixed(2)) : netPnl > 0 ? 99.99 : 0;
  const calmarRatio =
    maxDrawdownPct > 0 ? Number((returnPct / maxDrawdownPct).toFixed(2)) : returnPct > 0 ? 99.99 : 0;

  // R-Multiple distribution buckets
  const rBuckets = [
    { key: '< -1R', count: 0 },
    { key: '-1R to 0R', count: 0 },
    { key: '0R to 1R', count: 0 },
    { key: '1R to 3R', count: 0 },
    { key: '3R+', count: 0 },
  ];
  for (const t of sorted) {
    const r = Number(t.r_multiple || 0);
    if (r < -1) rBuckets[0].count += 1;
    else if (r < 0) rBuckets[1].count += 1;
    else if (r < 1) rBuckets[2].count += 1;
    else if (r < 3) rBuckets[3].count += 1;
    else rBuckets[4].count += 1;
  }

  // =========================================================================
  // 1. Detailed Strategy & Setup Performance
  // =========================================================================
  const setupMap = new Map();
  for (const t of sorted) {
    const k = t.setup_name || 'Untagged';
    const cur = setupMap.get(k) || {
      key: k,
      trades: 0,
      wins: 0,
      losses: 0,
      grossProfit: 0,
      grossLoss: 0,
      netPnl: 0,
      totalR: 0,
      rrSum: 0,
      rrCount: 0,
    };
    const p = Number(t.net_pnl || 0);
    const r = Number(t.r_multiple || 0);
    cur.trades += 1;
    cur.netPnl += p;
    cur.totalR += r;
    if (p > 0) {
      cur.wins += 1;
      cur.grossProfit += p;
    } else if (p < 0) {
      cur.losses += 1;
      cur.grossLoss += Math.abs(p);
    }
    if (r !== 0) {
      cur.rrSum += r;
      cur.rrCount += 1;
    }
    setupMap.set(k, cur);
  }
  const bySetupDetailed = Array.from(setupMap.values())
    .map((g) => ({
      key: g.key,
      trades: g.trades,
      wins: g.wins,
      losses: g.losses,
      winRate: g.trades > 0 ? Number(((g.wins / g.trades) * 100).toFixed(1)) : 0,
      profitFactor:
        g.grossLoss > 0
          ? Number((g.grossProfit / g.grossLoss).toFixed(2))
          : g.grossProfit > 0
          ? 99.99
          : 0,
      avgRR: g.rrCount > 0 ? Number((g.rrSum / g.rrCount).toFixed(2)) : 0,
      expectancyDollar: g.trades > 0 ? Number((g.netPnl / g.trades).toFixed(2)) : 0,
      expectancyR: g.trades > 0 ? Number((g.totalR / g.trades).toFixed(2)) : 0,
      grossProfit: Number(g.grossProfit.toFixed(2)),
      grossLoss: Number(g.grossLoss.toFixed(2)),
      netPnl: Number(g.netPnl.toFixed(2)),
    }))
    .sort((a, b) => b.netPnl - a.netPnl);

  // =========================================================================
  // 2. Entry/Exit Quality & Risk Intelligence
  // =========================================================================
  let slPresent = 0;
  let tpPresent = 0;
  let noSlCount = 0;
  let earlyExitCount = 0;
  let plannedRrSum = 0;
  let plannedRrCount = 0;
  let realizedRrSum = 0;
  let realizedRrCount = 0;
  const volumes = [];

  for (const t of sorted) {
    const entry = Number(t.entry_price || 0);
    const sl = Number(t.stop_loss || 0);
    const tp = Number(t.take_profit || 0);
    const exit = Number(t.exit_price || 0);
    const vol = Number(t.volume || 0);
    if (vol > 0) volumes.push(vol);

    const hasSl = sl > 0;
    const hasTp = tp > 0;
    if (hasSl) slPresent += 1;
    else noSlCount += 1;
    if (hasTp) tpPresent += 1;

    if (hasSl && hasTp && entry > 0) {
      const risk = t.direction === 'SHORT' ? sl - entry : entry - sl;
      const plannedReward = t.direction === 'SHORT' ? entry - tp : tp - entry;
      if (risk > 0 && plannedReward > 0) {
        const pRR = plannedReward / risk;
        plannedRrSum += pRR;
        plannedRrCount += 1;
        if (exit > 0) {
          const actualReward = t.direction === 'SHORT' ? entry - exit : exit - entry;
          const aRR = actualReward / risk;
          realizedRrSum += aRR;
          realizedRrCount += 1;
          if (actualReward > 0 && actualReward < plannedReward * 0.7) {
            earlyExitCount += 1;
          }
        }
      }
    }
  }

  const slCoveragePct = totalTrades > 0 ? Number(((slPresent / totalTrades) * 100).toFixed(1)) : 0;
  const tpCoveragePct = totalTrades > 0 ? Number(((tpPresent / totalTrades) * 100).toFixed(1)) : 0;
  const avgPlannedRR = plannedRrCount > 0 ? Number((plannedRrSum / plannedRrCount).toFixed(2)) : 0;
  const avgRealizedRR = realizedRrCount > 0 ? Number((realizedRrSum / realizedRrCount).toFixed(2)) : 0;
  const captureEfficiencyPct =
    avgPlannedRR > 0 && avgRealizedRR > 0
      ? Number(Math.max(0, Math.min(150, (avgRealizedRR / avgPlannedRR) * 100)).toFixed(1))
      : 0;

  let riskConsistencyScore = 100;
  if (volumes.length > 1) {
    const avgVol = volumes.reduce((s, v) => s + v, 0) / volumes.length;
    const volStd = Math.sqrt(
      volumes.reduce((s, v) => s + Math.pow(v - avgVol, 2), 0) / (volumes.length - 1)
    );
    const cv = avgVol > 0 ? volStd / avgVol : 0;
    riskConsistencyScore = Math.max(0, Math.min(100, Math.round(100 - cv * 55)));
  } else if (totalTrades === 0) {
    riskConsistencyScore = 0;
  }

  // Simplified Risk of Ruin & 3-Loss Streak Probability (statistical estimates)
  const lossRateProb = totalTrades > 0 ? losses.length / totalTrades : 0;
  const winRateProb = totalTrades > 0 ? wins.length / totalTrades : 0;
  const consecutiveLossProbPct =
    totalTrades > 0
      ? Number((Math.min(1, 1 - Math.pow(1 - Math.pow(lossRateProb, 3), 20)) * 100).toFixed(1))
      : 0;

  let riskOfRuinPct = 0;
  if (totalTrades >= 5) {
    const payoff = avgLoss > 0 ? avgWin / avgLoss : 1;
    const edge = winRateProb * payoff - lossRateProb;
    if (edge <= 0) {
      riskOfRuinPct = 95;
    } else {
      // Classic approximation scaled by edge strength
      const units = 10; // 10R drawdown ruin threshold
      riskOfRuinPct = Number(
        Math.min(99, Math.max(0.1, Math.pow((1 - Math.min(0.95, edge / 2)) / (1 + Math.min(0.95, edge / 2)), units) * 100)).toFixed(1)
      );
    }
  }

  const sampleConfidence = totalTrades >= 100 ? 'High' : totalTrades >= 30 ? 'Moderate' : 'Low';

  // =========================================================================
  // 3. Behavioral Intelligence (Automated from Trade Timestamps & Tags)
  // =========================================================================
  let revengeTrades = 0;
  let revengePnl = 0;
  let fomoTrades = 0;
  let fomoPnl = 0;
  const dayCountsMap = new Map();
  let taggedCount = 0;

  for (let i = 0; i < sorted.length; i++) {
    const t = sorted[i];
    const p = Number(t.net_pnl || 0);
    const dayKey = (t.opened_at || '').slice(0, 10);
    if (dayKey) dayCountsMap.set(dayKey, (dayCountsMap.get(dayKey) || 0) + 1);
    if ((t.setup_name && t.setup_name.trim()) || (t.mindset && t.mindset.trim())) taggedCount += 1;

    const lowerMindset = String(t.mindset || '').toLowerCase();
    const isNoSl = !(Number(t.stop_loss || 0) > 0);
    if (isNoSl || lowerMindset.includes('fomo') || lowerMindset.includes('impatient') || lowerMindset.includes('chase')) {
      fomoTrades += 1;
      fomoPnl += p;
    }

    if (i > 0) {
      const prev = sorted[i - 1];
      if (Number(prev.net_pnl || 0) < 0 && prev.closed_at) {
        const diffMin = (new Date(t.opened_at).getTime() - new Date(prev.closed_at).getTime()) / 60000;
        if (diffMin >= 0 && diffMin <= 15) {
          revengeTrades += 1;
          revengePnl += p;
        }
      }
    }
  }

  let overtradingDays = 0;
  for (const cnt of dayCountsMap.values()) {
    if (cnt >= 4) overtradingDays += 1;
  }

  const ruleViolations = noSlCount + revengeTrades + overtradingDays;
  const tagRatePct = totalTrades > 0 ? (taggedCount / totalTrades) * 100 : 0;
  const disciplineScore =
    totalTrades > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(slCoveragePct * 0.45 + tpCoveragePct * 0.25 + tagRatePct * 0.3 - revengeTrades * 6 - overtradingDays * 5)
          )
        )
      : 0;
  const patienceScore =
    totalTrades > 0
      ? Math.max(0, Math.min(100, Math.round(100 - (revengeTrades / totalTrades) * 120 - overtradingDays * 8)))
      : 0;

  // =========================================================================
  // 4. Day × 4-Hour Block Trading Heatmap (UTC)
  // =========================================================================
  const heatmapDays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const heatmapBlocks = ['00–03', '04–07', '08–11', '12–15', '16–19', '20–23'];
  const heatLookup = new Map();
  for (const t of sorted) {
    const dt = new Date(t.opened_at);
    if (Number.isNaN(dt.getTime())) continue;
    const dName = dayNames[dt.getUTCDay()];
    const blockIdx = Math.floor(dt.getUTCHours() / 4);
    const bName = heatmapBlocks[blockIdx] || '00–03';
    const key = `${dName}|${bName}`;
    const cur = heatLookup.get(key) || { day: dName, block: bName, trades: 0, wins: 0, netPnl: 0 };
    cur.trades += 1;
    if (Number(t.net_pnl || 0) > 0) cur.wins += 1;
    cur.netPnl += Number(t.net_pnl || 0);
    heatLookup.set(key, cur);
  }
  const dayHourHeatmap = {
    days: heatmapDays,
    blocks: heatmapBlocks,
    cells: heatmapDays.flatMap((d) =>
      heatmapBlocks.map((b) => {
        const found = heatLookup.get(`${d}|${b}`);
        if (!found) return { day: d, block: b, trades: 0, winRate: 0, netPnl: 0 };
        return {
          day: d,
          block: b,
          trades: found.trades,
          winRate: Math.round((found.wins / found.trades) * 100),
          netPnl: Number(found.netPnl.toFixed(2)),
        };
      })
    ),
  };

  // =========================================================================
  // 5. Drawdown Recovery Episodes
  // =========================================================================
  const drawdownPeriods = [];
  let epPeak = startingBalance;
  let epPeakIdx = 0;
  let epLow = startingBalance;
  let epLowIdx = 0;
  let inDrawdown = false;

  for (let i = 1; i < equityCurve.length; i++) {
    const pt = equityCurve[i];
    if (pt.equity < epPeak) {
      if (!inDrawdown) {
        inDrawdown = true;
        epLow = pt.equity;
        epLowIdx = i;
      } else if (pt.equity < epLow) {
        epLow = pt.equity;
        epLowIdx = i;
      }
    } else {
      if (inDrawdown) {
        const depthAmt = epPeak - epLow;
        const depthPct = epPeak > 0 ? Number(((depthAmt / epPeak) * 100).toFixed(2)) : 0;
        drawdownPeriods.push({
          startLabel: equityCurve[epPeakIdx].label,
          troughLabel: equityCurve[epLowIdx].label,
          endLabel: pt.label,
          depthAmt: Number(depthAmt.toFixed(2)),
          depthPct,
          durationTrades: i - epPeakIdx,
          recovered: true,
        });
        inDrawdown = false;
      }
      epPeak = pt.equity;
      epPeakIdx = i;
    }
  }
  if (inDrawdown) {
    const depthAmt = epPeak - epLow;
    const depthPct = epPeak > 0 ? Number(((depthAmt / epPeak) * 100).toFixed(2)) : 0;
    drawdownPeriods.push({
      startLabel: equityCurve[epPeakIdx].label,
      troughLabel: equityCurve[epLowIdx].label,
      endLabel: 'Active',
      depthAmt: Number(depthAmt.toFixed(2)),
      depthPct,
      durationTrades: equityCurve.length - 1 - epPeakIdx,
      recovered: false,
    });
  }
  drawdownPeriods.sort((a, b) => b.depthPct - a.depthPct);

  // =========================================================================
  // 6. Monte Carlo Simulation (Deterministic Seeded Bootstrap, 200 × 30)
  // =========================================================================
  let monteCarlo = null;
  if (totalTrades >= 5) {
    const pnlPool = sorted.map((t) => Number(t.net_pnl || 0));
    const numSims = 200;
    const horizon = 30;
    let seed = totalTrades * 997 + Math.abs(Math.round(netPnl * 13)) + 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    const allPaths = [];
    const endingValues = [];
    let ruinCount = 0;
    const ruinLevel = equity * 0.9; // 10% drop from current equity

    for (let sIdx = 0; sIdx < numSims; sIdx++) {
      let simEq = equity;
      const path = [Number(simEq.toFixed(2))];
      let hitRuin = false;
      for (let step = 0; step < horizon; step++) {
        const pick = pnlPool[Math.floor(rand() * pnlPool.length)];
        simEq += pick;
        if (simEq <= ruinLevel) hitRuin = true;
        path.push(Number(simEq.toFixed(2)));
      }
      if (hitRuin) ruinCount += 1;
      endingValues.push(simEq);
      allPaths.push(path);
    }

    endingValues.sort((a, b) => a - b);
    const p10Equity = Number(endingValues[Math.floor(numSims * 0.1)].toFixed(2));
    const medianEndingEquity = Number(endingValues[Math.floor(numSims * 0.5)].toFixed(2));
    const p90Equity = Number(endingValues[Math.floor(numSims * 0.9)].toFixed(2));

    // Pick 8 spread-out representative sample paths for visualization
    const samplePaths = [];
    for (let i = 0; i < 8; i++) {
      samplePaths.push(allPaths[Math.floor((i / 8) * numSims)]);
    }

    monteCarlo = {
      simulations: numSims,
      horizonTrades: horizon,
      startEquity: Number(equity.toFixed(2)),
      p10Equity,
      medianEndingEquity,
      p90Equity,
      ruinProbPct: Number(((ruinCount / numSims) * 100).toFixed(1)),
      samplePaths,
    };
  }

  // =========================================================================
  // 7. Evidence-Based AI Trading Performance Coach Insights
  // =========================================================================
  const byPairSorted = groupBy((t) => t.symbol).sort((a, b) => b.netPnl - a.netPnl);
  const bySessionSorted = groupBy((t) => t.session).sort((a, b) => b.netPnl - a.netPnl);
  const byDirectionList = groupBy((t) => t.direction);

  const aiInsights = [];
  if (totalTrades > 0) {
    if (byPairSorted[0]) {
      const top = byPairSorted[0];
      aiInsights.push({
        id: 'edge-pair',
        severity: 'HIGH',
        category: 'Optimal Edge',
        title: `Best Instrument: ${top.key}`,
        summary: `${top.key} produced ${top.netPnl >= 0 ? '+' : '-'}$${Math.abs(top.netPnl).toFixed(2)} across ${top.trades} trades (${top.winRate}% win rate).`,
        action: `Prioritize A+ setups on ${top.key} and review what differentiates its winners.`,
        metricLabel: `${top.winRate}% WR • ${top.expectancyR >= 0 ? '+' : ''}${top.expectancyR}R`,
        tone: top.netPnl >= 0 ? 'positive' : 'warning',
      });
    }

    if (avgLossHoldingMinutes > avgWinHoldingMinutes && losses.length > 0) {
      aiInsights.push({
        id: 'hold-drain',
        severity: 'HIGH',
        category: 'Efficiency Drain',
        title: 'Losers Held Longer Than Winners',
        summary: `Average losing trade is held ${avgLossHoldingMinutes}m vs ${avgWinHoldingMinutes}m for winning trades.`,
        action: 'Review invalidation discipline and avoid moving Stop Losses further from entry.',
        metricLabel: `${avgLossHoldingMinutes}m vs ${avgWinHoldingMinutes}m`,
        tone: 'negative',
      });
    } else if (bySessionSorted.length > 0) {
      const topS = bySessionSorted[0];
      aiInsights.push({
        id: 'session-edge',
        severity: 'HIGH',
        category: 'Session Edge',
        title: `Strongest Session: ${topS.key}`,
        summary: `${topS.key} delivered ${topS.netPnl >= 0 ? '+' : '-'}$${Math.abs(topS.netPnl).toFixed(2)} (${topS.winRate}% win rate across ${topS.trades} trades).`,
        action: `Concentrate execution inside ${topS.key} where your historical edge is strongest.`,
        metricLabel: `${topS.trades} trades • ${topS.winRate}% WR`,
        tone: topS.netPnl >= 0 ? 'positive' : 'warning',
      });
    }

    const worstDay = [...byDayOfWeek].sort((a, b) => a.netPnl - b.netPnl)[0];
    if (worstDay && worstDay.netPnl < 0) {
      aiInsights.push({
        id: 'worst-day',
        severity: 'MEDIUM',
        category: 'Time Leak',
        title: `Underperformance on ${worstDay.key}`,
        summary: `${worstDay.key} shows a net result of -$${Math.abs(worstDay.netPnl).toFixed(2)} (${worstDay.winRate}% win rate across ${worstDay.trades} trades).`,
        action: `Audit ${worstDay.key} entries and consider halving risk size on that day until expectancy turns positive.`,
        metricLabel: `-$${Math.abs(worstDay.netPnl).toFixed(2)}`,
        tone: 'warning',
      });
    }

    if (revengeTrades > 0 || noSlCount > 0 || overtradingDays > 0) {
      aiInsights.push({
        id: 'behavior-alert',
        severity: 'HIGH',
        category: 'Behavioral Alert',
        title: `${ruleViolations} Discipline Violation(s) Detected`,
        summary: `Found ${revengeTrades} revenge-window entry(s), ${noSlCount} trade(s) without SL, and ${overtradingDays} high-frequency day(s).`,
        action: 'Add a mandatory 15-minute cooling-off period after any loss and attach SL before entry.',
        metricLabel: `Discipline ${disciplineScore}/100`,
        tone: 'negative',
      });
    } else {
      aiInsights.push({
        id: 'behavior-clean',
        severity: 'INFO',
        category: 'Execution Discipline',
        title: 'Clean Risk & Discipline Execution',
        summary: `Stop Loss coverage is ${slCoveragePct}% with zero revenge entries or overtrading days detected.`,
        action: 'Continue tagging every trade with ICT/SMC setups and post-trade mindset reviews.',
        metricLabel: `Discipline ${disciplineScore}/100`,
        tone: 'positive',
      });
    }
  }

  // =========================================================================
  // 8. Fee Drag, Excursion (MAE/MFE Proxy), Risk Distribution, Consistency & R Benchmark
  // =========================================================================
  const totalFees = Number((totalCommission + totalSwap).toFixed(2));
  const grossBeforeFees = Number((netPnl - totalFees).toFixed(2));
  const feeDragPct =
    grossProfit > 0 ? Number(((Math.abs(totalFees) / grossProfit) * 100).toFixed(1)) : 0;
  const feeBreakdown = {
    grossBeforeFees,
    commission: totalCommission,
    swap: totalSwap,
    totalFees,
    netAfterFees: netPnl,
    feeDragPct,
  };

  // Excursion Proxy (from recorded entry/exit/SL/TP/pips)
  const winPipsArr = wins.map((t) => Math.abs(Number(t.pips || 0))).filter((v) => v > 0);
  const lossPipsArr = losses.map((t) => Math.abs(Number(t.pips || 0))).filter((v) => v > 0);
  const winRArr = wins.map((t) => Number(t.r_multiple || 0)).filter((v) => v > 0);
  const lossRArr = losses.map((t) => Number(t.r_multiple || 0)).filter((v) => v < 0);

  let slUtilSum = 0;
  let slUtilCnt = 0;
  let tpCapSum = 0;
  let tpCapCnt = 0;
  for (const t of sorted) {
    const entry = Number(t.entry_price || 0);
    const sl = Number(t.stop_loss || 0);
    const tp = Number(t.take_profit || 0);
    const exit = Number(t.exit_price || 0);
    if (entry > 0 && exit > 0) {
      if (sl > 0 && Number(t.net_pnl || 0) < 0) {
        const riskDist = Math.abs(entry - sl);
        const moveDist = Math.abs(entry - exit);
        if (riskDist > 0) {
          slUtilSum += Math.min(200, (moveDist / riskDist) * 100);
          slUtilCnt += 1;
        }
      }
      if (tp > 0 && Number(t.net_pnl || 0) > 0) {
        const tpDist = Math.abs(tp - entry);
        const moveDist = Math.abs(exit - entry);
        if (tpDist > 0) {
          tpCapSum += Math.min(200, (moveDist / tpDist) * 100);
          tpCapCnt += 1;
        }
      }
    }
  }
  const avg = (arr) => (arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const excursionProxy = {
    avgWinPips: Number(avg(winPipsArr).toFixed(1)),
    avgLossPips: Number(avg(lossPipsArr).toFixed(1)),
    avgWinR: Number(avg(winRArr).toFixed(2)),
    avgLossR: Number(avg(lossRArr).toFixed(2)),
    slUtilizationPct: slUtilCnt > 0 ? Number((slUtilSum / slUtilCnt).toFixed(1)) : 0,
    tpCapturePct: tpCapCnt > 0 ? Number((tpCapSum / tpCapCnt).toFixed(1)) : 0,
  };

  // Risk % per trade distribution
  const riskBuckets = [
    { key: '< 0.25%', count: 0 },
    { key: '0.25–0.5%', count: 0 },
    { key: '0.5–1.0%', count: 0 },
    { key: '1.0–2.0%', count: 0 },
    { key: '2.0%+', count: 0 },
  ];
  for (const t of sorted) {
    const entry = Number(t.entry_price || 0);
    const sl = Number(t.stop_loss || 0);
    const vol = Number(t.volume || 0);
    if (entry <= 0 || sl <= 0 || vol <= 0 || startingBalance <= 0) continue;
    const sym = String(t.symbol || '').toUpperCase();
    const pipMult = sym.includes('JPY') ? 100 : sym.includes('XAU') ? 10 : sym.includes('US30') || sym.includes('NAS') ? 1 : 10000;
    const pipVal = sym.includes('JPY') ? 9.2 : sym.includes('US30') || sym.includes('NAS') ? 1 : 10;
    const estRiskDollar = Math.abs(entry - sl) * pipMult * pipVal * vol;
    const rPct = (estRiskDollar / startingBalance) * 100;
    if (rPct < 0.25) riskBuckets[0].count += 1;
    else if (rPct < 0.5) riskBuckets[1].count += 1;
    else if (rPct < 1.0) riskBuckets[2].count += 1;
    else if (rPct < 2.0) riskBuckets[3].count += 1;
    else riskBuckets[4].count += 1;
  }

  // Consistency Rule % (Largest winning day / Total profit of winning days)
  const dailyProfitMap = new Map();
  for (const t of sorted) {
    const day = (t.closed_at || t.opened_at || '').slice(0, 10);
    if (!day) continue;
    dailyProfitMap.set(day, (dailyProfitMap.get(day) || 0) + Number(t.net_pnl || 0));
  }
  const winDays = Array.from(dailyProfitMap.values()).filter((v) => v > 0);
  const totalWinDayProfit = winDays.reduce((s, v) => s + v, 0);
  const bestWinDay = winDays.length > 0 ? Math.max(...winDays) : 0;
  const consistencyRulePct =
    totalWinDayProfit > 0 ? Number(((bestWinDay / totalWinDayProfit) * 100).toFixed(1)) : 0;

  // R Benchmark Simulation: Actual R vs Fixed 1R / 2R / 3R
  let actualTotalR = 0;
  let fixed1R = 0;
  let fixed2R = 0;
  let fixed3R = 0;
  for (const t of sorted) {
    const r = Number(t.r_multiple || 0);
    actualTotalR += r;
    if (r >= 1) fixed1R += 1;
    else if (r < 0) fixed1R -= 1;
    else fixed1R += r;

    if (r >= 2) fixed2R += 2;
    else if (r < 0) fixed2R -= 1;
    else fixed2R += r;

    if (r >= 3) fixed3R += 3;
    else if (r < 0) fixed3R -= 1;
    else fixed3R += r;
  }
  const rBenchmark = {
    actualTotalR: Number(actualTotalR.toFixed(2)),
    fixed1R: Number(fixed1R.toFixed(2)),
    fixed2R: Number(fixed2R.toFixed(2)),
    fixed3R: Number(fixed3R.toFixed(2)),
  };

  return {
    summary: {
      startingBalance,
      currentBalance: Number(equity.toFixed(2)),
      returnPct,
      netPnl,
      grossProfit,
      grossLoss,
      totalCommission,
      totalSwap,
      totalVolume,
      totalTrades,
      winningTrades: wins.length,
      losingTrades: losses.length,
      breakEvenTrades: breakEven.length,
      winRate,
      profitFactor,
      avgWin: Number(avgWin.toFixed(2)),
      avgLoss: Number(avgLoss.toFixed(2)),
      avgWinLossRatio,
      expectancyDollar,
      avgR,
      avgHoldingMinutes,
      avgWinHoldingMinutes,
      avgLossHoldingMinutes,
      bestTrade: Number(bestTrade.toFixed(2)),
      worstTrade: Number(worstTrade.toFixed(2)),
      sqn,
      sharpeRatio,
      sortinoRatio,
      recoveryFactor,
      calmarRatio,
      maxDrawdownAmt: Number(maxDrawdownAmt.toFixed(2)),
      maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
      currentLossStreak,
      maxConsecutiveLosses,
      currentWinStreak,
      maxConsecutiveWins,
      consistencyRulePct,
    },
    equityCurve,
    byPair: byPairSorted,
    bySession: bySessionSorted,
    byDirection: byDirectionList,
    byTimeframe: groupBy((t) => t.timeframe),
    bySetup: groupBy((t) => t.setup_name || 'Untagged').sort((a, b) => b.netPnl - a.netPnl),
    bySetupDetailed,
    byDayOfWeek,
    byHour,
    byMonth,
    byDate,
    byHoldingBucket,
    byMindset,
    rDistribution: rBuckets,
    riskDistribution: riskBuckets,
    feeBreakdown,
    excursionProxy,
    rBenchmark,
    stepProgression,
    riskIntelligence: {
      slCoveragePct,
      tpCoveragePct,
      avgPlannedRR,
      avgRealizedRR,
      captureEfficiencyPct,
      earlyExitCount,
      noSlCount,
      riskConsistencyScore,
      riskOfRuinPct,
      consecutiveLossProbPct,
      sampleConfidence,
    },
    behavioral: {
      disciplineScore,
      patienceScore,
      ruleViolations,
      revengeTrades,
      revengePnl: Number(revengePnl.toFixed(2)),
      fomoTrades,
      fomoPnl: Number(fomoPnl.toFixed(2)),
      overtradingDays,
    },
    dayHourHeatmap,
    drawdownPeriods: drawdownPeriods.slice(0, 6),
    monteCarlo,
    aiInsights,
  };
}

export function evaluatePropFirmProgress(config, trades, accountBalance) {
  const size = Number(config.account_size || 100000);
  const profitTargetAmt = size * (Number(config.profit_target_pct || 10) / 100);
  const dailyLimitAmt = size * (Number(config.daily_loss_limit_pct || 5) / 100);
  const maxDdLimitAmt = size * (Number(config.max_drawdown_pct || 10) / 100);

  const relevantTrades = config.account_id
    ? trades.filter((t) => t.account_id === config.account_id)
    : trades;

  const netPnl = relevantTrades.reduce((s, t) => s + Number(t.net_pnl || 0), 0);
  const currentBalance = Number.isFinite(Number(accountBalance))
    ? Number(accountBalance)
    : size + netPnl;

  // Today's PnL (UTC date)
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayPnl = relevantTrades
    .filter((t) => (t.closed_at || t.opened_at || '').startsWith(todayStr))
    .reduce((s, t) => s + Number(t.net_pnl || 0), 0);
  const dailyLossUsedAmt = todayPnl < 0 ? Math.abs(todayPnl) : 0;
  const dailyLossUsedPct = dailyLimitAmt > 0 ? Number(((dailyLossUsedAmt / dailyLimitAmt) * 100).toFixed(1)) : 0;

  const analytics = computeAnalytics(relevantTrades, size);
  const maxDdUsedAmt = analytics.summary.maxDrawdownAmt;
  const maxDdUsedPct = maxDdLimitAmt > 0 ? Number(((maxDdUsedAmt / maxDdLimitAmt) * 100).toFixed(1)) : 0;

  const profitProgressPct =
    profitTargetAmt > 0 ? Number(Math.max(0, Math.min(100, (netPnl / profitTargetAmt) * 100)).toFixed(1)) : 0;

  const uniqueDays = new Set(
    relevantTrades.map((t) => (t.opened_at || '').slice(0, 10)).filter(Boolean)
  ).size;

  const breached = dailyLossUsedAmt >= dailyLimitAmt || maxDdUsedAmt >= maxDdLimitAmt;
  const passed = !breached && netPnl >= profitTargetAmt && uniqueDays >= Number(config.min_trading_days || 0);

  return {
    ...config,
    currentBalance: Number(currentBalance.toFixed(2)),
    netPnl: Number(netPnl.toFixed(2)),
    profitTargetAmt: Number(profitTargetAmt.toFixed(2)),
    profitProgressPct,
    dailyLimitAmt: Number(dailyLimitAmt.toFixed(2)),
    dailyLossUsedAmt: Number(dailyLossUsedAmt.toFixed(2)),
    dailyLossRemainingAmt: Number(Math.max(0, dailyLimitAmt - dailyLossUsedAmt).toFixed(2)),
    dailyLossUsedPct,
    maxDdLimitAmt: Number(maxDdLimitAmt.toFixed(2)),
    maxDdUsedAmt: Number(maxDdUsedAmt.toFixed(2)),
    maxDdRemainingAmt: Number(Math.max(0, maxDdLimitAmt - maxDdUsedAmt).toFixed(2)),
    maxDdUsedPct,
    tradingDaysCompleted: uniqueDays,
    computedStatus: breached ? 'Breached' : passed ? 'Target Passed' : 'On Track',
  };
}
