// Von der KI erkannte Hausaufgaben/Klausuren/Termine in die Datenbank übernehmen (ohne Doppelte).
import { getDb, id, saveSoon } from "./store.js";

const norm = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();

export function subjectsList() {
  const db = getDb();
  return [...new Set(db.timetable.map((l) => l.subject).filter(Boolean))];
}

export function addHomework({ subject, title, due, minutes }, source) {
  const db = getDb();
  if (!title) return null;
  const dup = db.homework.find((h) => norm(h.subject) === norm(subject) && norm(h.title) === norm(title) && h.due === due);
  if (dup) return null;
  const hw = {
    id: id(),
    subject: subject || "",
    title,
    due: due || "",
    minutes: minutes > 0 ? minutes : 30,
    done: false,
    exported: false,
    source: source || "manuell",
    createdAt: new Date().toISOString(),
  };
  db.homework.push(hw);
  saveSoon();
  return hw;
}

export function addExam({ subject, title, date, topics }, source) {
  const db = getDb();
  if (!date) return null;
  const dup = db.exams.find((e) => norm(e.subject) === norm(subject) && e.date === date);
  if (dup) {
    // Themen ergänzen
    const set = new Set([...(dup.topics || []), ...(topics || [])]);
    dup.topics = [...set];
    saveSoon();
    return null;
  }
  const ex = { id: id(), subject: subject || "", title: title || `Klausur ${subject}`, date, topics: topics || [], source: source || "manuell" };
  db.exams.push(ex);
  saveSoon();
  return ex;
}

export function addEvent({ date, title, details }, source) {
  const db = getDb();
  if (!title) return null;
  if (db.events.find((e) => e.date === date && norm(e.title) === norm(title))) return null;
  const ev = { id: id(), date: date || "", title, details: details || "", source: source || "manuell" };
  db.events.push(ev);
  saveSoon();
  return ev;
}
