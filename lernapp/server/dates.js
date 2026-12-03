// Datums-Hilfen. Datumsangaben sind Strings "YYYY-MM-DD", Zeiten "HH:MM" (lokale Zeit).
const pad = (n) => String(n).padStart(2, "0");

export function dateStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const today = () => dateStr(new Date());

export function parseDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}
export function addDays(s, n) {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
}
export function daysBetween(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}
// 1 = Montag … 7 = Sonntag
export function weekday(s) {
  const w = parseDate(s).getDay();
  return w === 0 ? 7 : w;
}
export function toMin(t) {
  const [h, m] = String(t).split(":").map(Number);
  return h * 60 + (m || 0);
}
export function fromMin(m) {
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}
export function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}
export const WEEKDAYS = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
