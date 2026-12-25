import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

export interface ApiAccount {
  id: string;
  label: string;
  broker_name: string;
  server_name: string;
  account_number: string;
  account_type: string;
  currency: string;
  leverage: number;
  initial_balance: number;
  current_balance: number;
  current_equity: number;
  status: string;
  last_sync_at: string | null;
  last_error: string | null;
  is_demo: number;
}

export interface ApiTrade {
  id: string;
  account_id: string | null;
  source: string;
  external_position_id: string | null;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  session: 'London' | 'New York' | 'Tokyo';
  timeframe: string;
  volume: number;
  entry_price: number;
  exit_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  commission: number;
  swap: number;
  gross_pnl: number;
  net_pnl: number;
  r_multiple: number;
  pips: number;
  status: 'open' | 'partial' | 'closed';
  opened_at: string;
  closed_at: string | null;
  holding_minutes: number;
  setup_name: string;
  mindset: string;
  notes: string;
  screenshot_before: string;
  screenshot_after: string;
  mt5_screenshot_before?: string;
  mt5_screenshot_after?: string;
  is_demo: number;
  tags?: Array<{ id: string; name: string; category: string }>;
}

export interface AnalyticsResponse {
  summary: {
    startingBalance: number;
    currentBalance: number;
    returnPct: number;
    netPnl: number;
    grossProfit: number;
    grossLoss: number;
    totalCommission?: number;
    totalSwap?: number;
    totalVolume?: number;
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    breakEvenTrades: number;
    winRate: number;
    profitFactor: number;
    avgWin: number;
    avgLoss: number;
    avgWinLossRatio: number;
    expectancyDollar: number;
    avgR: number;
    avgHoldingMinutes: number;
    avgWinHoldingMinutes?: number;
    avgLossHoldingMinutes?: number;
    bestTrade?: number;
    worstTrade?: number;
    sqn?: number;
    sharpeRatio?: number;
    sortinoRatio?: number;
    recoveryFactor?: number;
    calmarRatio?: number;
    maxDrawdownAmt: number;
    maxDrawdownPct: number;
    currentLossStreak: number;
    maxConsecutiveLosses: number;
    currentWinStreak?: number;
    maxConsecutiveWins?: number;
    consistencyRulePct?: number;
  };
  equityCurve: Array<{ label: string; date: string; equity: number; drawdownPct: number }>;
  byPair: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  bySession: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byDirection: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byTimeframe: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  bySetup: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byDayOfWeek: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byHour?: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byMonth?: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byDate?: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byHoldingBucket?: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  byMindset?: Array<{ key: string; trades: number; wins: number; netPnl: number; winRate: number; expectancyR: number }>;
  rDistribution?: Array<{ key: string; count: number }>;
  riskDistribution?: Array<{ key: string; count: number }>;
  feeBreakdown?: {
    grossBeforeFees: number;
    commission: number;
    swap: number;
    totalFees: number;
    netAfterFees: number;
    feeDragPct: number;
  };
  excursionProxy?: {
    avgWinPips: number;
    avgLossPips: number;
    avgWinR: number;
    avgLossR: number;
    slUtilizationPct: number;
    tpCapturePct: number;
  };
  rBenchmark?: {
    actualTotalR: number;
    fixed1R: number;
    fixed2R: number;
    fixed3R: number;
  };
  stepProgression?: Array<{
    step: number;
    id: string;
    date: string;
    symbol: string;
    direction: string;
    netPnl: number;
    rMultiple: number;
    cumulativeEquity: number;
    drawdownPct: number;
    runningWinRate: number;
  }>;
  bySetupDetailed?: Array<{
    key: string;
    trades: number;
    wins: number;
    losses: number;
    winRate: number;
    profitFactor: number;
    avgRR: number;
    expectancyDollar: number;
    expectancyR: number;
    grossProfit: number;
    grossLoss: number;
    netPnl: number;
  }>;
  riskIntelligence?: {
    slCoveragePct: number;
    tpCoveragePct: number;
    avgPlannedRR: number;
    avgRealizedRR: number;
    captureEfficiencyPct: number;
    earlyExitCount: number;
    noSlCount: number;
    riskConsistencyScore: number;
    riskOfRuinPct: number;
    consecutiveLossProbPct: number;
    sampleConfidence: 'Low' | 'Moderate' | 'High';
  };
  behavioral?: {
    disciplineScore: number;
    patienceScore: number;
    ruleViolations: number;
    revengeTrades: number;
    revengePnl: number;
    fomoTrades: number;
    fomoPnl: number;
    overtradingDays: number;
  };
  dayHourHeatmap?: {
    days: string[];
    blocks: string[];
    cells: Array<{ day: string; block: string; trades: number; winRate: number; netPnl: number }>;
  };
  drawdownPeriods?: Array<{
    startLabel: string;
    troughLabel: string;
    endLabel: string;
    depthAmt: number;
    depthPct: number;
    durationTrades: number;
    recovered: boolean;
  }>;
  monteCarlo?: {
    simulations: number;
    horizonTrades: number;
    startEquity: number;
    p10Equity: number;
    medianEndingEquity: number;
    p90Equity: number;
    ruinProbPct: number;
    samplePaths: number[][];
  } | null;
  aiInsights?: Array<{
    id: string;
    severity: 'HIGH' | 'MEDIUM' | 'INFO';
    category: string;
    title: string;
    summary: string;
    action: string;
    metricLabel: string;
    tone: 'positive' | 'warning' | 'negative';
  }>;
}

