import { Chess } from './lib/chess.js';
import { load, save, isExtension, STATS_DEFAULTS, levelName } from './store.js';

// ---------- Einstellungen ----------
const K = 32;              // max. Punkte pro Aufgabe (wie beim Elo-System)
const MIN_SCORE = 400;
const SEEN_MEMORY = 400;   // so viele zuletzt gesehene Aufgaben nicht wiederholen
const REQUIRED = 2;        // so viele richtige Lösungen braucht es, um Instagram freizuschalten
const params = new URLSearchParams(location.search);
const MODE = params.get('mode') || (isExtension ? 'train' : 'web'); // lock | train | web

const THEMES = {
  mate: 'Matt', mateIn1: 'Matt in 1', mateIn2: 'Matt in 2', mateIn3: 'Matt in 3', mateIn4: 'Matt in 4', mateIn5: 'Matt in 5+',
  fork: 'Gabel', pin: 'Fesselung', skewer: 'Spieß', discoveredAttack: 'Abzugsangriff', doubleCheck: 'Doppelschach',
  hangingPiece: 'Hängende Figur', sacrifice: 'Opfer', deflection: 'Ablenkung', attraction: 'Hinlenkung',
  backRankMate: 'Grundreihenmatt', smotheredMate: 'Ersticktes Matt', promotion: 'Umwandlung', advancedPawn: 'Freibauer',
  trappedPiece: 'Gefangene Figur', quietMove: 'Stiller Zug', defensiveMove: 'Verteidigung', zugzwang: 'Zugzwang',
  interference: 'Verstellung', clearance: 'Räumung', capturingDefender: 'Verteidiger schlagen', xRayAttack: 'Röntgenangriff',
  intermezzo: 'Zwischenzug', exposedKing: 'Offener König', kingsideAttack: 'Königsangriff', queensideAttack: 'Damenflügelangriff',
  endgame: 'Endspiel', middlegame: 'Mittelspiel', opening: 'Eröffnung', crushing: 'Entscheidend', advantage: 'Vorteil',
  equality: 'Ausgleich', enPassant: 'En passant', castling: 'Rochade', underPromotion: 'Unterverwandlung',
  rookEndgame: 'Turmendspiel', pawnEndgame: 'Bauernendspiel', queenEndgame: 'Damenendspiel', knightEndgame: 'Springerendspiel',
  bishopEndgame: 'Läuferendspiel', short: 'Kurz', long: 'Lang', veryLong: 'Sehr lang', oneMove: 'Ein Zug',
  anastasiaMate: 'Anastasias Matt', arabianMate: 'Arabisches Matt', hookMate: 'Hakenmatt', bodenMate: 'Bodens Matt',
  doubleBishopMate: 'Läuferpaar-Matt', dovetailMate: 'Schwalbenschwanzmatt', attackingF2F7: 'Angriff auf f2/f7',
};
const SHOWN_THEMES = new Set(Object.keys(THEMES).filter(t => !['short', 'long', 'veryLong', 'oneMove', 'crushing', 'advantage', 'equality', 'middlegame', 'opening', 'endgame', 'mate'].includes(t)));

// ---------- DOM ----------
const $ = id => document.getElementById(id);
const boardEl = $('board');

// ---------- Zustand ----------
let stats, puzzles;
let game, puzzle, solution, step, orientation, playerColor;
let selected = null, lastMove = null, hintSq = null, marks = {};
let busy = false, finished = false, usedHint = false, penalized = false, moveMistakes = 0, hintTo = null;

init();

