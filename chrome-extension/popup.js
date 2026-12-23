const apiUrlEl = document.getElementById('apiUrl');
const userIdEl = document.getElementById('userId');
const enabledEl = document.getElementById('enabled');
const saveBtn = document.getElementById('saveBtn');
const statusEl = document.getElementById('status');

chrome.storage.local.get(['apiUrl', 'userId', 'enabled', 'lastCheckAt', 'lastError'], (data) => {
  apiUrlEl.value = data.apiUrl || 'https://kilajo.vercel.app';
  userIdEl.value = data.userId || '';
  enabledEl.checked = data.enabled !== false;
  if (data.lastError) {
    statusEl.textContent = `Last error: ${data.lastError}`;
    statusEl.style.color = '#BF0715';
  } else if (data.lastCheckAt) {
    statusEl.textContent = `Last sync check: ${data.lastCheckAt}`;
  }
});

saveBtn.addEventListener('click', () => {
  const apiUrl = apiUrlEl.value.trim().replace(/\/+$/, '') || 'https://kilajo.vercel.app';
  const userId = userIdEl.value.trim();
  const enabled = enabledEl.checked;

  chrome.storage.local.set({ apiUrl, userId, enabled, lastError: '' }, () => {
    statusEl.style.color = '#006D30';
    statusEl.textContent = 'Saved! Checking trades now...';
    chrome.runtime.sendMessage({ type: 'RUN_CHECK_NOW' }, (resp) => {
      if (resp?.ok) {
        statusEl.textContent = 'Saved & active! Keep TradingView open for auto-screenshots.';
      } else {
        statusEl.style.color = '#BF0715';
        statusEl.textContent = resp?.error || 'Could not reach KILAJO API.';
      }
    });
  });
});
