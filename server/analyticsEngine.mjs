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
    },
    equityCurve,
    byPair: groupBy((t) => t.symbol).sort((a, b) => b.netPnl - a.netPnl),
    bySession: groupBy((t) => t.session).sort((a, b) => b.netPnl - a.netPnl),
    byDirection: groupBy((t) => t.direction),
    byTimeframe: groupBy((t) => t.timeframe),
    bySetup: groupBy((t) => t.setup_name || 'Untagged').sort((a, b) => b.netPnl - a.netPnl),
    byDayOfWeek,
    byHour,
    byMonth,
    byDate,
    byHoldingBucket,
    byMindset,
    rDistribution: rBuckets,
    stepProgression,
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
