// Lern-App-Server: liefert die Web-App aus und prüft im Hintergrund IServ, E-Mails und Goodnotes.
import express from "express";
import path from "node:path";
import { config, ROOT } from "./config.js";
import { load, getDb, save, saveSoon, log } from "./store.js";
import { api } from "./routes.js";
import { initPush, notify } from "./push.js";
import { generatePlan } from "./planner.js";
import { checkMail } from "./mail.js";
import { checkVertretung } from "./iserv.js";
import { checkGoodnotes } from "./goodnotes.js";
import { today, addDays, nowMin, toMin } from "./dates.js";

if (!config.appPassword || config.appPassword.length < 8) {
  console.error("Bitte in der .env ein APP_PASSWORD mit mindestens 8 Zeichen setzen (siehe .env.example).");
  process.exit(1);
}

load();
initPush();
generatePlan();

const app = express();
app.set("trust proxy", "loopback"); // hinter Tailscale/Caddy
app.use(express.json({ limit: "2mb" }));
app.use("/api", api);
app.use(express.static(path.join(ROOT, "public"), { index: "index.html" }));

app.listen(config.port, () => {
  console.log(`Lern-App läuft auf http://localhost:${config.port}`);
});

// ---------- Hintergrund-Aufgaben ----------
const every = (minutes, fn, delaySec = 5) => {
  setTimeout(fn, delaySec * 1000);
  setInterval(fn, minutes * 60 * 1000);
};
const quiet = () => {
  const m = nowMin();
  return m < 5 * 60 + 30 || m > 23 * 60; // nachts nichts abfragen
};

every(config.mailCheckMinutes, async () => {
  if (quiet()) return;
  const r = await checkMail();
  if (r.found) generatePlan();
});
every(config.vertretungCheckMinutes, async () => {
  if (!quiet()) await checkVertretung();
}, 20);
every(config.goodnotesCheckMinutes, async () => {
  const r = await checkGoodnotes();
  if (r.added) generatePlan();
}, 60);

// Erinnerungen: Plan für heute (15:00) und offene Hausaufgaben für morgen (19:00)
setInterval(async () => {
  const db = getDb();
  const d = today();
  db.state.sent ??= {};
  const sent = {
    has: (k) => db.state.sent[k] === d,
    add: (k) => { db.state.sent[k] = d; saveSoon(); },
  };
  const m = nowMin();
  if (m === 0) generatePlan(); // jeden Tag neu planen
  if (m >= toMin("15:00") && !sent.has("plan")) {
    sent.add("plan");
    const items = db.plan.filter((p) => p.date === d && !p.done);
    if (items.length) {
      const first = items[0];
      const minutes = items.reduce((s, p) => s + (Number(p.end.slice(0, 2)) * 60 + Number(p.end.slice(3)) - (Number(p.start.slice(0, 2)) * 60 + Number(p.start.slice(3)))), 0);
      await notify("📚 Dein Plan für heute", `${items.length} Einheiten (${minutes} Min.), los geht's um ${first.start}: ${first.title}`, "/#heute");
    }
  }
  if (m >= toMin("19:00") && !sent.has("hw")) {
    sent.add("hw");
    const tomorrow = addDays(d, 1);
    const open = db.homework.filter((h) => !h.done && h.due === tomorrow);
    if (open.length) {
      await notify("📝 Hausaufgaben für morgen", open.map((h) => `${h.subject}: ${h.title}`).join("\n"), "/#aufgaben");
    }
  }
}, 60 * 1000);

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    save();
    log("server", "beendet");
    process.exit(0);
  });
}
