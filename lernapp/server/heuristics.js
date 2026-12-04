// Kostenlose Erkennung ohne KI: findet in E-Mails/Nachrichten Datum, Fach und ob es um
// Hausaufgaben oder eine Klausur geht. Ergebnis ist ein Vorschlag, den man mit einem Tipp übernimmt.
import { today, addDays, weekday, dateStr } from "./dates.js";

// Gängige Fachnamen und Abkürzungen → Standardname
const ALIASES = [
  [/\bmathe(matik)?\b|\bma\b/i, "Mathematik"],
  [/\bdeutsch\b|\bde\b/i, "Deutsch"],
  [/\benglisch\b|\benglish\b|\ben\b/i, "Englisch"],
  [/\bbio(logie)?\b/i, "Biologie"],
  [/\bchemie\b|\bch\b/i, "Chemie"],
  [/\bphysik\b|\bph\b/i, "Physik"],
  [/\bgeschichte\b|\bge\b/i, "Geschichte"],
  [/\bpgw\b|\bpolitik\b/i, "PGW"],
  [/\bgeo(graphie|grafie)?\b/i, "Geographie"],
  [/\binformatik\b|\binf\b/i, "Informatik"],
  [/\bspanisch\b|\bspa?\b/i, "Spanisch"],
  [/\bfranz(ösisch)?\b|\bfr\b/i, "Französisch"],
  [/\blatein\b|\bla\b/i, "Latein"],
  [/\bkunst\b/i, "Kunst"],
  [/\bmusik\b/i, "Musik"],
  [/\bsport\b/i, "Sport"],
  [/\breligion\b|\brel\b/i, "Religion"],
  [/\bphilosophie\b|\bphilo\b/i, "Philosophie"],
  [/\btheater\b|\bdsp\b/i, "Theater"],
  [/\bwirtschaft\b/i, "Wirtschaft"],
  [/\bseminar\b/i, "Seminar"],
];

const norm = (s) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export function findSubject(text, subjects = []) {
  // 1) Fächer aus dem eigenen Stundenplan direkt im Text
  for (const s of subjects) {
    if (s.length >= 3 && new RegExp(`\\b${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(text)) return s;
  }
  // 2) Abkürzungen → passendes Fach aus dem Stundenplan (oder Standardname)
  for (const [re, name] of ALIASES) {
    if (re.test(text)) {
      const own = subjects.find((s) => norm(s).startsWith(norm(name).slice(0, 4)) || norm(name).startsWith(norm(s).slice(0, 4)));
      return own || name;
    }
  }
  return "";
}

const DAYS = { montag: 1, dienstag: 2, mittwoch: 3, donnerstag: 4, freitag: 5, samstag: 6, sonntag: 7 };
const MONTHS = { januar: 1, februar: 2, märz: 3, maerz: 3, april: 4, mai: 5, juni: 6, juli: 7, august: 8, september: 9, oktober: 10, november: 11, dezember: 12 };

// Alle Datumsangaben im Text in Reihenfolge, als "YYYY-MM-DD"
export function findDates(text, ref = today()) {
  const found = [];
  const refDate = new Date(ref + "T12:00:00");
  const fullDate = (d, m, y) => {
    if (d < 1 || d > 31 || m < 1 || m > 12) return null;
    if (!y) {
      y = refDate.getFullYear();
      // ohne Jahr: liegt das Datum mehr als 2 Monate zurück, ist das nächste Jahr gemeint
      if (new Date(y, m - 1, d) < new Date(refDate.getTime() - 60 * 86400000)) y++;
    } else if (y < 100) y += 2000;
    return dateStr(new Date(y, m - 1, d, 12));
  };
  const push = (index, date) => date && found.push({ index, date });

  for (const m of text.matchAll(/\b(\d{1,2})\.\s?(\d{1,2})\.(\d{2,4})?/g)) push(m.index, fullDate(+m[1], +m[2], m[3] ? +m[3] : 0));
  for (const m of text.matchAll(/\b(\d{1,2})\.\s?(januar|februar|märz|maerz|april|mai|juni|juli|august|september|oktober|november|dezember)(\s\d{4})?/gi))
    push(m.index, fullDate(+m[1], MONTHS[m[2].toLowerCase()], m[3] ? +m[3] : 0));
  for (const m of text.matchAll(/\bübermorgen\b/gi)) push(m.index, addDays(ref, 2));
  for (const m of text.matchAll(/\bmorgen\b/gi)) {
    if (!/über$/i.test(text.slice(Math.max(0, m.index - 4), m.index))) push(m.index, addDays(ref, 1));
  }
  for (const m of text.matchAll(/\b(nächste[nrm]?\s+)?(montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\b/gi)) {
    const target = DAYS[m[2].toLowerCase()];
    let diff = (target - weekday(ref) + 7) % 7 || 7; // immer in der Zukunft
    if (m[1] && diff < 7 && /woche/i.test(text.slice(m.index, m.index + 40))) diff += 7;
    push(m.index, addDays(ref, diff));
  }
  for (const m of text.matchAll(/\bnächste\s+woche\b/gi)) push(m.index, addDays(ref, 7));
  return found.sort((a, b) => a.index - b.index);
}

const EXAM = /\b(klausur|klassenarbeit|test|lernkontrolle|leistungskontrolle|prüfung|vokabeltest|präsentationsprüfung|referat)\w*/i;
const HOMEWORK = /\b(hausaufgabe\w*|\bHA\b|bearbeite[tn]?|erledig\w*|abgabe|abgeben|einreichen|hochladen|lest|lesen sie|bitte .{0,40}bis|aufgabe[n]?\s+\d|nr\.\s?\d|s\.\s?\d+)/i;

// Vorschlag aus einem Text (E-Mail, Messenger-Nachricht …)
export function suggestFromText(text, subjects = [], titleHint = "") {
  const all = `${titleHint}\n${text}`;
  const type = EXAM.test(all) ? "exam" : HOMEWORK.test(all) ? "homework" : "";
  const dates = findDates(all).filter((d) => d.date >= today());
  // Datum möglichst nahe an "bis/am/zum/Klausur"
  let date = "";
  const kw = all.search(/\b(bis|am|zum|abgabe|klausur|test|termin)\b/i);
  if (dates.length) date = (kw >= 0 ? dates.find((d) => d.index >= kw) : null)?.date || dates[0].date;
  // Titel: Betreff oder erster sinnvoller Satz
  const body = text
    .replace(/\s+/g, " ")
    .replace(/^(hallo|hi|liebe[rs]?|guten (morgen|tag|abend)|sehr geehrte[rs]?)[^,!.]{0,40}[,!.]\s*/i, "")
    .replace(/\s*(viele|liebe|beste|herzliche|mit freundlichen)\s+grüße[\s\S]*$/i, "");
  // Satzende nur bei ! ? oder Punkt nach einem normalen Wort (nicht "S." oder "12.1.")
  const sentences = body.split(/(?<=[!?])\s|(?<=[a-zäöüß]{3}\.)\s(?=[A-ZÄÖÜ])/);
  const sentence = sentences.find((s) => HOMEWORK.test(s) || EXAM.test(s)) || "";
  const title = (sentence || titleHint || text.slice(0, 80)).trim().slice(0, 140);
  return { type, subject: findSubject(all, subjects), date, title: title.charAt(0).toUpperCase() + title.slice(1) };
}
