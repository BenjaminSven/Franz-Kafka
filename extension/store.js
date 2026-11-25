// Speicher-Abstraktion: chrome.storage in der Erweiterung, sonst localStorage (Web-Version).
export const isExtension = typeof chrome !== 'undefined' && !!(chrome.storage && chrome.storage.local);
const PREFIX = 'schachwaechter.';

export async function load(defaults) {
  if (isExtension) return chrome.storage.local.get(defaults);
  const out = {};
  for (const [k, d] of Object.entries(defaults)) {
    const raw = localStorage.getItem(PREFIX + k);
    out[k] = raw === null ? d : JSON.parse(raw);
  }
  return out;
}

export async function save(obj) {
  if (isExtension) return chrome.storage.local.set(obj);
  for (const [k, v] of Object.entries(obj)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
}

export const STATS_DEFAULTS = { score: 1000, streak: 0, bestStreak: 0, bestScore: 1000, solved: 0, failed: 0, seen: [] };

export function levelName(score) {
  if (score < 800) return 'Einsteiger';
  if (score < 1100) return 'Anfänger';
  if (score < 1400) return 'Fortgeschritten';
  if (score < 1700) return 'Vereinsspieler';
  if (score < 2000) return 'Experte';
  if (score < 2300) return 'Meisterkandidat';
  return 'Großmeister-Niveau';
}
