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
  const [error, setError] = useState<string | null>(null);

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
    <WorkspaceShell title="MT5 Integrations" subtitle="Broker-Independent KILAJO Sync EA & Token Security">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg">
        {/* Register Account Form (Never asks for or stores broker passwords) */}
        <article className="lg:col-span-5 p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-light-on-surface">Register MT5 Account</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Generate per-account HMAC credentials for <code className="font-mono">KILAJO_Sync_EA.mq5</code>. Broker passwords are never requested or stored.
            </p>
          </div>
          {error && (
            <div className="p-3 rounded-xl bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}
          <form onSubmit={handleRegister} className="flex flex-col gap-gutter-sm">
            <input type="text" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Account Label" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
            <div className="grid grid-cols-2 gap-gutter-sm">
              <input type="text" value={brokerName} onChange={(e) => setBrokerName(e.target.value)} placeholder="Broker (FTMO, IC Markets)" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low" />
              <input type="text" value={serverName} onChange={(e) => setServerName(e.target.value)} placeholder="MT5 Server" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </div>
            <div className="grid grid-cols-2 gap-gutter-sm">
              <input type="text" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="MT5 Account #" required className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
              <input type="number" value={initialBalance} onChange={(e) => setInitialBalance(e.target.value)} placeholder="Starting Balance" className="rounded-xl border-light-outline-variant bg-light-surface-container-low font-mono" />
            </div>
            <select value={accountType} onChange={(e) => setAccountType(e.target.value)} className="rounded-xl border-light-outline-variant bg-light-surface-container-low">
              <option value="Prop Firm">Prop Firm</option>
              <option value="Personal Live">Personal Live</option>
              <option value="Demo">Demo</option>
            </select>
            <button type="submit" className="py-2.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
              Generate EA Credentials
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

          <div className="p-gutter-md rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
            <strong className="font-label text-label-sm text-light-on-surface">MT5 WebRequest Allowlist</strong>
            <p className="font-body text-[12px] text-light-on-surface-variant">
              In MetaTrader 5, go to <strong>Tools → Options → Expert Advisors</strong>, enable <strong>Allow WebRequest for listed URL</strong>, and add:
            </p>
            <code className="font-mono text-[12px] text-light-primary select-all">{KILAJO_APP_URL}</code>
          </div>
        </article>

        {/* Connected Accounts & Sync Logs */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
          <article className="p-gutter-xl rounded-2xl bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-light-on-surface">Linked MT5 Accounts ({accounts.length})</h2>
            {accounts.length === 0 ? (
              <p className="font-body text-body-sm text-light-on-surface-variant">No accounts registered yet.</p>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                {accounts.map((a) => (
                  <div key={a.id} className="p-gutter-md rounded-xl bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-title text-title-md text-light-on-surface">
                        {a.label} <span className="font-mono text-[12px] text-light-on-surface-variant">#{a.account_number}</span>
                      </p>
                      <p className="font-body text-[12px] text-light-on-surface-variant">
                        {a.broker_name} ({a.server_name}) • Status: <strong>{a.status}</strong> • Last Sync: {a.last_sync_at ? a.last_sync_at.slice(0, 19).replace('T', ' ') : 'Waiting for EA'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => void handleViewLogs(a.id, a.label)} className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-[11px]">
                        Logs
                      </button>
                      <button type="button" onClick={() => void handleRotate(a.id)} className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-[11px]">
                        Rotate Token
                      </button>
                      {a.status === 'disconnected' ? (
                        <button type="button" onClick={() => void handleReconnect(a.id)} className="px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-[11px]">
                          Reconnect
                        </button>
                      ) : (
                        <button type="button" onClick={() => void handleDisconnect(a.id)} className="px-3 py-1 rounded-full border border-light-outline-variant bg-light-surface-container-lowest font-label text-[11px]">
                          Pause Sync
                        </button>
                      )}
                      <button type="button" onClick={() => void handleDelete(a.id, a.label)} className="px-3 py-1 rounded-full bg-light-error-container text-light-on-error-container font-label text-[11px]">
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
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
