// Läuft auf instagram.com: misst sichtbare Zeit und zeigt bei Sperre die Schachaufgabe.
(() => {
  const OVERLAY_ID = 'schach-waechter-overlay';
  let locked = false;
  let pending = 0;
  let last = Date.now();
  let alive = true;

  function ext(fn) {
    try { if (alive && chrome.runtime && chrome.runtime.id) return fn(); }
    catch (e) { alive = false; } // Erweiterung wurde neu geladen
  }

  function buildOverlay() {
    const wrap = document.createElement('div');
    wrap.id = OVERLAY_ID;
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(22,21,18,.94);' +
      'display:flex;align-items:center;justify-content:center;backdrop-filter:blur(8px);';
    const frame = document.createElement('iframe');
    frame.src = chrome.runtime.getURL('puzzle.html?mode=lock');
    frame.allow = 'autoplay';
    frame.style.cssText = 'width:min(560px,100vw);height:min(860px,100vh);border:0;border-radius:16px;' +
      'background:#161512;box-shadow:0 20px 60px rgba(0,0,0,.6);';
    wrap.appendChild(frame);
    // Klicks/Scrollen nicht an Instagram durchreichen
    ['wheel', 'touchmove', 'keydown'].forEach(t => wrap.addEventListener(t, e => e.stopPropagation(), true));
    return wrap;
  }

  function ensureOverlay() {
    if (!locked || !document.documentElement) return;
    if (!document.getElementById(OVERLAY_ID)) document.documentElement.appendChild(buildOverlay());
    document.querySelectorAll('video, audio').forEach(v => { if (!v.paused) v.pause(); });
    if (document.body) document.body.style.overflow = 'hidden';
  }

  function removeOverlay() {
    const el = document.getElementById(OVERLAY_ID);
    if (el) el.remove();
    if (document.body) document.body.style.overflow = '';
  }

  function setLocked(v) {
    locked = !!v;
    locked ? ensureOverlay() : removeOverlay();
  }

  ext(() => {
    chrome.storage.local.get({ locked: false, enabled: true }, s => setLocked(s.enabled && s.locked));
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes.locked || changes.enabled) {
        chrome.storage.local.get({ locked: false, enabled: true }, s => setLocked(s.enabled && s.locked));
      }
    });
  });

  // ---------- Reels sperren ----------
  let blockReels = true;
  ext(() => {
    chrome.storage.local.get({ blockReels: true }, s => { blockReels = s.blockReels; checkReels(); });
    chrome.storage.onChanged.addListener((c, area) => {
      if (area === 'local' && c.blockReels) { blockReels = c.blockReels.newValue; checkReels(); }
    });
  });
  const REELS_CSS_ID = 'schach-waechter-noreels';
  function checkReels() {
    const css = document.getElementById(REELS_CSS_ID);
    if (!blockReels) { if (css) css.remove(); return; }
    if (!css && document.documentElement) {
      const st = document.createElement('style');
      st.id = REELS_CSS_ID;
      st.textContent = 'a[href^="/reels/"], a[href="/reels"] { display: none !important; }';
      document.documentElement.appendChild(st);
    }
    if (/^\/reels?(\/|$)/.test(location.pathname)) {
      document.querySelectorAll('video').forEach(v => v.pause());
      location.replace('/');
    }
  }
  document.addEventListener('click', e => {
    const a = blockReels && e.target.closest && e.target.closest('a[href^="/reels"]');
    if (a) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  setInterval(checkReels, 700);

  // Overlay wiederherstellen, falls Instagram/Nutzer es entfernt
  new MutationObserver(() => { if (locked) ensureOverlay(); })
    .observe(document, { childList: true, subtree: true });

  setInterval(() => {
    const now = Date.now();
    const dt = Math.min((now - last) / 1000, 5);
    last = now;
    if (locked) { ensureOverlay(); return; }
    if (document.visibilityState === 'visible') pending += dt;
    if (pending >= 5) {
      const seconds = pending;
      pending = 0;
      ext(() => chrome.runtime.sendMessage({ type: 'tick', seconds }, res => {
        void chrome.runtime.lastError;
        if (res && res.locked && res.enabled) setLocked(true);
      }));
    }
  }, 1000);
})();
