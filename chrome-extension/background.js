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
  const activeTv = tabs.find((t) => t.active);
  return activeTv || tabs[0];
}

async function captureTradingViewTab(tab) {
  // Capture the window containing the TradingView tab
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: 'jpeg',
    quality: 82,
  });
  return dataUrl;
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

async function checkAndCaptureTrades() {
  if (isChecking) return;
  isChecking = true;
  try {
    const { apiUrl, userId, enabled, capturedKeys } = await getConfig();
    if (!enabled || !userId) return;

    const res = await fetch(`${apiUrl}/api/trades?accountId=ALL`, {
      headers: { 'X-User-Id': userId },
    });
    if (!res.ok) return;
    const data = await res.json();
    const trades = Array.isArray(data.trades) ? data.trades : [];

    // Only auto-capture recent trades (opened/updated within last 30 minutes)
    const nowMs = Date.now();
    const recentCutoff = 30 * 60 * 1000;

    let tvTab = null;
    let shotDataUrl = null;

    for (const t of trades) {
      const updatedMs = new Date(t.updated_at || t.opened_at).getTime();
      if (!Number.isFinite(updatedMs) || nowMs - updatedMs > recentCutoff) continue;

      const needsBefore =
        (t.status === 'open' || t.status === 'partial' || t.status === 'closed') &&
        !t.screenshot_before &&
        !capturedKeys[`${t.id}:before`];

      const needsAfter =
        t.status === 'closed' &&
        !t.screenshot_after &&
        !capturedKeys[`${t.id}:after`];

      if (!needsBefore && !needsAfter) continue;

      if (!tvTab) {
        tvTab = await findTradingViewTab();
        if (!tvTab) break;
        shotDataUrl = await captureTradingViewTab(tvTab);
      }

      if (needsBefore && shotDataUrl) {
        await uploadTradeScreenshot(apiUrl, userId, t.id, 'before', shotDataUrl);
        capturedKeys[`${t.id}:before`] = nowMs;
      }
      if (needsAfter && shotDataUrl) {
        await uploadTradeScreenshot(apiUrl, userId, t.id, 'after', shotDataUrl);
        capturedKeys[`${t.id}:after`] = nowMs;
      }
    }

    await chrome.storage.local.set({
      capturedKeys,
      lastCheckAt: new Date().toISOString(),
    });
  } catch (err) {
    await chrome.storage.local.set({
      lastError: err instanceof Error ? err.message : String(err),
    });
  } finally {
    isChecking = false;
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create('kilajo-tv-poll', { periodInMinutes: 1 });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'kilajo-tv-poll') {
    void checkAndCaptureTrades();
  }
});

// Fast 4s polling while service worker is awake
setInterval(() => {
  void checkAndCaptureTrades();
}, 4000);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'RUN_CHECK_NOW') {
    checkAndCaptureTrades()
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: String(e) }));
    return true;
  }
});
