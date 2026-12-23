import React, { useState } from 'react';
import { WorkspaceShell } from '../components/WorkspaceShell';
import { useTrading } from '../context/TradingContext';

const KILAJO_APP_URL = 'https://kilajo.vercel.app';

function getApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
    return 'http://localhost:4000';
  }
  return KILAJO_APP_URL;
}

function downloadMt5SetFile(
  creds: { accountId: string; apiToken: string; signingSecret: string },
  accountTag?: string
) {
  const apiUrl = getApiBaseUrl();
  const lines = [
    `InpApiBaseUrl=${apiUrl}`,
    `InpAccountNumber=${accountTag || ''}`,
    `InpAccountId=${creds.accountId}`,
    `InpApiToken=${creds.apiToken}`,
    `InpSigningSecret=${creds.signingSecret}`,
    'InpHeartbeatSec=30',
    'InpHistoryDays=30',
    'InpAutoScreenshot=true',
  ].join('\r\n') + '\r\n';

  // Encode as UTF-16LE with BOM (native MetaTrader 5 .set format)
  const buf = new Uint8Array(2 + lines.length * 2);
  buf[0] = 0xff;
  buf[1] = 0xfe;
  for (let i = 0; i < lines.length; i += 1) {
    const code = lines.charCodeAt(i);
    buf[2 + i * 2] = code & 0xff;
    buf[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }

  const blob = new Blob([buf], { type: 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeTag = (accountTag || creds.accountId).replace(/[^a-zA-Z0-9_-]/g, '');
  a.href = url;
  a.download = `KILAJO_Sync_EA_${safeTag}.set`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface SyncLog {
  id: number;
  event_type: string;
  status: string;
  message: string;
  deals_processed: number;
  created_at: string;
}

export const KilajoConnectMt5: React.FC = () => {
  const { accounts, apiFetch, refreshAll, userId } = useTrading();
  const [copiedUid, setCopiedUid] = useState(false);
  const [label, setLabel] = useState('FTMO $100K Challenge');
  const [brokerName, setBrokerName] = useState('FTMO');
  const [serverName, setServerName] = useState('FTMO-Server3');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState('Prop Firm');
  const [initialBalance, setInitialBalance] = useState('100000');
  const [createdCreds, setCreatedCreds] = useState<{
    accountId: string;
    apiToken: string;
    signingSecret: string;
    accountTag?: string;
  } | null>(null);
  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [logsAccountLabel, setLogsAccountLabel] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connectedCount = accounts.filter((a) => a.status === 'connected').length;
  const totalLinkedEquity = accounts.reduce((sum, a) => sum + Number(a.current_equity || 0), 0);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const currentAccNum = accountNumber;
      const res = await apiFetch<{
        eaCredentials: { accountId: string; apiToken: string; signingSecret: string };
      }>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          label,
          brokerName,
          serverName,
          accountNumber: currentAccNum,
          accountType,
          initialBalance: parseFloat(initialBalance) || 0,
        }),
      });
      const credsWithTag = { ...res.eaCredentials, accountTag: currentAccNum };
      setCreatedCreds(credsWithTag);
      downloadMt5SetFile(res.eaCredentials, currentAccNum);
      setAccountNumber('');
      await refreshAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register MT5 account');
    }
  };

  const handleRotate = async (accountId: string) => {
    const acc = accounts.find((a) => a.id === accountId);
    const res = await apiFetch<{
      eaCredentials: { accountId: string; apiToken: string; signingSecret: string };
    }>(`/api/accounts/${accountId}/rotate-token`, { method: 'POST' });
    const credsWithTag = { ...res.eaCredentials, accountTag: acc?.account_number };
    setCreatedCreds(credsWithTag);
    downloadMt5SetFile(res.eaCredentials, acc?.account_number);
  };

  const handleViewLogs = async (accountId: string, accLabel: string) => {
    const res = await apiFetch<{ logs: SyncLog[] }>(`/api/accounts/${accountId}/logs`);
    setLogs(res.logs);
    setLogsAccountLabel(accLabel);
  };

  const handleDisconnect = async (accountId: string) => {
    await apiFetch(`/api/accounts/${accountId}/disconnect`, { method: 'POST' });
    await refreshAll();
  };

  const handleReconnect = async (accountId: string) => {
    await apiFetch(`/api/accounts/${accountId}/reconnect`, { method: 'POST' });
    await refreshAll();
  };

  const handleDelete = async (accountId: string, accLabel: string) => {
    if (!window.confirm(`Permanently delete integration "${accLabel}"? Existing journal trades will be preserved.`)) {
      return;
    }
    await apiFetch(`/api/accounts/${accountId}`, { method: 'DELETE' });
    await refreshAll();
  };

  return (
    <WorkspaceShell title="MT5 Integrations" subtitle="Broker-Independent KILAJO Sync EA, HMAC Security & Auto-Screenshots">
      {/* Top Integration Status KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-md">
        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">CONNECTED TERMINALS</span>
            <p className="font-mono text-mono-lg font-bold text-light-on-surface tabular-nums mt-0.5">
              {connectedCount} <span className="text-[13px] font-medium text-light-on-surface-variant">/ {accounts.length}</span>
            </p>
            <span className="font-body text-[11px] text-success">Real-time OnTradeTransaction()</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-success-container text-success flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">hub</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">LINKED EQUITY</span>
            <p className="font-mono text-mono-lg font-bold text-success tabular-nums mt-0.5">
              ${totalLinkedEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Across all synced accounts</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-[#E6F0FF] text-[#1D6FF2] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">account_balance</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">TOKEN SECURITY</span>
            <p className="font-mono text-mono-md font-bold text-light-primary mt-0.5">HMAC-SHA256</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Zero broker passwords stored</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-light-secondary-container text-light-secondary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">verified_user</span>
          </span>
        </article>

        <article className="p-gutter-md rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex items-center justify-between gap-2">
          <div>
            <span className="font-label text-[11px] text-light-on-surface-variant uppercase">AUTO-SCREENSHOTS</span>
            <p className="font-mono text-mono-md font-bold text-light-on-surface mt-0.5">MT5 + TradingView</p>
            <span className="font-body text-[11px] text-light-on-surface-variant">Captures on open &amp; close</span>
          </div>
          <span className="w-10 h-10 rounded-2xl bg-warning-container text-warning flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">photo_camera</span>
          </span>
        </article>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* Register Account Form (Never asks for or stores broker passwords) */}
        <article className="lg:col-span-5 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">Register MT5 Account</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Generate per-account HMAC credentials &amp; <code className="font-mono">.set</code> preset for <code className="font-mono">KILAJO_Sync_EA.mq5</code>.
            </p>
          </div>
          {error && (
            <div className="p-3 rounded-xl bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}
          <form onSubmit={handleRegister} className="flex flex-col gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Account Label</span>
              <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. FundedNext $6K - Step 1" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            </label>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Broker Name</span>
                <input type="text" value={brokerName} onChange={(e) => setBrokerName(e.target.value)} placeholder="FTMO, FundedNext..." required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">MT5 Server</span>
                <input type="text" value={serverName} onChange={(e) => setServerName(e.target.value)} placeholder="Server name" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">MT5 Account #</span>
                <input type="text" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="e.g. 14473682" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Starting Balance ($)</span>
                <input type="number" value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)} placeholder="100000" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              </label>
            </div>
            <label className="flex flex-col gap-1">
              <span className="font-label text-[11px] text-light-on-surface-variant uppercase">Account Type</span>
              <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
                <option value="Prop Firm">Prop Firm</option>
                <option value="Personal Live">Personal Live</option>
                <option value="Demo">Demo</option>
              </select>
            </label>
            <button type="submit" className="mt-1 py-2.5 rounded-full bg-light-primary hover:bg-light-primary-container transition-colors text-light-on-primary font-label text-label-sm shadow-sm">
              Generate EA Credentials &amp; .set File
            </button>
          </form>

          {createdCreds && (
            <div className="p-gutter-md rounded-xl bg-success-container text-on-success-container flex flex-col gap-1.5 font-mono text-[12px] break-all">
              <div className="flex items-center justify-between gap-2">
                <strong className="font-label text-label-sm">EA Credentials &amp; .set Saved:</strong>
                <button
                  type="button"
                  onClick={() => downloadMt5SetFile(createdCreds, createdCreds.accountTag)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-[11px]"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">download</span>
                  <span>Download .set</span>
                </button>
              </div>
              <span>InpApiBaseUrl: {getApiBaseUrl()}</span>
              <span>InpAccountId: {createdCreds.accountId}</span>
              <span>InpApiToken: {createdCreds.apiToken}</span>
              <span>InpSigningSecret: {createdCreds.signingSecret}</span>
            </div>
          )}

          <div className="p-gutter-md rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="font-label text-label-sm text-light-on-surface">MT5 WebRequest Allowlist</strong>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(KILAJO_APP_URL);
                  setCopiedUrl(true);
                  window.setTimeout(() => setCopiedUrl(false), 2000);
                }}
                className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-[10px] text-light-primary"
              >
                {copiedUrl ? 'Copied!' : 'Copy URL'}
              </button>
            </div>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              In MetaTrader 5: <strong>Tools → Options → Expert Advisors</strong> → enable <strong>Allow WebRequest for listed URL</strong>:
            </p>
            <code className="font-mono text-[12px] text-light-primary select-all">{KILAJO_APP_URL}</code>
          </div>
        </article>

        {/* Connected Accounts & Sync Logs */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">Linked MT5 Accounts ({accounts.length})</h2>
                <p className="font-body text-[12px] text-light-on-surface-variant">Per-account isolated terminals with live balance &amp; heartbeat status</p>
              </div>
            </div>
            {accounts.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">No accounts registered yet.</p>
            ) : (
              <div className="flex flex-col gap-gutter-md">
                {accounts.map((a) => {
                  const isConnected = a.status === 'connected';
                  const isDisconnected = a.status === 'disconnected';
                  return (
                    <div
                      key={a.id}
                      className={`p-gutter-md rounded-2xl bg-light-surface-container-low border border-light-outline-variant border-l-4 ${
                        isConnected
                          ? 'border-l-success'
                          : isDisconnected
                          ? 'border-l-light-error'
                          : 'border-l-warning'
                      } flex flex-col gap-3`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          <span
                            className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                              isConnected
                                ? 'bg-success shadow-[0_0_8px_rgba(0,109,48,0.5)]'
                                : isDisconnected
                                ? 'bg-light-error'
                                : 'bg-warning'
                            }`}
                          />
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-title text-title-md text-light-on-surface">{a.label}</p>
                              <span className="px-2 py-0.5 rounded-md bg-light-surface-container-lowest border border-light-outline-variant font-mono text-[11px] font-semibold text-light-on-surface-variant">
                                #{a.account_number}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full font-label text-[10px] uppercase font-semibold ${
                                  isConnected
                                    ? 'bg-success-container text-on-success-container'
                                    : isDisconnected
                                    ? 'bg-light-error-container text-light-on-error-container'
                                    : 'bg-warning-container text-on-warning-container'
                                }`}
                              >
                                {a.status}
                              </span>
                            </div>
                            <p className="font-body text-[12px] text-light-on-surface-variant mt-0.5">
                              {a.broker_name} ({a.server_name}) • {a.currency} • 1:{a.leverage} • {a.account_type}
                            </p>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="font-mono text-title-md font-bold text-success tabular-nums">
                            ${Number(a.current_equity || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </p>
                          <span className="font-mono text-[11px] text-light-on-surface-variant">
                            Bal ${Number(a.current_balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>

                      {a.last_error && (
                        <div className="px-3 py-1.5 rounded-lg bg-light-error-container text-light-on-error-container font-mono text-[11px]">
                          Error: {a.last_error}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60">
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          Last Sync: {a.last_sync_at ? a.last_sync_at.slice(0, 19).replace('T', ' ') : 'Waiting for EA'}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button type="button" onClick={() => void handleViewLogs(a.id, a.label)} className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-[11px]">
                            Logs
                          </button>
                          <button type="button" onClick={() => void handleRotate(a.id)} className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-[11px]">
                            Rotate Token
                          </button>
                          {isDisconnected ? (
                            <button type="button" onClick={() => void handleReconnect(a.id)} className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                              Reconnect
                            </button>
                          ) : (
                            <button type="button" onClick={() => void handleDisconnect(a.id)} className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest hover:bg-light-surface-container font-label text-[11px]">
                              Pause Sync
                            </button>
                          )}
                          <button type="button" onClick={() => void handleDelete(a.id, a.label)} className="px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-[11px]">
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </article>

          {logsAccountLabel && (
            <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
              <h3 className="font-title text-title-md text-light-on-surface">Sync Logs — {logsAccountLabel}</h3>
              {logs.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant">No sync events received yet.</p>
              ) : (
                <div className="flex flex-col gap-1 max-h-60 overflow-y-auto font-mono text-[12px]">
                  {logs.map((l) => (
                    <div key={l.id} className="p-2 rounded bg-light-surface-container-low flex items-center justify-between gap-2">
                      <span>[{l.event_type}] {l.message}</span>
                      <span className="text-light-on-surface-variant shrink-0">{l.created_at.slice(11, 19)}</span>
                    </div>
                  ))}
                </div>
              )}
            </article>
          )}

          {/* TradingView Auto-Screenshot Chrome Extension */}
          <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">TradingView Auto-Screenshot</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Automatically captures your TradingView chart when MT5 trades open &amp; close (MT5 chart fallback also active).
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-[11px] shrink-0">
                Real-Time Sync
              </span>
            </div>

            <div className="p-3 rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-[12px]">
                <span className="text-light-on-surface-variant">Your KILAJO User ID: </span>
                <strong className="text-light-on-surface">{userId}</strong>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(userId);
                  setCopiedUid(true);
                  window.setTimeout(() => setCopiedUid(false), 2000);
                }}
                className="px-3 py-1 rounded-full bg-light-primary text-white font-label text-[11px]"
              >
                {copiedUid ? 'Copied!' : 'Copy User ID'}
              </button>
            </div>

            <ol className="list-decimal list-inside font-body text-[12px] text-light-on-surface-variant space-y-1">
              <li>Open Chrome → go to <code className="font-mono text-light-on-surface">chrome://extensions</code> and enable <strong>Developer mode</strong>.</li>
              <li>Click <strong>Load unpacked</strong> and select the <code className="font-mono text-light-on-surface">chrome-extension</code> folder in your KILAJO project.</li>
              <li>Click the extension icon, paste your <strong>KILAJO User ID</strong> above, and click <strong>Save &amp; Sync Now</strong>.</li>
            </ol>
          </article>
        </div>
      </div>
    </WorkspaceShell>
  );
};
