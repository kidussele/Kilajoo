const DEFAULT_CONFIG = {
  apiUrl: 'https://kilajo.vercel.app',
  userId: '',
  enabled: true,
};

let isChecking = false;

async function getConfig() {
  const stored = await chrome.storage.local.get(['apiUrl', 'userId', 'enabled', 'capturedKeys']);
  return {
    apiUrl: (stored.apiUrl || DEFAULT_CONFIG.apiUrl).replace(/\/+$/, ''),
    userId: (stored.userId || '').trim(),
    enabled: stored.enabled !== false,
    capturedKeys: stored.capturedKeys || {},
  };
}

async function findTradingViewTab() {
  const tabs = await chrome.tabs.query({ url: ['https://*.tradingview.com/*'] });
  if (!tabs || tabs.length === 0) return null;
  const chartTab = tabs.find((t) => (t.url || '').includes('/chart'));
  if (chartTab) return chartTab;
  const activeTv = tabs.find((t) => t.active);
  return activeTv || tabs[0];
}

async function captureTradingViewTab(tvTab) {
  let prevActiveTab = null;
  if (!tvTab.active) {
    const activeTabs = await chrome.tabs.query({ windowId: tvTab.windowId, active: true });
    prevActiveTab = activeTabs[0] || null;
    await chrome.tabs.update(tvTab.id, { active: true });
    // Allow browser a brief moment to paint the TradingView tab
    await new Promise((r) => setTimeout(r, 250));
  }

  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tvTab.windowId, {
      format: 'jpeg',
      quality: 80,
    });
    return dataUrl;
  } finally {
    if (prevActiveTab && prevActiveTab.id && prevActiveTab.id !== tvTab.id) {
      await chrome.tabs.update(prevActiveTab.id, { active: true }).catch(() => {});
    }
  }
}

async function uploadTradeScreenshot(apiUrl, userId, tradeId, kind, imageDataUrl) {
  const res = await fetch(`${apiUrl}/api/trades/${encodeURIComponent(tradeId)}/screenshot`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-User-Id': userId,
    },
    body: JSON.stringify({ kind, imageDataUrl }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Upload failed (${res.status}): ${text}`);
  }
  return res.json();
}

async function checkAndCaptureTrades(forceLatest = false) {
  if (isChecking) return { ok: false, message: 'Already checking' };
  isChecking = true;
  try {
    const { apiUrl, userId, enabled, capturedKeys } = await getConfig();
    if (!userId) {
      await chrome.storage.local.set({ lastStatus: 'Enter your KILAJO User ID to start.' });
      return { ok: false, message: 'Missing User ID' };
    }
    if (!enabled && !forceLatest) {
      return { ok: false, message: 'Paused' };
    }

    const res = await fetch(`${apiUrl}/api/trades?accountId=ALL`, {
      headers: { 'X-User-Id': userId },
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`API error (${res.status}): ${errText}`);
    }
    const data = await res.json();
    const trades = Array.isArray(data.trades) ? data.trades : [];

    const tvTab = await findTradingViewTab();
    if (!tvTab) {
      await chrome.storage.local.set({
        lastCheckAt: new Date().toISOString(),
        lastError: '',
        lastStatus: `Connected (${trades.length} trades). Open a TradingView tab to enable capture.`,
      });
      return { ok: true, message: 'No TradingView tab open' };
    }

    if (forceLatest && trades.length > 0) {
      const latest = trades[0];
      const shot = await captureTradingViewTab(tvTab);
      const kind = latest.status === 'closed' ? 'after' : 'before';
      await uploadTradeScreenshot(apiUrl, userId, latest.id, kind, shot);
      capturedKeys[`${latest.id}:${kind}`] = Date.now();
      await chrome.storage.local.set({
        capturedKeys,
        lastCheckAt: new Date().toISOString(),
        lastError: '',
        lastStatus: `Captured TradingView (${kind}) for ${latest.symbol}!`,
      });
      return { ok: true, message: `Captured ${kind} for ${latest.symbol}` };
    }

    const nowMs = Date.now();
    const recentCutoff = 30 * 60 * 1000;
    let shotDataUrl = null;
    let capturedCount = 0;

    for (const t of trades) {
      const updatedMs = new Date(t.updated_at || t.opened_at).getTime();
      if (!Number.isFinite(updatedMs) || nowMs - updatedMs > recentCutoff) continue;

      const needsBefore =
        (t.status === 'open' || t.status === 'partial' || t.status === 'closed') &&
        !capturedKeys[`${t.id}:before`];

      const needsAfter =
        t.status === 'closed' &&
        !capturedKeys[`${t.id}:after`];

      if (!needsBefore && !needsAfter) continue;

      if (!shotDataUrl) {
        shotDataUrl = await captureTradingViewTab(tvTab);
      }

      if (needsBefore && shotDataUrl) {
        await uploadTradeScreenshot(apiUrl, userId, t.id, 'before', shotDataUrl);
        capturedKeys[`${t.id}:before`] = nowMs;
        capturedCount += 1;
      }
      if (needsAfter && shotDataUrl) {
        await uploadTradeScreenshot(apiUrl, userId, t.id, 'after', shotDataUrl);
        capturedKeys[`${t.id}:after`] = nowMs;
        capturedCount += 1;
      }
    }

    await chrome.storage.local.set({
      capturedKeys,
      lastCheckAt: new Date().toISOString(),
      lastError: '',
      lastStatus:
        capturedCount > 0
          ? `Uploaded ${capturedCount} TradingView screenshot(s)!`
          : `Active • TradingView ready (${trades.length} trades)`,
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await chrome.storage.local.set({ lastError: msg });
    return { ok: false, error: msg };
  } finally {
    isChecking = false;
  }
}

function ensureAlarm() {
  chrome.alarms.create('kilajo-tv-poll', { periodInMinutes: 1 });
}

chrome.runtime.onInstalled.addListener(ensureAlarm);
chrome.runtime.onStartup.addListener(ensureAlarm);

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'kilajo-tv-poll') {
    void checkAndCaptureTrades(false);
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'RUN_CHECK_NOW' || msg?.type === 'TV_HEARTBEAT') {
    checkAndCaptureTrades(Boolean(msg?.forceLatest))
      .then((res) => sendResponse(res))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
});
