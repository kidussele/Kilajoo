const apiUrlEl = document.getElementById('apiUrl');
const userIdEl = document.getElementById('userId');
const enabledEl = document.getElementById('enabled');
const saveBtn = document.getElementById('saveBtn');
const testBtn = document.getElementById('testBtn');
const statusEl = document.getElementById('status');

chrome.storage.local.get(['apiUrl', 'userId', 'enabled', 'lastCheckAt', 'lastError', 'lastStatus'], (data) => {
  apiUrlEl.value = data.apiUrl || 'https://kilajo.vercel.app';
  userIdEl.value = data.userId || '';
  enabledEl.checked = data.enabled !== false;
  if (data.lastError) {
    statusEl.textContent = `Error: ${data.lastError}`;
    statusEl.style.color = '#BF0715';
  } else if (data.lastStatus) {
    statusEl.textContent = data.lastStatus;
  } else if (data.lastCheckAt) {
    statusEl.textContent = `Last check: ${data.lastCheckAt}`;
  }
});

saveBtn.addEventListener('click', () => {
  const apiUrl = apiUrlEl.value.trim().replace(/\/+$/, '') || 'https://kilajo.vercel.app';
  const userId = userIdEl.value.trim();
  const enabled = enabledEl.checked;

  chrome.storage.local.set({ apiUrl, userId, enabled, lastError: '' }, () => {
    statusEl.style.color = '#006D30';
    statusEl.textContent = 'Saved! Checking TradingView & trades...';
    chrome.runtime.sendMessage({ type: 'RUN_CHECK_NOW' }, (resp) => {
      if (resp?.ok) {
        statusEl.textContent = resp.message || 'Active! TradingView auto-capture is running.';
      } else {
        statusEl.style.color = '#BF0715';
        statusEl.textContent = resp?.error || resp?.message || 'Could not reach KILAJO API.';
      }
    });
  });
});

if (testBtn) {
  testBtn.addEventListener('click', () => {
    statusEl.style.color = '#002664';
    statusEl.textContent = 'Capturing TradingView chart for latest trade...';
    chrome.runtime.sendMessage({ type: 'RUN_CHECK_NOW', forceLatest: true }, (resp) => {
      if (resp?.ok) {
        statusEl.style.color = '#006D30';
        statusEl.textContent = resp.message || 'Captured TradingView screenshot!';
      } else {
        statusEl.style.color = '#BF0715';
        statusEl.textContent = resp?.error || resp?.message || 'Capture failed.';
      }
    });
  });
}
