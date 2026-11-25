// Zählt die aktive Zeit auf Instagram (über alle Tabs) und sperrt nach dem Intervall.
const DEFAULTS = { intervalMin: 5, usedSeconds: 0, locked: false, enabled: true };

// Ticks nacheinander abarbeiten, damit sich mehrere Tabs nicht gegenseitig überschreiben.
let queue = Promise.resolve();

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg && msg.type === 'tick') {
    queue = queue.then(async () => {
      const s = await chrome.storage.local.get(DEFAULTS);
      if (!s.enabled || s.locked) { sendResponse(s); return; }
      const used = s.usedSeconds + Math.max(0, Math.min(msg.seconds, 30));
      const locked = used >= s.intervalMin * 60;
      const next = { usedSeconds: locked ? 0 : used, locked };
      await chrome.storage.local.set(next);
      sendResponse({ ...s, ...next });
    }).catch(() => sendResponse(null));
    return true; // asynchrone Antwort
  }
});
