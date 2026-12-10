import { STATS_DEFAULTS, levelName } from './store.js';

const $ = id => document.getElementById(id);
const DEF = { ...STATS_DEFAULTS, intervalMin: 5, usedSeconds: 0, locked: false, enabled: true, blockReels: true };

async function refresh() {
  const s = await chrome.storage.local.get(DEF);
  $('score').textContent = s.score;
  $('level').textContent = levelName(s.score);
  $('streak').textContent = `${s.streak} / ${s.bestStreak}`;
  $('rf').textContent = `${s.solved} / ${s.failed}`;
  if (document.activeElement !== $('interval')) $('interval').value = s.intervalMin;
  $('enabled').checked = s.enabled;
  $('blockReels').checked = s.blockReels;
  const total = s.intervalMin * 60;
  const left = Math.max(0, total - s.usedSeconds);
  $('timeText').textContent = !s.enabled ? 'Pausiert' : s.locked ? 'Gesperrt – Aufgabe wartet auf Instagram!'
    : `Noch ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')} min Instagram bis zur nächsten Aufgabe`;
  $('timeBar').style.width = (s.locked ? 100 : Math.min(100, 100 * s.usedSeconds / total)) + '%';
}

$('interval').addEventListener('change', e => {
  const v = Math.max(1, Math.min(120, parseInt(e.target.value, 10) || 5));
  chrome.storage.local.set({ intervalMin: v });
});
$('enabled').addEventListener('change', e => chrome.storage.local.set({ enabled: e.target.checked }));
$('blockReels').addEventListener('change', e => chrome.storage.local.set({ blockReels: e.target.checked }));
$('train').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('puzzle.html?mode=train') });
$('reset').onclick = async () => {
  if (confirm('Punkte, Serie und Statistik wirklich zurücksetzen?')) {
    await chrome.storage.local.set({ ...STATS_DEFAULTS });
    refresh();
  }
};
chrome.storage.onChanged.addListener(refresh);
refresh();
