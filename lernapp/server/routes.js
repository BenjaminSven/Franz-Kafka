// REST-API für die Web-App (Handy, iPad, PC) und den iPad-Kurzbefehl
import express from "express";
import multer from "multer";
import crypto from "node:crypto";
import { config, iservConfigured } from "./config.js";
import { getDb, id, save, saveSoon, log } from "./store.js";
import { generatePlan } from "./planner.js";
import { scanTimetable, scanWork, generateCards, analyzeEmail } from "./ai.js";
import { addHomework, addExam, addEvent, subjectsList } from "./ingest.js";
import { processNotesPdf, goodnotesConfigured, checkGoodnotes } from "./goodnotes.js";
import { checkMail, mailConfigured } from "./mail.js";
import { checkVertretung, vertretungConfigured } from "./iserv.js";
import { addSubscription, notify, vapidPublicKey } from "./push.js";
import { today, addDays } from "./dates.js";
import { suggestFromText } from "./heuristics.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
export const api = express.Router();

// ---------- Login ----------
const COOKIE = "lernapp_session";
function getCookie(req, name) {
  const m = (req.headers.cookie || "").match(new RegExp(`(?:^|; )${name}=([^;]+)`));
  return m ? decodeURIComponent(m[1]) : "";
}
function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

api.post("/login", async (req, res) => {
  if (!safeEqual(req.body?.password || "", config.appPassword)) {
    await new Promise((r) => setTimeout(r, 1500)); // bremst Rateversuche
    return res.status(401).json({ error: "Falsches Passwort" });
  }
  const token = crypto.randomBytes(32).toString("base64url");
  getDb().sessions[token] = { created: new Date().toISOString(), device: String(req.headers["user-agent"] || "").slice(0, 120) };
  save();
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${365 * 86400}${req.secure ? "; Secure" : ""}`,
  );
  res.json({ ok: true });
});

// Token-geschützte Endpunkte für Kurzbefehl und Kalender-Abo (ohne Login-Cookie)
function tokenOk(req) {
  return safeEqual(req.query.token || "", getDb().shortcutToken);
}

api.get("/shortcut/homework", (req, res) => {
  if (!tokenOk(req)) return res.status(401).json({ error: "Token falsch" });
  const db = getDb();
  const onlyNew = req.query.all !== "1";
  const items = db.homework.filter((h) => !h.done && (!onlyNew || !h.exported));
  if (req.query.mark === "1") {
    items.forEach((h) => (h.exported = true));
    saveSoon();
  }
  res.json({
    count: items.length,
    items: items.map((h) => ({
      title: `${h.subject ? h.subject + ": " : ""}${h.title}`,
      due: h.due,
      notes: `Aus der Lern-App${h.source ? ` (${h.source})` : ""}`,
    })),
  });
});

function icsEscape(s) {
  return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}
api.get("/calendar.ics", (req, res) => {
  if (!tokenOk(req)) return res.status(401).send("Token falsch");
  const db = getDb();
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const d = (s) => s.replace(/-/g, "");
  const t = (s) => s.replace(":", "") + "00";
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Lernapp//DE", "X-WR-CALNAME:Lernplan", "X-WR-TIMEZONE:Europe/Berlin"];
  for (const p of db.plan) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${crypto.createHash("md5").update(p.id).digest("hex")}@lernapp`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Europe/Berlin:${d(p.date)}T${t(p.start)}`,
      `DTEND;TZID=Europe/Berlin:${d(p.date)}T${t(p.end)}`,
      `SUMMARY:${icsEscape((p.kind === "homework" ? "📝 " : "📚 ") + p.title)}`,
      "END:VEVENT",
    );
  }
  for (const e of db.exams.filter((e) => e.date)) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:exam-${e.id}@lernapp`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(e.date)}`,
      `DTEND;VALUE=DATE:${d(addDays(e.date, 1))}`,
      `SUMMARY:${icsEscape("🎯 " + e.title)}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  res.type("text/calendar").send(lines.join("\r\n"));
});

// Ab hier: Login nötig
api.use((req, res, next) => {
  const token = getCookie(req, COOKIE);
  if (token && getDb().sessions[token]) return next();
  res.status(401).json({ error: "Nicht angemeldet" });
});

