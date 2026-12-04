// Goodnotes-Auto-Backup (PDF) auslesen: nur neue Seiten werden an die KI geschickt (spart Kosten).
import fs from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { config } from "./config.js";
import { getDb, id, saveSoon, log } from "./store.js";
import { analyzeNotes } from "./ai.js";
import { subjectsList } from "./ingest.js";
import { findSubject } from "./heuristics.js";
import { today } from "./dates.js";

export const goodnotesConfigured = () => Boolean(config.goodnotesDir && fs.existsSync(config.goodnotesDir));

function listPdfs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listPdfs(p));
    else if (entry.name.toLowerCase().endsWith(".pdf")) out.push(p);
  }
  return out;
}

async function pagesSubset(bytes, from, to) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const doc = await PDFDocument.create();
  const idx = Array.from({ length: to - from }, (_, i) => from + i);
  (await doc.copyPages(src, idx)).forEach((p) => doc.addPage(p));
  return Buffer.from(await doc.save());
}

export function addTopics(subject, topics, source) {
  const db = getDb();
  const norm = (s) => s.toLowerCase().trim();
  let added = 0;
  for (const t of topics) {
    if (!t.topic) continue;
    if (db.topics.some((x) => norm(x.subject) === norm(subject) && norm(x.topic) === norm(t.topic))) continue;
    db.topics.push({ id: id(), subject, topic: t.topic, date: t.date || "", summary: t.summary || "", source, createdAt: new Date().toISOString() });
    added++;
  }
  saveSoon();
  return added;
}

// Eine PDF (Backup oder Upload) auswerten
export async function processNotesPdf(bytes, name, fromPage = 0) {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const total = src.getPageCount();
  const start = Math.max(fromPage, total - config.goodnotesMaxPagesPerRun);
  if (start >= total) return { total, added: 0 };
  const subset = start === 0 && total <= config.goodnotesMaxPagesPerRun ? Buffer.from(bytes) : await pagesSubset(bytes, start, total);
  const r = await analyzeNotes(subset, name, subjectsList());
  const added = addTopics(r.subject, r.topics, `Goodnotes: ${name}`);
  return { total, added, subject: r.subject };
}

let running = false;

export async function checkGoodnotes() {
  if (!goodnotesConfigured() || running) return { skipped: true };
  running = true;
  const db = getDb();
  let changed = 0;
  try {
    for (const file of listPdfs(config.goodnotesDir)) {
      const rel = path.relative(config.goodnotesDir, file);
      const stat = fs.statSync(file);
      const prev = db.state.goodnotes[rel];
      if (prev && prev.mtime === stat.mtimeMs) continue;
      // Datei könnte gerade noch synchronisiert werden
      if (Date.now() - stat.mtimeMs < 60000) continue;
      try {
        const bytes = fs.readFileSync(file);
        const doc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const total = doc.getPageCount();
        const from = prev && prev.pages <= total ? prev.pages : 0;
        const name = rel.replace(/\.pdf$/i, "");
        let r = { added: 0 };
        if (from < total && config.aiEnabled) r = await processNotesPdf(bytes, name, from);
        else if (from < total && prev) {
          // Kostenlos ohne KI: neue Seiten merken, Fach aus dem Namen des Notizbuchs/Ordners
          const subject = findSubject(name.replace(/[\/_-]/g, " "), subjectsList()) || path.basename(name);
          const pages = from + 1 === total ? `S. ${total}` : `S. ${from + 1}–${total}`;
          r = { added: addTopics(subject, [{ topic: `Notizen ${pages}`, date: today(), summary: `Neue Seiten in „${path.basename(name)}“` }], `Goodnotes: ${name}`), subject };
        }
        db.state.goodnotes[rel] = { mtime: stat.mtimeMs, pages: total };
        if (r.added) {
          changed += r.added;
          log("goodnotes", `${rel}: ${r.added} neue Themen (${r.subject})`);
        }
        saveSoon();
      } catch (err) {
        log("goodnotes", `${rel}: ${err.message}`);
      }
    }
  } finally {
    running = false;
  }
  return { added: changed };
}
