// Keeps KILAJO background sync active every 5s while TradingView is open
setInterval(() => {
  try {
    chrome.runtime.sendMessage({ type: 'TV_HEARTBEAT' }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // ignore if extension reloaded
  }
}, 5000);