api.post("/logout", (req, res) => {
  delete getDb().sessions[getCookie(req, COOKIE)];
  saveSoon();
  res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; Max-Age=0`);
  res.json({ ok: true });
});

const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    log("api", `${req.method} ${req.path}: ${err.message}`);
    res.status(500).json({ error: err.message });
  }
};
const replan = () => generatePlan();

// ---------- Gesamter Zustand ----------
api.get("/state", (req, res) => {
  const db = getDb();
  if (!db.plan.length || db.plan[0].date < today()) generatePlan();
  res.json({
    settings: db.settings,
    timetable: db.timetable,
    work: db.work,
    homework: db.homework,
    exams: db.exams,
    events: db.events,
    topics: db.topics,
    cards: db.cards,
    substitutions: db.substitutions,
    inbox: db.inbox,
    plan: db.plan,
    log: db.log.slice(0, 30),
    subjects: subjectsList(),
    shortcutToken: db.shortcutToken,
    vapidPublicKey: vapidPublicKey(),
    pushDevices: db.push.map((p) => p.device),
    status: {
      ai: config.aiEnabled,
      iserv: iservConfigured(),
      mail: mailConfigured(),
      vertretung: vertretungConfigured(),
      goodnotes: goodnotesConfigured(),
      klasse: config.klasse,
    },
  });
});

api.put("/settings", (req, res) => {
  const db = getDb();
  for (const [k, v] of Object.entries(req.body || {})) if (k in db.settings) db.settings[k] = v;
  replan();
  res.json(db.settings);
});

// ---------- Scannen ----------
api.post(
  "/scan",
  upload.single("file"),
  wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Keine Datei" });
    const kind = req.body.kind;
    const result =
      kind === "work"
        ? await scanWork(req.file.buffer, req.file.mimetype, req.body.person || "")
        : await scanTimetable(req.file.buffer, req.file.mimetype);
    res.json(result);
  }),
);

api.put("/timetable", (req, res) => {
  const db = getDb();
  db.timetable = (req.body || []).map((l) => ({ id: l.id || id(), weekday: Number(l.weekday), start: l.start, end: l.end, subject: l.subject, room: l.room || "", teacher: l.teacher || "" }));
  replan();
  res.json(db.timetable);
});

api.put("/work", (req, res) => {
  const db = getDb();
  db.work = (req.body || []).map((w) => ({ id: w.id || id(), date: w.date || "", weekday: w.date ? 0 : Number(w.weekday) || 0, start: w.start, end: w.end, note: w.note || "" }));
  replan();
  res.json(db.work);
});

// ---------- Hausaufgaben / Klausuren / Termine ----------
api.post("/homework", (req, res) => {
  const hw = addHomework(req.body, "manuell");
  replan();
  res.json(hw);
});
api.patch("/homework/:id", (req, res) => {
  const hw = getDb().homework.find((h) => h.id === req.params.id);
  if (!hw) return res.status(404).end();
  for (const k of ["subject", "title", "due", "minutes", "done"]) if (k in req.body) hw[k] = req.body[k];
  replan();
  res.json(hw);
});
api.delete("/homework/:id", (req, res) => {
  const db = getDb();
  db.homework = db.homework.filter((h) => h.id !== req.params.id);
  replan();
  res.json({ ok: true });
});

api.post("/exams", (req, res) => {
  const ex = addExam({ ...req.body, topics: req.body.topics || [] }, "manuell");
  replan();
  res.json(ex);
});
api.patch("/exams/:id", (req, res) => {
  const ex = getDb().exams.find((e) => e.id === req.params.id);
  if (!ex) return res.status(404).end();
  for (const k of ["subject", "title", "date", "topics"]) if (k in req.body) ex[k] = req.body[k];
  replan();
  res.json(ex);
});
api.delete("/exams/:id", (req, res) => {
  const db = getDb();
  db.exams = db.exams.filter((e) => e.id !== req.params.id);
  replan();
  res.json({ ok: true });
});
api.delete("/events/:id", (req, res) => {
  const db = getDb();
  db.events = db.events.filter((e) => e.id !== req.params.id);
  saveSoon();
  res.json({ ok: true });
});

// Text einfügen (z. B. Nachricht vom Lehrer, WhatsApp) → KI trägt ein
api.post(
  "/import-text",
  wrap(async (req, res) => {
    const text = String(req.body?.text || "").trim();
    if (!text) return res.status(400).json({ error: "Kein Text" });
    // Kostenlos ohne KI: Vorschlag zurückgeben, die App füllt damit das Formular aus
    if (!config.aiEnabled) return res.json({ suggestion: suggestFromText(text, subjectsList()) });
    const r = await analyzeEmail({ from: "eingefügt", subject: "Eingefügter Text", date: new Date().toISOString(), text }, subjectsList());
    const added = [
      ...r.homework.map((h) => addHomework(h, "eingefügter Text")),
      ...r.exams.map((e) => addExam(e, "eingefügter Text")),
      ...r.events.map((e) => addEvent(e, "eingefügter Text")),
    ].filter(Boolean);
    replan();
    res.json({ summary: r.summary, added: added.length });
  }),
);

api.patch("/inbox/:id", (req, res) => {
  const m = getDb().inbox.find((x) => x.id === req.params.id);
  if (!m) return res.status(404).end();
  m.handled = Boolean(req.body?.handled);
  saveSoon();
  res.json(m);
});

// ---------- Themen / Notizen ----------
api.post("/topics", (req, res) => {
  const { subject, topic, date, summary } = req.body || {};
  if (!subject || !topic) return res.status(400).json({ error: "Fach und Thema nötig" });
  const t = { id: id(), subject, topic, date: date || today(), summary: summary || "", source: "manuell", createdAt: new Date().toISOString() };
  getDb().topics.push(t);
  replan();
  res.json(t);
});
api.delete("/topics/:id", (req, res) => {
  const db = getDb();
  db.topics = db.topics.filter((t) => t.id !== req.params.id);
  saveSoon();
  res.json({ ok: true });
});
api.post(
  "/notes/upload",
  upload.single("file"),
  wrap(async (req, res) => {
    if (!req.file || req.file.mimetype !== "application/pdf") return res.status(400).json({ error: "Bitte eine PDF hochladen" });
    const r = await processNotesPdf(req.file.buffer, req.file.originalname.replace(/\.pdf$/i, ""));
    replan();
    res.json(r);
  }),
);

// ---------- Karteikarten (Leitner-System) ----------
const BOX_DAYS = [0, 1, 2, 4, 8, 16, 32];
api.post(
  "/cards/generate",
  wrap(async (req, res) => {
    const db = getDb();
    const subject = req.body?.subject;
    const topicIds = req.body?.topicIds;
    let topics = db.topics.filter((t) => t.subject === subject);
    if (topicIds?.length) topics = topics.filter((t) => topicIds.includes(t.id));
    else topics = topics.slice(-8);
    if (!topics.length) return res.status(400).json({ error: "Für dieses Fach gibt es noch keine Themen." });
    const { cards } = await generateCards(subject, topics, Number(req.body?.count) || 10);
    const created = cards.map((c) => ({ id: id(), subject, front: c.front, back: c.back, box: 1, due: today(), createdAt: new Date().toISOString() }));
    db.cards.push(...created);
    replan();
    res.json(created);
  }),
);
api.post("/cards", (req, res) => {
  const { subject, front, back } = req.body || {};
  if (!front || !back) return res.status(400).json({ error: "Vorder- und Rückseite nötig" });
  const card = { id: id(), subject: subject || "", front, back, box: 1, due: today(), createdAt: new Date().toISOString() };
  getDb().cards.push(card);
  replan();
  res.json(card);
});
api.post("/cards/:id/review", (req, res) => {
  const card = getDb().cards.find((c) => c.id === req.params.id);
  if (!card) return res.status(404).end();
  card.box = req.body?.correct ? Math.min(card.box + 1, BOX_DAYS.length - 1) : 1;
  card.due = addDays(today(), BOX_DAYS[card.box]);
  saveSoon();
  res.json(card);
});
api.delete("/cards/:id", (req, res) => {
  const db = getDb();
  db.cards = db.cards.filter((c) => c.id !== req.params.id);
  saveSoon();
  res.json({ ok: true });
});

// ---------- Lernplan ----------
api.post("/replan", (req, res) => res.json(generatePlan()));
api.patch("/plan/:id", (req, res) => {
  const db = getDb();
  const item = db.plan.find((p) => p.id === req.params.id);
  if (!item) return res.status(404).end();
  item.done = Boolean(req.body?.done);
  if (item.kind === "homework") {
    const hw = db.homework.find((h) => h.id === item.refId);
    if (hw) hw.done = item.done;
  } else if (item.done) db.planDone[item.id] = true;
  else delete db.planDone[item.id];
  saveSoon();
  res.json(item);
});

// ---------- Push ----------
api.post("/push/subscribe", (req, res) => {
  if (!req.body?.subscription?.endpoint) return res.status(400).json({ error: "Ungültig" });
  addSubscription(req.body.subscription, req.body.device);
  res.json({ ok: true });
});
api.post(
  "/push/test",
  wrap(async (req, res) => {
    await notify("✅ Benachrichtigungen funktionieren", "So bekommst du Vertretungen und neue Aufgaben.");
    res.json({ ok: true });
  }),
);

// ---------- Jetzt synchronisieren ----------
api.post(
  "/sync",
  wrap(async (req, res) => {
    const [mail, vertretung, goodnotes] = await Promise.all([checkMail(), checkVertretung({ force: true }), checkGoodnotes()]);
    generatePlan();
    res.json({ mail, vertretung, goodnotes });
  }),
);
