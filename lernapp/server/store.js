// Einfache JSON-Datenbank: eine Datei, atomar geschrieben. Für eine Person völlig ausreichend.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config.js";

const file = path.join(config.dataDir, "db.json");

const defaults = () => ({
  settings: {
    dailyMinMinutes: 30,
    dailyMaxMinutes: 60,
    examMaxMinutes: 90, // an Tagen kurz vor einer Klausur
    examPrepDays: 7,
    sessionMinutes: 25,
    bufferMinutes: 30, // Pause nach Schule/Arbeit
    earliestStart: "14:00",
    latestEnd: "21:00",
    weekendStart: "10:00",
    planDays: 14,
    homeworkInLimit: false, // Hausaufgaben zählen nicht zur Lernzeit
    // Zeitraster der Schule (zum Eintippen des Stundenplans)
    periods: [
      ["08:00", "08:45"], ["08:45", "09:30"], ["09:50", "10:35"], ["10:35", "11:20"], ["11:40", "12:25"],
      ["12:25", "13:10"], ["13:40", "14:25"], ["14:25", "15:10"], ["15:20", "16:05"], ["16:05", "16:50"],
    ].map(([start, end]) => ({ start, end })),
  },
  timetable: [], // {id, weekday 1-7, start, end, subject, room, teacher}
  work: [], // {id, date?, weekday?, start, end, note}
  homework: [], // {id, subject, title, due, minutes, done, source, exported, createdAt}
  exams: [], // {id, subject, title, date, topics[], source}
  events: [], // {id, date, title, details, source}
  topics: [], // {id, subject, topic, date, summary, source}
  cards: [], // {id, subject, front, back, box, due, topicId}
  substitutions: [], // {id, date, period, subject, kind, details, seen}
  inbox: [], // {id, date, from, subject, summary, itemCount}
  plan: [], // {id, date, start, end, kind, subject, title, refId, done}
  planDone: {}, // key -> true (übersteht Neuplanung)
  push: [], // Web-Push-Abos
  sessions: {}, // token -> {created}
  shortcutToken: crypto.randomBytes(18).toString("base64url"),
  state: { mailLastUid: 0, mailUidValidity: null, vertretungHash: {}, goodnotes: {} },
  log: [],
});

let db;

export function load() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (fs.existsSync(file)) {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    const d = defaults();
    db = { ...d, ...raw, settings: { ...d.settings, ...raw.settings }, state: { ...d.state, ...raw.state } };
  } else {
    db = defaults();
    save();
  }
  return db;
}

let saveTimer = null;
export function save() {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
  fs.renameSync(tmp, file);
}
export function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 200);
}

export function getDb() {
  return db;
}

export const id = () => crypto.randomBytes(8).toString("hex");

export function log(kind, message) {
  db.log.unshift({ at: new Date().toISOString(), kind, message });
  db.log.length = Math.min(db.log.length, 200);
  saveSoon();
  console.log(`[${kind}] ${message}`);
}