async function init() {
  stats = await load(STATS_DEFAULTS);
  puzzles = await fetch('puzzles.json').then(r => r.json());
  renderStats();
  $('next').onclick = () => nextPuzzle();
  $('hint').onclick = showHint;
  soundOn = (await load({ soundOn: true })).soundOn;
  const sb = $('sound');
  const paintSound = () => { sb.textContent = soundOn ? '🔊' : '🔇'; sb.title = soundOn ? 'Ton aus' : 'Ton an'; };
  paintSound();
  sb.onclick = async () => { soundOn = !soundOn; paintSound(); await save({ soundOn }); };
  setupInput();

  if (MODE === 'web') {
    const web = await load({ unlockedUntil: 0, intervalMin: 5 });
    if (Date.now() < web.unlockedUntil) {
      showFreeBanner(web.unlockedUntil);
    }
  }
  if (MODE === 'lock') {
    const { lockProgress } = await load({ lockProgress: 0 });
    const b = $('banner');
    b.hidden = false;
    b.textContent = `⏰ Zeit für eine Pause von Instagram: Löse ${REQUIRED} Aufgaben richtig, um weiterzumachen.` +
      (lockProgress > 0 ? ` (${lockProgress} von ${REQUIRED} geschafft)` : '');
  }
  nextPuzzle();
}

function showFreeBanner(until) {
  const b = $('banner');
  b.hidden = false;
  const tick = () => {
    const left = Math.max(0, until - Date.now());
    if (left <= 0) { b.textContent = 'Deine freie Zeit ist um – löse eine Aufgabe! ♟️'; return; }
    const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
    b.textContent = `✅ Instagram ist noch ${m}:${String(s).padStart(2, '0')} min frei. Du kannst zurück – oder weiter trainieren.`;
    setTimeout(tick, 1000);
  };
  tick();
}

// ---------- Aufgabenauswahl (passend zum Punktestand) ----------
function pickPuzzle() {
  const seen = new Set(stats.seen);
  const target = stats.score + (Math.random() * 100 - 50);
  for (const w of [75, 150, 300, 600, 1200, Infinity]) {
    const cands = puzzles.filter(p => Math.abs(p[3] - target) <= w && !seen.has(p[0]));
    if (cands.length >= 8 || w === Infinity) {
      const pool = cands.length ? cands : puzzles;
      return pool[Math.floor(Math.random() * pool.length)];
    }
  }
}

function nextPuzzle() {
  const p = pickPuzzle();
  puzzle = { id: p[0], fen: p[1], moves: p[2].split(' '), rating: p[3], themes: p[4].split(' ') };
  game = new Chess(puzzle.fen);
  solution = puzzle.moves;
  step = 0;
  // Der erste Zug ist der Zug des Gegners, danach bist du dran.
  playerColor = game.turn() === 'w' ? 'b' : 'w';
  orientation = playerColor;
  selected = null; lastMove = null; hintSq = null; hintTo = null; marks = {};
  finished = false; usedHint = false; penalized = false; moveMistakes = 0; busy = true;

  $('next').hidden = true;
  $('hint').hidden = false; $('hint').disabled = true;
  $('delta').hidden = true;
  setFeedback('turn');
  $('meta').textContent = `Schwierigkeit ${puzzle.rating}`;
  render();

  setTimeout(async () => {
    await playUci(solution[0], true);
    step = 1;
    busy = false;
    $('hint').disabled = false;
  }, 700);
}

// ---------- Züge ----------
function uciOf(m) { return m.from + m.to + (m.promotion || ''); }

function playUci(uci, animate) {
  const from = uci.slice(0, 2), to = uci.slice(2, 4), promotion = uci[4];
  const fromEl = animate ? pieceEl(from) : null;
  const move = game.move({ from, to, promotion });
  lastMove = [from, to];
  moveSound(move);
  if (fromEl) return animateMove(fromEl, from, to).then(render);
  render();
  return Promise.resolve();
}

function moveSound(move) {
  sound(move && move.captured ? 'Capture' : 'Move');
}

