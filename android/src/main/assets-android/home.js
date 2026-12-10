import { load, save, STATS_DEFAULTS, levelName } from './store.js';

const $ = id => document.getElementById(id);
const A = window.Android;

async function refresh() {
  const s = await load(STATS_DEFAULTS);
  $('score').textContent = s.score;
  $('level').textContent = levelName(s.score);
  $('streak').textContent = `${s.streak} / ${s.bestStreak}`;
  $('rf').textContent = `${s.solved} / ${s.failed}`;
  if (!A) return;
  const on = A.isServiceOn();
  const enabled = A.isEnabled();
  const interval = A.getIntervalMin();
  $('setup').hidden = on;
  $('running').hidden = !on;
  $('interval').textContent = interval;
  $('enabled').checked = enabled;
  $('blockReels').checked = A.isBlockReels();
  const total = interval * 60, used = A.getUsedSeconds(), left = Math.max(0, total - used);
  $('runTitle').textContent = enabled ? '✅ Wächter ist aktiv' : '⏸️ Wächter ist pausiert';
  $('timeText').textContent = !enabled ? 'Instagram wird gerade nicht überwacht.'
    : A.isLocked() ? 'Gesperrt – beim nächsten Öffnen von Instagram wartet eine Aufgabe!'
    : `Noch ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} min Instagram bis zur nächsten Aufgabe`;
  $('timeBar').style.width = (A.isLocked() ? 100 : Math.min(100, 100 * used / total)) + '%';
}
window.refresh = refresh;

$('minus').onclick = () => { A.setIntervalMin(A.getIntervalMin() - 1); refresh(); };
$('plus').onclick = () => { A.setIntervalMin(A.getIntervalMin() + 1); refresh(); };
$('enabled').onchange = e => { A.setEnabled(e.target.checked); refresh(); };
$('blockReels').onchange = e => { A.setBlockReels(e.target.checked); refresh(); };
$('reset').onclick = async () => {
  if (confirm('Punkte, Serie und Statistik wirklich zurücksetzen?')) { await save({ ...STATS_DEFAULTS }); refresh(); }
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(refresh, 2000);
refresh();
