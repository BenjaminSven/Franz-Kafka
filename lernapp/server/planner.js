// Erstellt den Lernplan: freie Zeiten aus Stundenplan + Arbeitsplan, darin Hausaufgaben,
// Klausurvorbereitung, Wiederholung und Karteikarten.
import { getDb, saveSoon } from "./store.js";
import { today, addDays, weekday, toMin, fromMin, nowMin, daysBetween } from "./dates.js";

const BREAK = 5; // Minuten Pause zwischen zwei Einheiten

// Belegte Zeiten an einem Tag
function busyFor(db, date) {
  const wd = weekday(date);
  const lessons = db.timetable.filter((l) => l.weekday === wd && l.start && l.end);
  const shifts = db.work.filter((w) => (w.date ? w.date === date : w.weekday === wd) && w.start && w.end);
  return { lessons, shifts };
}

// Freie Zeitfenster [start, end] in Minuten
export function freeWindows(db, date) {
  const s = db.settings;
  const { lessons, shifts } = busyFor(db, date);
  const wd = weekday(date);
  let start = wd >= 6 && lessons.length === 0 ? toMin(s.weekendStart) : toMin(s.earliestStart);
  if (lessons.length) start = Math.max(start, Math.max(...lessons.map((l) => toMin(l.end))) + s.bufferMinutes);
  const end = toMin(s.latestEnd);
  if (date === today()) start = Math.max(start, Math.ceil((nowMin() + 10) / 5) * 5);

  let windows = start < end ? [[start, end]] : [];
  for (const sh of shifts) {
    const a = toMin(sh.start) - 15;
    let b = toMin(sh.end) + s.bufferMinutes;
    if (b < a) b = 24 * 60; // Schicht bis nach Mitternacht
    windows = windows.flatMap(([x, y]) => {
      if (b <= x || a >= y) return [[x, y]];
      const out = [];
      if (a > x) out.push([x, a]);
      if (b < y) out.push([b, y]);
      return out;
    });
  }
  return windows.filter(([x, y]) => y - x >= 15);
}

const capacity = (wins) => wins.reduce((sum, [a, b]) => sum + (b - a), 0);

function latestTopic(db, subject) {
  return db.topics
    .filter((t) => t.subject.toLowerCase() === subject.toLowerCase())
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || "").localeCompare(a.createdAt || ""))[0];
}