interface TradingContextValue {
  apiOnline: boolean;
  loading: boolean;
  userId: string;
  selectedAccountId: string;
  setSelectedAccountId: (id: string) => void;
  accounts: ApiAccount[];
  trades: ApiTrade[];
  analytics: AnalyticsResponse | null;
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  refreshAll: () => Promise<void>;
  apiFetch: <T = unknown>(path: string, options?: RequestInit) => Promise<T>;
  seedDemo: () => Promise<void>;
  clearDemo: () => Promise<void>;
}

const TradingContext = createContext<TradingContextValue | undefined>(undefined);

const EMPTY_ANALYTICS: AnalyticsResponse = {
  summary: {
    startingBalance: 0,
    currentBalance: 0,
    returnPct: 0,
    netPnl: 0,
    grossProfit: 0,
    grossLoss: 0,
    totalTrades: 0,
    winningTrades: 0,
    losingTrades: 0,
    breakEvenTrades: 0,
    winRate: 0,
    profitFactor: 0,
    avgWin: 0,
    avgLoss: 0,
    avgWinLossRatio: 0,
    expectancyDollar: 0,
    avgR: 0,
    avgHoldingMinutes: 0,
    maxDrawdownAmt: 0,
    maxDrawdownPct: 0,
    currentLossStreak: 0,
    maxConsecutiveLosses: 0,
  },
  equityCurve: [],
  byPair: [],
  bySession: [],
  byDirection: [],
  byTimeframe: [],
  bySetup: [],
  byDayOfWeek: [],
};

export const TradingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const userId = user?.id || 'local_trader';

  const [apiOnline, setApiOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedAccountId, setSelectedAccountIdState] = useState<string>(() => {
    try {
      return localStorage.getItem('kilajo_selected_account') || 'ALL';
    } catch {
      return 'ALL';
    }
  });
  const setSelectedAccountId = (id: string) => {
    setSelectedAccountIdState(id);
    try {
      localStorage.setItem('kilajo_selected_account', id);
    } catch {
      // ignore
    }
  };
  const [accounts, setAccounts] = useState<ApiAccount[]>([]);
  const [trades, setTrades] = useState<ApiTrade[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(EMPTY_ANALYTICS);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('kilajo_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('kilajo_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));

  const apiFetch = useCallback(
    async <T = unknown>(path: string, options: RequestInit = {}): Promise<T> => {
      const headers = new Headers(options.headers);
      headers.set('X-User-Id', userId);
      if (options.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(path, { ...options, headers });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: res.statusText }));
        throw new Error(err.error || `Request failed (${res.status})`);
      }
      return res.json() as Promise<T>;
    },
    [userId]
  );

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: userId,
          email: user?.email || 'trader@kilajo.local',
          name: user?.name || 'Kilajo Trader',
          picture: user?.picture || null,
          provider: user?.provider || 'email',
        }),
      });

      const [accRes, trdRes, anaRes] = await Promise.all([
        apiFetch<{ accounts: ApiAccount[] }>('/api/accounts'),
        apiFetch<{ trades: ApiTrade[] }>(`/api/trades?accountId=${encodeURIComponent(selectedAccountId)}`),
        apiFetch<AnalyticsResponse>(`/api/analytics?accountId=${encodeURIComponent(selectedAccountId)}`),
      ]);
      setAccounts(accRes.accounts);
      setTrades(trdRes.trades);
      setAnalytics(anaRes);
      setApiOnline(true);
    } catch {
      setApiOnline(false);
    } finally {
      setLoading(false);
    }
  }, [apiFetch, selectedAccountId, user, userId]);

  const silentRefresh = useCallback(async () => {
    try {
      const [accRes, trdRes, anaRes] = await Promise.all([
        apiFetch<{ accounts: ApiAccount[] }>('/api/accounts'),
        apiFetch<{ trades: ApiTrade[] }>(`/api/trades?accountId=${encodeURIComponent(selectedAccountId)}`),
        apiFetch<AnalyticsResponse>(`/api/analytics?accountId=${encodeURIComponent(selectedAccountId)}`),
      ]);
      setAccounts(accRes.accounts);
      setTrades(trdRes.trades);
      setAnalytics(anaRes);
      setApiOnline(true);
    } catch {
      // keep existing state on transient background poll failure
    }
  }, [apiFetch, selectedAccountId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Real-time background sync every 10s while tab is visible (no manual refresh needed)
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void silentRefresh();
      }
    }, 10000);

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void silentRefresh();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [silentRefresh]);

  const seedDemo = async () => {
    await apiFetch('/api/demo/seed', { method: 'POST' });
    await refreshAll();
  };

  const clearDemo = async () => {
    await apiFetch('/api/demo/clear', { method: 'DELETE' });
    await refreshAll();
  };

  return (
    <TradingContext.Provider
      value={{
        apiOnline,
        loading,
        userId,
        selectedAccountId,
        setSelectedAccountId,
        accounts,
        trades,
        analytics,
        theme,
        toggleTheme,
        refreshAll,
        apiFetch,
        seedDemo,
        clearDemo,
      }}
    >
      {children}
    </TradingContext.Provider>
  );
};

export function useTrading(): TradingContextValue {
  const ctx = useContext(TradingContext);
  if (!ctx) throw new Error('useTrading must be used within TradingProvider');
  return ctx;
}
