// IServ-Postfach per IMAP lesen – OHNE Mails als gelesen zu markieren.
// Doppelt abgesichert: Postfach wird schreibgeschützt geöffnet (EXAMINE) und ImapFlow lädt mit BODY.PEEK.
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { config } from "./config.js";
import { getDb, id, saveSoon, log } from "./store.js";
import { analyzeEmail } from "./ai.js";
import { addHomework, addExam, addEvent, subjectsList } from "./ingest.js";
import { suggestFromText } from "./heuristics.js";
import { notify } from "./push.js";

export const mailConfigured = () => Boolean(config.imapHost && config.iservUser && config.iservPassword);

let running = false;

export async function checkMail() {
  if (!mailConfigured() || running) return { skipped: true };
  running = true;
  const db = getDb();
  const client = new ImapFlow({
    host: config.imapHost.replace(/^https?:\/\//, ""),
    port: config.imapPort,
    secure: true,
    auth: { user: config.iservUser, pass: config.iservPassword },
    logger: false,
  });
  let processed = 0;
  let found = 0;
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const box = client.mailbox;
      if (db.state.mailUidValidity !== String(box.uidValidity)) {
        // Erster Lauf (oder Postfach neu): nur die letzten 7 Tage ansehen
        db.state.mailUidValidity = String(box.uidValidity);
        db.state.mailLastUid = 0;
      }
      const since = new Date(Date.now() - 7 * 86400000);
      const uids = db.state.mailLastUid
        ? await client.search({ uid: `${db.state.mailLastUid + 1}:*` }, { uid: true })
        : await client.search({ since }, { uid: true });
      const newUids = (uids || []).filter((u) => u > db.state.mailLastUid).slice(-30);

      for (const uid of newUids) {
        const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
        if (!msg?.source) continue;
        const parsed = await simpleParser(msg.source);
        const mail = {
          from: parsed.from?.text || "",
          subject: parsed.subject || "(kein Betreff)",
          date: parsed.date ? parsed.date.toISOString() : "",
          text: parsed.text || (parsed.html ? String(parsed.html).replace(/<[^>]+>/g, " ") : ""),
        };
        db.state.mailLastUid = Math.max(db.state.mailLastUid, uid);
        processed++;
        if (!config.aiEnabled) {
          // Kostenlos ohne KI: Vorschlag per Texterkennung, Übernahme mit einem Tipp in der App
          const sug = suggestFromText(mail.text.slice(0, 5000), subjectsList(), mail.subject);
          db.inbox.unshift({
            id: id(),
            date: mail.date,
            from: mail.from,
            subject: mail.subject,
            summary: mail.text.replace(/\s+/g, " ").trim().slice(0, 600),
            suggestion: sug.type ? sug : null,
            itemCount: 0,
            handled: false,
          });
          db.inbox.length = Math.min(db.inbox.length, 100);
          if (sug.type) {
            found++;
            const what = sug.type === "exam" ? "Klausur/Test" : "Hausaufgabe";
            await notify(`📧 Mögliche ${what}${sug.subject ? " in " + sug.subject : ""}`, `${mail.subject} – zum Eintragen antippen`, "/#aufgaben");
          }
          continue;
        }
        try {
          const r = await analyzeEmail(mail, subjectsList());
          if (!r.relevant) continue;
          const src = `E-Mail: ${mail.subject}`;
          const added = [
            ...r.homework.map((h) => addHomework(h, src)),
            ...r.exams.map((e) => addExam(e, src)),
            ...r.events.map((e) => addEvent(e, src)),
          ].filter(Boolean);
          found += added.length;
          db.inbox.unshift({ id: id(), date: mail.date, from: mail.from, subject: mail.subject, summary: r.summary, itemCount: added.length, handled: true });
          db.inbox.length = Math.min(db.inbox.length, 100);
          if (added.length) {
            await notify(`📧 ${mail.subject}`, `${r.summary} (${added.length} neue Einträge)`, "/#aufgaben");
          }
        } catch (err) {
          log("mail", `KI-Auswertung fehlgeschlagen für "${mail.subject}": ${err.message}`);
        }
      }
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    log("mail", `IMAP-Fehler: ${err.message}`);
    try { client.close(); } catch {}
  } finally {
    running = false;
    saveSoon();
  }
  if (processed) log("mail", `${processed} neue Mail(s) gelesen, ${found} Einträge übernommen`);
  return { processed, found };
}