export function generatePlan() {
  const db = getDb();
  const s = db.settings;
  const start = today();
  const days = Array.from({ length: s.planDays }, (_, i) => addDays(start, i));
  const dayInfo = Object.fromEntries(
    days.map((d) => [d, { wins: freeWindows(db, d), items: [], studyMin: 0, hwMin: 0 }]),
  );

  // 1) Hausaufgaben: auf einen Tag vor der Abgabe legen (möglichst 1–3 Tage vorher, Tag mit viel Platz)
  const openHw = db.homework.filter((h) => !h.done && h.due && h.due > start).sort((a, b) => a.due.localeCompare(b.due));
  for (const hw of openHw) {
    const minutes = hw.minutes || 30;
    const candidates = days.filter((d) => d < hw.due && daysBetween(d, hw.due) <= 3);
    const pool = candidates.length ? candidates : days.filter((d) => d < hw.due);
    if (!pool.length) continue;
    const best = pool
      .map((d) => ({ d, free: capacity(dayInfo[d].wins) - dayInfo[d].hwMin }))
      .sort((a, b) => b.free - a.free || a.d.localeCompare(b.d))[0];
    dayInfo[best.d].items.push({ kind: "homework", subject: hw.subject, title: hw.title, minutes, refId: hw.id });
    dayInfo[best.d].hwMin += minutes;
  }

  // 2) Klausuren: Vorbereitung in den Tagen davor, steigend
  const exams = db.exams.filter((e) => e.date && e.date > start);
  for (const ex of exams) {
    for (const d of days) {
      const left = daysBetween(d, ex.date);
      if (left < 1 || left > s.examPrepDays) continue;
      const sessions = left <= 2 ? 3 : left <= 4 ? 2 : 1;
      const topics = ex.topics?.length ? ex.topics : [];
      for (let i = 0; i < sessions; i++) {
        const topic = topics.length ? topics[(s.examPrepDays - left + i) % topics.length] : "";
        dayInfo[d].items.push({
          kind: "exam",
          subject: ex.subject,
          title: `Klausur ${ex.subject} in ${left} ${left === 1 ? "Tag" : "Tagen"}${topic ? `: ${topic}` : ""}`,
          minutes: s.sessionMinutes,
          refId: ex.id,
          study: true,
        });
      }
    }
  }

  // 3) Karteikarten + Wiederholung bis zur Mindestlernzeit
  const hasCards = db.cards.length > 0;
  for (const d of days) {
    const info = dayInfo[d];
    const examSoon = exams.some((e) => {
      const left = daysBetween(d, e.date);
      return left >= 1 && left <= s.examPrepDays;
    });
    info.cap = examSoon ? s.examMaxMinutes : s.dailyMaxMinutes;
    if (hasCards) info.items.push({ kind: "cards", subject: "", title: "Karteikarten wiederholen", minutes: 10, study: true });

    const wd = weekday(d);
    const todaySubjects = [...new Set(db.timetable.filter((l) => l.weekday === wd).map((l) => l.subject))];
    const nextWd = wd >= 5 ? 1 : wd + 1;
    const tomorrowSubjects = [...new Set(db.timetable.filter((l) => l.weekday === nextWd).map((l) => l.subject))];
    const reviewSubjects = [...new Set([...todaySubjects, ...tomorrowSubjects])];
    // Am Wochenende: Fächer mit den meisten Stunden/Woche
    if (!reviewSubjects.length) {
      const count = {};
      db.timetable.forEach((l) => (count[l.subject] = (count[l.subject] || 0) + 1));
      reviewSubjects.push(...Object.keys(count).sort((a, b) => count[b] - count[a]));
    }
    let planned = info.items.filter((i) => i.study).reduce((sum, i) => sum + i.minutes, 0);
    for (const subject of reviewSubjects) {
      if (planned >= s.dailyMinMinutes) break;
      const t = latestTopic(db, subject);
      const isToday = todaySubjects.includes(subject);
      info.items.push({
        kind: "review",
        subject,
        title: `${subject}: ${isToday ? "heutigen Unterricht wiederholen" : "für morgen vorbereiten"}${t ? ` – ${t.topic}` : ""}`,
        minutes: s.sessionMinutes,
        refId: t?.id || "",
        study: true,
      });
      planned += s.sessionMinutes;
    }
  }

  // 4) Einheiten in die freien Fenster legen
  const plan = [];
  for (const d of days) {
    const info = dayInfo[d];
    const order = { homework: 0, exam: 1, cards: 2, review: 3 };
    info.items.sort((a, b) => order[a.kind] - order[b.kind]);
    const wins = info.wins.map((w) => [...w]);
    let study = 0;
    const counter = {};
    for (const item of info.items) {
      const counts = item.study || s.homeworkInLimit;
      if (counts && study + item.minutes > info.cap) continue;
      const w = wins.find(([a, b]) => b - a >= item.minutes);
      if (!w) continue;
      const begin = w[0];
      w[0] = begin + item.minutes + BREAK;
      if (counts) study += item.minutes;
      const base = `${d}|${item.kind}|${item.refId || item.subject}`;
      counter[base] = (counter[base] || 0) + 1;
      const key = `${base}|${counter[base]}`;
      plan.push({
        id: key,
        date: d,
        start: fromMin(begin),
        end: fromMin(begin + item.minutes),
        kind: item.kind,
        subject: item.subject,
        title: item.title,
        refId: item.refId || "",
        done: item.kind === "homework" ? false : Boolean(db.planDone[key]),
      });
    }
  }

  // Vergangene, erledigte Einträge behalten wir nicht; planDone aufräumen
  for (const k of Object.keys(db.planDone)) if (k.slice(0, 10) < addDays(start, -7)) delete db.planDone[k];
  db.plan = plan;
  saveSoon();
  return plan;
}
