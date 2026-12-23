import React, { useCallback, useEffect, useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

interface PropFirmEvaluated {
  id: string;
  firm_name: string;
  account_label: string;
  phase: string;
  account_size: number;
  profit_target_pct: number;
  daily_loss_limit_pct: number;
  max_drawdown_pct: number;
  min_trading_days: number;
  consistency_rule_pct: number | null;
  expiry_date: string | null;
  currentBalance: number;
  netPnl: number;
  profitTargetAmt: number;
  profitProgressPct: number;
  dailyLimitAmt: number;
  dailyLossUsedAmt: number;
  dailyLossRemainingAmt: number;
  dailyLossUsedPct: number;
  maxDdLimitAmt: number;
  maxDdUsedAmt: number;
  maxDdRemainingAmt: number;
  maxDdUsedPct: number;
  tradingDaysCompleted: number;
  computedStatus: string;
}

export const KilajoPropGuard: React.FC = () => {
  const { apiFetch, accounts, selectedAccountId } = useTrading();
  const [propFirms, setPropFirms] = useState<PropFirmEvaluated[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [firmName, setFirmName] = useState('FTMO');
  const [accountLabel, setAccountLabel] = useState('FTMO $100K Challenge');
  const [phase, setPhase] = useState('Evaluation Phase 1');
  const [accountSize, setAccountSize] = useState('100000');
  const [profitTargetPct, setProfitTargetPct] = useState('10');
  const [dailyLossLimitPct, setDailyLossLimitPct] = useState('5');
  const [maxDrawdownPct, setMaxDrawdownPct] = useState('10');
  const [minTradingDays, setMinTradingDays] = useState('4');
  const [accountId, setAccountId] = useState('');

  const loadPropFirms = useCallback(async () => {
    try {
      const res = await apiFetch<{ propFirms: PropFirmEvaluated[] }>(
        `/api/prop-firms?accountId=${encodeURIComponent(selectedAccountId)}`
      );
      setPropFirms(res.propFirms);
    } catch {
      // offline
    }
  }, [apiFetch, selectedAccountId]);

  useEffect(() => {
    void loadPropFirms();
  }, [loadPropFirms]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      accountId: accountId || null,
      firmName,
      accountLabel,
      phase,
      accountSize: parseFloat(accountSize) || 100000,
      profitTargetPct: parseFloat(profitTargetPct) || 10,
      dailyLossLimitPct: parseFloat(dailyLossLimitPct) || 5,
      maxDrawdownPct: parseFloat(maxDrawdownPct) || 10,
      minTradingDays: parseInt(minTradingDays, 10) || 4,
    };
    if (editingId) {
      await apiFetch(`/api/prop-firms/${editingId}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    } else {
      await apiFetch('/api/prop-firms', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }
    setEditingId(null);
    setShowAdd(false);
    await loadPropFirms();
  };

  const handleEdit = (pf: PropFirmEvaluated) => {
    setEditingId(pf.id);
    setFirmName(pf.firm_name);
    setAccountLabel(pf.account_label);
    setPhase(pf.phase);
    setAccountSize(String(pf.account_size));
    setProfitTargetPct(String(pf.profit_target_pct));
    setDailyLossLimitPct(String(pf.daily_loss_limit_pct));
    setMaxDrawdownPct(String(pf.max_drawdown_pct));
    setMinTradingDays(String(pf.min_trading_days));
    setShowAdd(true);
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/prop-firms/${id}`, { method: 'DELETE' });
    await loadPropFirms();
  };

  const primary = propFirms[0];

  return (
    <WorkspaceShell title="Prop Firm Manager" subtitle="Configurable Rules, Drawdown Guard & Challenge Progress">
      {primary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">
                Profit Target ({primary.profit_target_pct}%)
              </h2>
              <span className="font-mono text-mono-md font-bold text-success">{primary.profitProgressPct}%</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden">
              <div className="h-full bg-success rounded-full" style={{ width: `${Math.min(100, primary.profitProgressPct)}%` }} />
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              ${primary.netPnl.toFixed(2)} / ${primary.profitTargetAmt.toFixed(2)}
            </span>
          </article>

          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">
                Daily Loss ({primary.daily_loss_limit_pct}%)
              </h2>
              <span className="font-mono text-mono-md font-bold text-light-primary">{primary.dailyLossUsedPct}% Used</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden">
              <div className="h-full bg-light-primary rounded-full" style={{ width: `${Math.min(100, primary.dailyLossUsedPct)}%` }} />
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              ${primary.dailyLossRemainingAmt.toFixed(2)} buffer left today
            </span>
          </article>

          <article className="p-gutter-lg rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">
                Max Drawdown ({primary.max_drawdown_pct}%)
              </h2>
              <span className="font-mono text-mono-md font-bold text-light-error">{primary.maxDdUsedPct}% Used</span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-light-surface-container overflow-hidden">
              <div className="h-full bg-light-error rounded-full" style={{ width: `${Math.min(100, primary.maxDdUsedPct)}%` }} />
            </div>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              ${primary.maxDdRemainingAmt.toFixed(2)} allowance left
            </span>
          </article>
        </div>
      )}

      {/* Accounts Table */}
      <div className="rounded-2xl border border-light-outline-variant bg-light-surface-container-lowest overflow-hidden">
        <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-title text-title-lg text-light-on-surface">Configured Prop Firm Accounts ({propFirms.length})</h2>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setShowAdd((p) => !p);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{showAdd ? 'close' : 'add'}</span>
            <span>{showAdd ? 'Cancel' : 'Add Prop Account'}</span>
          </button>
        </div>

        {showAdd && (
          <form onSubmit={handleCreate} className="p-gutter-lg bg-light-surface-container-low border-b border-light-outline-variant grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <input type="text" value={firmName} onChange={(e) => setFirmName(e.target.value)} placeholder="Firm Name (FTMO, E8...)" required className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest" />
            <input type="text" value={accountLabel} onChange={(e) => setAccountLabel(e.target.value)} placeholder="Account Label" required className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest" />
            <select value={phase} onChange={(e) => setPhase(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest">
              <option>Evaluation Phase 1</option>
              <option>Verification Phase 2</option>
              <option>Funded Account</option>
            </select>
            <input type="number" value={accountSize} onChange={(e) => setAccountSize(e.target.value)} placeholder="Account Size ($)" className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest font-mono" />
            <input type="number" step="0.5" value={profitTargetPct} onChange={(e) => setProfitTargetPct(e.target.value)} placeholder="Profit Target (%)" className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest font-mono" />
            <input type="number" step="0.5" value={dailyLossLimitPct} onChange={(e) => setDailyLossLimitPct(e.target.value)} placeholder="Daily Loss (%)" className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest font-mono" />
            <input type="number" step="0.5" value={maxDrawdownPct} onChange={(e) => setMaxDrawdownPct(e.target.value)} placeholder="Max Drawdown (%)" className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest font-mono" />
            <input type="number" value={minTradingDays} onChange={(e) => setMinTradingDays(e.target.value)} placeholder="Min Trading Days" className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest font-mono" />
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-lowest">
              <option value="">Link All / Manual Trades</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.label} (#{a.account_number})</option>
              ))}
            </select>
            <button type="submit" className="sm:col-span-3 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              Save Prop Firm Rules
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-gutter-lg py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Account</th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase">Phase</th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Balance</th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Days</th>
                <th className="px-gutter-md py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Status</th>
                <th className="px-gutter-lg py-2.5 font-label text-label-sm text-light-on-surface-variant uppercase text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {propFirms.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-gutter-lg py-8 text-center font-body text-body-sm text-light-on-surface-variant">
                    No prop firm configurations yet. Click Add Prop Account to configure custom rules.
                  </td>
                </tr>
              ) : (
                propFirms.map((pf) => (
                  <tr key={pf.id}>
                    <td className="px-gutter-lg py-3 font-title text-title-md text-light-on-surface">
                      {pf.account_label} <span className="text-[12px] text-light-on-surface-variant">({pf.firm_name})</span>
                    </td>
                    <td className="px-gutter-md py-3 font-body text-body-sm text-light-on-surface-variant">{pf.phase}</td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-success text-right">
                      ${pf.currentBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-gutter-md py-3 font-mono text-mono-md text-right">
                      {pf.tradingDaysCompleted} / {pf.min_trading_days}
                    </td>
                    <td className="px-gutter-md py-3 text-right">
                      <span
                        className={`px-3 py-1 rounded-full font-label text-label-sm ${
                          pf.computedStatus === 'Breached'
                            ? 'bg-light-error-container text-light-on-error-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {pf.computedStatus}
                      </span>
                    </td>
                    <td className="px-gutter-lg py-3 text-right">
                      <div className="inline-flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => handleEdit(pf)}
                          className="text-light-primary hover:underline font-label text-[12px]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(pf.id)}
                          className="text-light-error hover:underline font-label text-[12px]"
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
};