function animateMove(el, from, to) {
  const a = sqRect(from), b = sqRect(to);
  el.classList.add('anim');
  el.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px)`;
  return new Promise(r => setTimeout(r, 230));
}

function tryUserMove(from, to) {
  if (busy || finished) return false;
  const piece = game.get(from);
  if (!piece || piece.color !== playerColor) return false;
  const expected = solution[step];
  let promotion;
  if (piece.type === 'p' && (to[1] === '8' || to[1] === '1')) {
    promotion = (expected && expected.slice(0, 4) === from + to && expected[4]) || 'q';
  }
  const prevLast = lastMove;
  let move;
  try { move = game.move({ from, to, promotion }); } catch { return false; } // illegaler Zug
  selected = null; lastMove = [from, to];

  const correct = uciOf(move) === expected || game.isCheckmate();
  if (!correct) {
    marks = { [to]: 'bad' };
    render();
    busy = true;
    sound('Error');
    setTimeout(() => { game.undo(); lastMove = prevLast; onMistake(); }, 550);
    return true;
  }
  moveSound(move);
  hintSq = null; hintTo = null; moveMistakes = 0;
  step++;
  marks = { [to]: 'good' };
  render();
  if (step >= solution.length || game.isCheckmate()) { succeed(); return true; }
  busy = true;
  setFeedback('good');
  setTimeout(async () => {
    marks = {};
    await playUci(solution[step], true);
    step++;
    busy = false;
  }, 450);
  return true;
}

// Fehler: Punkte abziehen (einmal pro Aufgabe), Zug zurücknehmen, Figur blau markieren.
async function onMistake() {
  moveMistakes++;
  marks = {};
  hintSq = solution[step].slice(0, 2);
  hintTo = moveMistakes >= 2 ? solution[step].slice(2, 4) : null;
  busy = false;
  render();
  setFeedback('fail');
  if (!penalized) {
    penalized = true;
    const delta = -Math.max(1, Math.round(K * expected(stats.score, puzzle.rating)));
    stats.score = Math.max(MIN_SCORE, stats.score + delta);
    stats.streak = 0;
    stats.failed += 1;
    await save(stats);
    renderStats();
    showDelta(delta);
  }
}

// ---------- Punkte ----------
function expected(score, rating) { return 1 / (1 + Math.pow(10, (rating - score) / 400)); }

async function succeed() {
  finished = true;
  $('hint').hidden = true;
  stats.seen = [...stats.seen, puzzle.id].slice(-SEEN_MEMORY);
  showInfo();

  if (penalized) {
    // Mit Fehler gelöst: keine Pluspunkte, zählt nicht für die Freischaltung.
    await save(stats);
    sound('Confirmation');
    setFeedback('doneWithMistake');
    if (MODE === 'lock' || MODE === 'web') {
      await sleep(2200);
      nextPuzzle();
    } else {
      $('next').hidden = false;
    }
    return;
  }

  const E = expected(stats.score, puzzle.rating);
  const delta = Math.max(1, Math.round(K * (1 - E) * (usedHint ? 0.5 : 1)));
  stats.score += delta;
  stats.streak += 1;
  stats.solved += 1;
  stats.bestStreak = Math.max(stats.bestStreak, stats.streak);
  stats.bestScore = Math.max(stats.bestScore, stats.score);
  await save(stats);
  renderStats();
  showDelta(delta);
  sound('GenericNotify');
  setFeedback('win');

  if (MODE === 'lock' || MODE === 'web') {
    const progress = (await load({ lockProgress: 0 })).lockProgress + 1;
    if (progress < REQUIRED) {
      await save({ lockProgress: progress });
      $('banner').hidden = false;
      $('banner').textContent = `👍 ${progress} von ${REQUIRED} geschafft – noch ${REQUIRED - progress}!`;
      await sleep(1800);
      nextPuzzle();
      return;
    }
    await save({ lockProgress: 0 });
  }

  if (MODE === 'lock') {
    $('banner').textContent = `🎉 ${REQUIRED} von ${REQUIRED} gelöst! Instagram wird wieder freigegeben …`;
    await sleep(1500);
    if (window.Android) window.Android.unlock(); // Android-App
    else await save({ locked: false, usedSeconds: 0 });
    return;
  }
  if (MODE === 'web') {
    const { intervalMin } = await load({ intervalMin: 5 });
    const until = Date.now() + intervalMin * 60000;
    await save({ unlockedUntil: until });
    showFreeBanner(until);
  }
  $('next').hidden = false;
}

function showDelta(delta) {
  const d = $('delta');
  d.textContent = (delta > 0 ? '+' : '') + delta;
  d.className = 'delta ' + (delta > 0 ? 'plus' : 'minus');
  d.hidden = false;
  clearTimeout(showDelta.t);
  showDelta.t = setTimeout(() => { d.hidden = true; }, 1400);
}

function showInfo() {
  const themes = puzzle.themes.filter(t => SHOWN_THEMES.has(t)).map(t => THEMES[t]);
  $('meta').innerHTML = `Schwierigkeit ${puzzle.rating}${themes.length ? ' · ' + themes.slice(0, 3).join(', ') : ''}<br>` +
    `<a href="https://lichess.org/training/${puzzle.id}" target="_blank" rel="noopener">auf lichess ansehen</a>`;
}

function showHint() {
  if (busy || finished || step >= solution.length) return;
  usedHint = true;
  hintSq = solution[step].slice(0, 2);
  $('hint').disabled = true;
  render();
}

// ---------- Rückmeldung (wie bei lichess) ----------
function setFeedback(kind) {
  const side = playerColor === 'w' ? 'Weiß' : 'Schwarz';
  const f = $('feedback');
  const icon = $('fbIcon'), title = $('fbTitle'), sub = $('fbSub');
  f.className = 'feedback ' + kind;
  icon.className = 'fb-icon';
  if (kind === 'turn') {
    icon.className = 'fb-icon pc ' + playerColor + 'k';
    icon.textContent = '';
    title.textContent = 'Du bist am Zug';
    sub.textContent = `Finde den besten Zug für ${side}.`;
  } else if (kind === 'good') {
    icon.textContent = '✓';
    title.textContent = 'Bester Zug!';
    sub.textContent = 'Weiter so …';
  } else if (kind === 'fail') {
    icon.textContent = '✗';
    title.textContent = 'Das ist nicht der Zug!';
    sub.textContent = hintTo ? 'Ziehe die blaue Figur auf das blaue Feld.' : 'Tipp: Die blau markierte Figur muss ziehen.';
  } else if (kind === 'win') {
    icon.textContent = '✓';
    title.textContent = usedHint ? 'Gelöst (mit Tipp)!' : pickPraise();
    sub.textContent = 'Aufgabe gelöst.';
  } else if (kind === 'doneWithMistake') {
    icon.textContent = '✓';
    title.textContent = 'Geschafft – aber mit Fehler';
    sub.textContent = MODE === 'train' ? 'Keine Pluspunkte für diese Aufgabe.' : 'Zählt nicht – es kommt eine neue Aufgabe.';
  }
}

// ---------- Sound ----------
const SOUNDS = {};
let soundOn = true;
function sound(name) {
  if (!soundOn) return;
  try {
    const a = (SOUNDS[name] ||= new Audio(`sounds/${name}.mp3`));
    a.currentTime = 0;
    a.volume = 0.7;
    a.play().catch(() => {});
  } catch { /* egal */ }
}

const PRAISE = ['Stark! 💪', 'Richtig! 🎯', 'Sehr gut! ♟️', 'Genau so! ✅', 'Brillant! ✨'];
function pickPraise() { return PRAISE[Math.floor(Math.random() * PRAISE.length)]; }

function renderStats() {
  $('score').textContent = stats.score;
  $('level').textContent = levelName(stats.score);
  $('streak').textContent = stats.streak + (stats.streak >= 3 ? ' 🔥' : '');
}


// ---------- Brett ----------
const FILES = 'abcdefgh';
function squaresInOrder() {
  const out = [];
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const file = orientation === 'w' ? f : 7 - f;
    const rank = orientation === 'w' ? 8 - r : r + 1;
    out.push({ sq: FILES[file] + rank, light: (file + rank) % 2 === 0, r, f });
  }
  return out;
}

function render() {
  const legalTargets = new Map();
  if (selected) for (const m of game.moves({ square: selected, verbose: true })) legalTargets.set(m.to, true);
  let checkSq = null;
  if (game.inCheck()) {
    const turn = game.turn();
    for (const row of game.board()) for (const c of row) if (c && c.type === 'k' && c.color === turn) checkSq = c.square;
  }
  boardEl.innerHTML = '';
  for (const { sq, light, r, f } of squaresInOrder()) {
    const d = document.createElement('div');
    d.className = 'sq ' + (light ? 'light' : 'dark');
    d.dataset.sq = sq;
    if (lastMove && lastMove.includes(sq)) d.classList.add('last');
    if (selected === sq) d.classList.add('sel');
    if (hintSq === sq || hintTo === sq) d.classList.add('hint');
    if (checkSq === sq) d.classList.add('check');
    if (marks[sq]) d.classList.add(marks[sq]);
    const p = game.get(sq);
    if (legalTargets.has(sq)) d.classList.add('dot', ...(p ? ['occ'] : []));
    if (p) {
      const pc = document.createElement('div');
      pc.className = `pc ${p.color}${p.type}`;
      d.appendChild(pc);
    }
    if (f === 0) d.insertAdjacentHTML('beforeend', `<span class="coord rank">${sq[1]}</span>`);
    if (r === 7) d.insertAdjacentHTML('beforeend', `<span class="coord file">${sq[0]}</span>`);
    boardEl.appendChild(d);
  }
}

function sqEl(sq) { return boardEl.querySelector(`[data-sq="${sq}"]`); }
function pieceEl(sq) { const s = sqEl(sq); return s && s.querySelector('.pc'); }
function sqRect(sq) { return sqEl(sq).getBoundingClientRect(); }
function sqAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const s = el && el.closest && el.closest('.sq');
  return s ? s.dataset.sq : null;
}

// Klicken oder Ziehen
function setupInput() {
  let drag = null;
  boardEl.addEventListener('pointerdown', e => {
    if (busy || finished) return;
    const sq = sqAt(e.clientX, e.clientY);
    if (!sq) return;
    const p = game.get(sq);
    if (selected && sq !== selected && !(p && p.color === playerColor)) {
      const from = selected;
      selected = null;
      if (!tryUserMove(from, sq)) render();
      return;
    }
    if (p && p.color === playerColor) {
      const wasSelected = selected === sq;
      selected = sq;
      render();
      drag = { from: sq, x: e.clientX, y: e.clientY, ghost: null, wasSelected };
      boardEl.setPointerCapture(e.pointerId);
    } else {
      selected = null; render();
    }
  });
  boardEl.addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) {
      const src = pieceEl(drag.from);
      if (!src) return;
      const size = sqRect(drag.from).width;
      const g = document.createElement('div');
      g.className = src.className.replace('anim', '') + ' drag-ghost';
      g.style.width = g.style.height = size + 'px';
      document.body.appendChild(g);
      src.classList.add('dragging');
      drag.ghost = g; drag.size = size;
    }
    if (drag.ghost) {
      drag.ghost.style.left = (e.clientX - drag.size / 2) + 'px';
      drag.ghost.style.top = (e.clientY - drag.size / 2) + 'px';
    }
  });
  const end = e => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.ghost) {
      d.ghost.remove();
      const to = sqAt(e.clientX, e.clientY);
      if (to && to !== d.from) { if (!tryUserMove(d.from, to)) { render(); } return; }
      render();
    } else if (d.wasSelected) {
      selected = null; render(); // erneuter Klick hebt Auswahl auf
    }
  };
  boardEl.addEventListener('pointerup', end);
  boardEl.addEventListener('pointercancel', end);
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
