// Lern-App – Oberfläche (Handy, iPad, PC). Alle Daten liegen auf dem Server und werden synchronisiert.
const $ = (sel, root = document) => root.querySelector(sel);
const main = $("#main");
let S = null; // aktueller Zustand vom Server
let draft = null; // Scan-Entwurf zum Prüfen
let quiz = null; // laufende Karteikarten-Runde
let grid = null; // Stundenplan-Raster beim Eintippen

const WD = ["", "Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WD_LONG = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const KIND = { homework: "📝 Hausaufgabe", exam: "🎯 Klausur", review: "🔁 Wiederholen", cards: "🧠 Karteikarten" };

// ---------- Hilfen ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const dstr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr(new Date());
const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return dstr(d); };
const daysUntil = (s) => Math.round((parse(s) - parse(today())) / 86400000);
const wday = (s) => { const w = parse(s).getDay(); return w === 0 ? 7 : w; };
function niceDate(s) {
  if (!s) return "ohne Datum";
  const n = daysUntil(s);
  if (n === 0) return "Heute";
  if (n === 1) return "Morgen";
  if (n === -1) return "Gestern";
  const d = parse(s);
  return `${WD[wday(s)]}, ${d.getDate()}.${d.getMonth() + 1}.`;
}
function dueChip(s) {
  if (!s) return "";
  const n = daysUntil(s);
  const cls = n < 0 ? "bad" : n <= 1 ? "warn" : "";
  return `<span class="chip ${cls}">${n < 0 ? "überfällig" : niceDate(s)}</span>`;
}
function toast(msg, ms = 3000) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), ms);
}
function subjectOptions(selected = "") {
  const subs = [...new Set([...(S?.subjects || []), selected].filter(Boolean))];
  return `<option value="">– Fach –</option>` + subs.map((s) => `<option ${s === selected ? "selected" : ""}>${esc(s)}</option>`).join("");
}

async function api(path, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const res = await fetch("/api" + path, {
    method: opts.method || (opts.body ? "POST" : "GET"),
    headers: isForm || !opts.body ? {} : { "Content-Type": "application/json" },
    body: isForm ? opts.body : opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: "same-origin",
  });
  if (res.status === 401 && path !== "/login") {
    S = null;
    renderLogin();
    throw new Error("Bitte anmelden");
  }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null;
  if (!res.ok) throw new Error(data?.error || `Fehler ${res.status}`);
  return data;
}

async function refresh() {
  S = await api("/state");
  render();
}

// Button mit Lade-Anzeige
async function busy(btn, fn) {
  const old = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> ${old}`; }
  try { return await fn(); }
  catch (e) { toast("⚠️ " + e.message, 5000); }
  finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}

// ---------- Login ----------
function renderLogin() {
  $("#nav").hidden = true;
  $("#app").classList.add("no-nav");
  main.innerHTML = `
    <div class="login card">
      <h1>📚 Lernplan</h1>
      <p class="muted">Bitte mit deinem App-Passwort anmelden. Danach bleibst du auf diesem Gerät angemeldet.</p>
      <form id="loginForm" class="form">
        <div class="full"><label>Passwort</label><input type="password" name="password" autocomplete="current-password" required></div>
        <button class="full">Anmelden</button>
      </form>
    </div>`;
  $("#loginForm").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    await busy(btn, async () => {
      await api("/login", { body: { password: e.target.password.value } });
      await refresh();
    });
  };
}

// ---------- Router ----------
const views = { heute: viewToday, plan: viewPlan, aufgaben: viewTasks, karten: viewLearn, einrichten: viewSetup };
function render() {
  if (!S) return renderLogin();
  $("#nav").hidden = false;
  $("#app").classList.remove("no-nav");
  const name = location.hash.slice(1) || "heute";
  const view = views[name] || viewToday;
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === name));
  main.innerHTML = view();
  after[name]?.();
}
window.addEventListener("hashchange", () => { window.scrollTo(0, 0); render(); });
const after = {};

// ---------- Planeinträge ----------
function planItem(p, showDate = false) {
  return `
    <div class="item kind-${p.kind} ${p.done ? "done" : ""}">
      <input type="checkbox" data-action="plan-done" data-id="${esc(p.id)}" ${p.done ? "checked" : ""} aria-label="erledigt">
      <div class="time">${showDate ? esc(niceDate(p.date)) + "<br>" : ""}${p.start}–${p.end}</div>
      <div class="grow">
        <div class="title">${esc(p.title)}</div>
        <div class="muted small">${KIND[p.kind] || ""}${p.subject && p.kind !== "review" ? " · " + esc(p.subject) : ""}</div>
      </div>
      ${p.kind === "cards" ? `<a class="btn secondary" href="#karten">Start</a>` : ""}
    </div>`;
}

function examCountdowns() {
  const ex = S.exams.filter((e) => e.date && daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date));
  if (!ex.length) return "";
  return `<div class="countdowns">${ex
    .map((e) => {
      const n = daysUntil(e.date);
      return `<div class="countdown ${n <= 3 ? "soon" : ""}">
        <div class="num">${n === 0 ? "Heute" : n}</div>
        <div class="small muted">${n === 0 ? "" : n === 1 ? "Tag bis" : "Tage bis"}</div>
        <div class="title">${esc(e.subject || e.title)}</div>
        <div class="small muted">${esc(niceDate(e.date))}</div>
      </div>`;
    })
    .join("")}</div>`;
}

function substitutionsFor(dates) {
  const subs = S.substitutions.filter((s) => !s.date || dates.includes(s.date));
  if (!subs.length) return "";
  return subs
    .map(
      (s) => `<div class="alert ${/entfall|ausfall/i.test(s.kind) ? "" : "bad"}">
        <b>🔄 ${esc(s.kind)}${s.subject ? ": " + esc(s.subject) : ""}</b>
        <span class="muted small"> · ${esc(niceDate(s.date))}${s.period ? `, ${esc(s.period)}. Std.` : ""}</span>
        <div class="small">${esc(s.details)}</div>
      </div>`,
    )
    .join("");
}

// ---------- Heute ----------
function viewToday() {
  const t = today();
  const d = new Date();
  const items = S.plan.filter((p) => p.date === t);
  const doneMin = items.filter((p) => p.done).length;
  const hwSoon = S.homework.filter((h) => !h.done && h.due && daysUntil(h.due) <= 2).sort((a, b) => a.due.localeCompare(b.due));
  const events = S.events.filter((e) => e.date && daysUntil(e.date) >= 0 && daysUntil(e.date) <= 7).sort((a, b) => a.date.localeCompare(b.date));
  const dueCards = S.cards.filter((c) => c.due <= t).length;
  const setupNeeded = !S.timetable.length;
  const lessons = S.timetable.filter((l) => l.weekday === wday(t)).sort((a, b) => a.start.localeCompare(b.start));
  return `
    <div class="row spread">
      <div><h1>${d.getHours() < 11 ? "Guten Morgen" : d.getHours() < 18 ? "Hallo" : "Guten Abend"} 👋</h1>
      <div class="muted">${WD_LONG[wday(t)]}, ${d.toLocaleDateString("de-DE", { day: "numeric", month: "long" })}</div></div>
      <button class="secondary" data-action="sync">🔄 Aktualisieren</button>
    </div>
    ${setupNeeded ? `<div class="card" style="margin-top:16px"><b>Los geht's!</b><p class="muted">Trag zuerst deinen Stundenplan und deine Arbeitszeiten ein (dauert ca. 10 Minuten) – daraus wird dein Lernplan erstellt.</p><a class="btn" href="#einrichten" data-action="setup-start">Jetzt einrichten</a></div>` : ""}
    <h2>Vertretungsplan</h2>
    ${substitutionsFor([t, addDays(t, 1)]) || `<div class="card muted small">${S.status.vertretung ? "Keine Änderungen für heute und morgen. ✅" : "Vertretungsplan noch nicht verbunden (siehe Mehr → Verbindungen)."}</div>`}
    ${S.exams.some((e) => e.date && daysUntil(e.date) >= 0) ? `<h2>Klausuren</h2>${examCountdowns()}` : ""}
    <div class="grid2">
      <div>
        <h2>Lernplan heute <span class="muted small">${doneMin}/${items.length} erledigt</span></h2>
        <div class="list">${items.map((p) => planItem(p)).join("") || `<div class="empty">Heute nichts geplant – genieß die freie Zeit! 🎉</div>`}</div>
        ${dueCards ? `<p><a class="btn secondary" href="#karten">🧠 ${dueCards} Karteikarten fällig</a></p>` : ""}
      </div>
      <div>
        <h2>Hausaufgaben bald fällig</h2>
        <div class="list">${hwSoon.map(hwItem).join("") || `<div class="empty">Nichts dringend. 👍</div>`}</div>
        ${lessons.length ? `<h2>Unterricht heute</h2><div class="list">${lessons.map((l) => `<div class="item kind-lesson"><div class="time">${l.start}–${l.end}</div><div class="grow">${esc(l.subject)} <span class="muted small">${esc(l.room)}</span></div></div>`).join("")}</div>` : ""}
        ${events.length ? `<h2>Termine</h2><div class="list">${events.map((e) => `<div class="item"><div class="time">${esc(niceDate(e.date))}</div><div class="grow"><div class="title">${esc(e.title)}</div><div class="muted small">${esc(e.details)}</div></div></div>`).join("")}</div>` : ""}
      </div>
    </div>`;
}

// ---------- Plan (14 Tage) ----------
function viewPlan() {
  const days = [...new Set(S.plan.map((p) => p.date))];
  const all = Array.from({ length: S.settings.planDays }, (_, i) => addDays(today(), i));
  return `
    <div class="row spread"><h1>Lernplan</h1><button class="secondary" data-action="replan">↻ Neu planen</button></div>
    <p class="muted small">Automatisch aus Stundenplan, Arbeitsplan, Hausaufgaben und Klausuren erstellt.
      Normal ${S.settings.dailyMinMinutes}–${S.settings.dailyMaxMinutes} Min. Lernen pro Tag, vor Klausuren bis ${S.settings.examMaxMinutes} Min.</p>
    ${all
      .map((d) => {
        const items = S.plan.filter((p) => p.date === d);
        const wd = wday(d);
        const shifts = S.work.filter((w) => (w.date ? w.date === d : w.weekday === wd));
        const exams = S.exams.filter((e) => e.date === d);
        const minutes = items.filter((p) => p.kind !== "homework").reduce((s, p) => s + mins(p.end) - mins(p.start), 0);
        if (!items.length && !shifts.length && !exams.length && !days.includes(d)) {
          return `<div class="day"><div class="day-head"><b>${esc(niceDate(d))}</b><span class="muted small">frei</span></div></div>`;
        }
        return `<div class="day">
          <div class="day-head"><b>${esc(niceDate(d))}${Math.abs(daysUntil(d)) <= 1 ? ` <span class="muted small">${parse(d).getDate()}.${parse(d).getMonth() + 1}.</span>` : ""}</b><span class="muted small">${minutes} Min. lernen</span></div>
          <div class="list">
            ${exams.map((e) => `<div class="item kind-exam"><div class="time">ganztags</div><div class="grow title">🎯 ${esc(e.title)}</div></div>`).join("")}
            ${shifts.map((w) => `<div class="item kind-work"><div class="time">${w.start}–${w.end}</div><div class="grow muted">💼 Arbeit ${esc(w.note)}</div></div>`).join("")}
            ${items.map((p) => planItem(p)).join("")}
          </div>
        </div>`;
      })
      .join("")}`;
}
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// ---------- Aufgaben ----------
function hwItem(h) {
  return `<div class="item ${h.done ? "done" : ""}">
    <input type="checkbox" data-action="hw-done" data-id="${h.id}" ${h.done ? "checked" : ""} aria-label="erledigt">
    <div class="grow">
      <div class="title">${esc(h.title)}</div>
      <div class="muted small">${esc(h.subject)}${h.minutes ? ` · ~${h.minutes} Min.` : ""}${h.source && h.source !== "manuell" ? ` · ${esc(h.source)}` : ""}</div>
    </div>
    ${dueChip(h.due)}
    <button class="ghost" data-action="hw-del" data-id="${h.id}" aria-label="löschen">✕</button>
  </div>`;
}

// Neue IServ-Mails. Ohne KI mit Vorschlag zum Übernehmen per Tipp.
function inboxHtml() {
  const mails = S.inbox.filter((m) => !m.handled || m.itemCount).slice(0, 10);
  if (!mails.length) return "";
  return `<h2>📧 Neue E-Mails</h2><div class="list">${mails
    .map((m) => {
      const sg = m.suggestion;
      const what = sg?.type === "exam" ? "Klausur" : "Hausaufgabe";
      return `<div class="item"><div class="grow">
        <div class="title">${esc(m.subject)}</div>
        <div class="muted small">${esc(m.from.replace(/<.*>/, ""))}${m.date ? " · " + esc(new Date(m.date).toLocaleDateString("de-DE")) : ""}</div>
        <details class="small"><summary class="muted">Text</summary>${esc(m.summary)}</details>
        ${sg ? `<div class="small" style="margin-top:4px">💡 Vorschlag: ${what}${sg.subject ? " in " + esc(sg.subject) : ""}${sg.date ? ", " + esc(niceDate(sg.date)) : ""}</div>` : ""}
        ${!m.handled ? `<div class="row" style="margin-top:6px">
          <button class="secondary" data-action="mail-take" data-id="${m.id}" data-type="homework">+ Hausaufgabe</button>
          <button class="secondary" data-action="mail-take" data-id="${m.id}" data-type="exam">+ Klausur</button>
          <button class="ghost" data-action="mail-done" data-id="${m.id}">Nichts zu tun</button></div>` : ""}
      </div>${m.itemCount ? `<span class="chip ok">+${m.itemCount}</span>` : ""}</div>`;
    })
    .join("")}</div>`;
}

// Formular mit Vorschlag ausfüllen und hinscrollen
function prefill(sg, type) {
  const f = type === "exam" ? $("#examForm") : $("#hwForm");
  if (!f) return;
  if (sg.subject) {
    if (![...f.subject.options].some((o) => o.value === sg.subject)) f.subject.add(new Option(sg.subject, sg.subject));
    f.subject.value = sg.subject;
  }
  if (type === "exam") {
    if (sg.date) f.date.value = sg.date;
  } else {
    if (sg.date) f.due.value = sg.date;
    f.title.value = sg.title || "";
  }
  f.scrollIntoView({ behavior: "smooth", block: "center" });
  f.closest(".card").style.outline = "2px solid var(--accent)";
  setTimeout(() => (f.closest(".card").style.outline = ""), 2500);
  toast("Bitte kurz prüfen und speichern");
}

function viewTasks() {
  const open = S.homework.filter((h) => !h.done).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
  const done = S.homework.filter((h) => h.done).slice(-10).reverse();
  const exams = [...S.exams].sort((a, b) => a.date.localeCompare(b.date));
  return `
    <h1>Aufgaben & Klausuren</h1>
    ${inboxHtml()}
    <div class="grid2">
    <div>
      <h2>Hausaufgaben</h2>
      <div class="list">${open.map(hwItem).join("") || `<div class="empty">Keine offenen Hausaufgaben 🎉</div>`}</div>
      <div class="card" style="margin-top:10px">
        <form id="hwForm" class="form">
          <div><label>Fach</label><select name="subject">${subjectOptions()}</select></div>
          <div><label>Abgabe</label><input type="date" name="due" value="${addDays(today(), 1)}" required></div>
          <div class="full"><label>Aufgabe</label><input name="title" placeholder="z. B. S. 112 Nr. 3–5" required></div>
          <div><label>Dauer (Min.)</label><input type="number" name="minutes" value="30" min="5" step="5"></div>
          <button>+ Hinzufügen</button>
        </form>
      </div>
      ${done.length ? `<details><summary class="muted">Erledigt (${done.length})</summary><div class="list">${done.map(hwItem).join("")}</div></details>` : ""}
    </div>
    <div>
      <h2>Klausuren</h2>
      ${examCountdowns()}
      <div class="list" style="margin-top:10px">${exams
        .map(
          (e) => `<div class="item kind-exam">
            <div class="grow"><div class="title">${esc(e.title)}</div>
            <div class="muted small">${esc(e.subject)}${e.topics?.length ? " · Themen: " + esc(e.topics.join(", ")) : ""}</div></div>
            ${dueChip(e.date)}
            <button class="ghost" data-action="exam-del" data-id="${e.id}" aria-label="löschen">✕</button>
          </div>`,
        )
        .join("") || `<div class="empty">Keine Klausuren eingetragen</div>`}</div>
      <div class="card" style="margin-top:10px">
        <form id="examForm" class="form">
          <div><label>Fach</label><select name="subject" required>${subjectOptions()}</select></div>
          <div><label>Datum</label><input type="date" name="date" required></div>
          <div class="full"><label>Themen (mit Komma getrennt)</label><input name="topics" placeholder="z. B. Ableitungen, Kurvendiskussion"></div>
          <button>+ Klausur eintragen</button>
        </form>
      </div>
      <h2>Nachricht einfügen</h2>
      <div class="card">
        <p class="muted small" style="margin-top:0">Text von Lehrer oder Messenger einfügen – ${S.status.ai ? "die KI trägt Hausaufgaben, Klausuren und Termine automatisch ein." : "die App erkennt Fach, Datum und ob es eine Hausaufgabe oder Klausur ist, und füllt das Formular aus."}</p>
        <textarea id="importText" placeholder="z. B. „Bis Donnerstag bitte Aufgabe 4 bearbeiten. Die Klausur schreiben wir am 12.1. über Kapitel 3.“"></textarea>
        <p><button data-action="import-text">${S.status.ai ? "✨ " : ""}Auswerten</button></p>
      </div>
    </div>
    </div>`;
}
after.aufgaben = () => {
  $("#hwForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    busy(f.querySelector("button"), async () => {
      await api("/homework", { body: { subject: f.subject.value, title: f.title.value, due: f.due.value, minutes: Number(f.minutes.value) } });
      await markMailHandled();
      toast("Hausaufgabe eingetragen und eingeplant");
      await refresh();
    });
  };
  $("#examForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    busy(f.querySelector("button"), async () => {
      const topics = f.topics.value.split(",").map((s) => s.trim()).filter(Boolean);
      await api("/exams", { body: { subject: f.subject.value, title: `Klausur ${f.subject.value}`, date: f.date.value, topics } });
      await markMailHandled();
      toast("Klausur eingetragen – Lernplan angepasst");
      await refresh();
    });
  };
};

let pendingMail = null;
async function markMailHandled() {
  if (pendingMail) await api(`/inbox/${pendingMail}`, { method: "PATCH", body: { handled: true } });
  pendingMail = null;
}

// ---------- Lernen: Karteikarten + Themen ----------
function viewLearn() {
  const t = today();
  const due = S.cards.filter((c) => c.due <= t);
  const subjects = [...new Set([...S.subjects, ...S.topics.map((x) => x.subject)])];
  let quizHtml;
  if (quiz && quiz.index < quiz.cards.length) {
    const c = quiz.cards[quiz.index];
    quizHtml = `
      <div class="card flash" data-action="flip">
        <div class="muted small">${esc(c.subject)} · Karte ${quiz.index + 1} von ${quiz.cards.length}</div>
        <div style="margin-top:10px">${esc(c.front)}</div>
        ${quiz.flipped ? `<div class="back">${esc(c.back)}</div>` : `<div class="muted small" style="margin-top:18px">Tippen zum Umdrehen</div>`}
      </div>
      ${quiz.flipped ? `<div class="row" style="justify-content:center"><button class="danger" data-action="answer" data-ok="0">✗ Nicht gewusst</button><button data-action="answer" data-ok="1">✓ Gewusst</button></div>` : ""}`;
  } else if (quiz) {
    quizHtml = `<div class="card center"><h3>Runde geschafft! 🎉</h3><p class="muted">${quiz.right} von ${quiz.cards.length} gewusst.</p><button data-action="quiz-end">Fertig</button></div>`;
  } else {
    quizHtml = `<div class="card row spread"><div><b>${due.length} Karten fällig</b><div class="muted small">${S.cards.length} Karten insgesamt · Wiederholung in wachsenden Abständen</div></div>
      <button data-action="quiz-start" ${due.length ? "" : "disabled"}>▶ Abfrage starten</button></div>`;
  }
  return `
    <h1>Lernen</h1>
    <h2>🧠 Karteikarten</h2>
    ${quizHtml}
    <div class="card">
      <h3>Neue Karte</h3>
      <form id="cardForm" class="form">
        <div><label>Fach</label><select name="subject">${subjectOptions()}</select></div>
        <div class="full"><label>Vorderseite (Frage)</label><input name="front" required placeholder="z. B. Was ist die Kettenregel?"></div>
        <div class="full"><label>Rückseite (Antwort)</label><textarea name="back" required style="min-height:70px"></textarea></div>
        <button>+ Karte speichern</button>
      </form>
    </div>
    ${S.status.ai ? `<div class="card">
      <form id="genForm" class="form">
        <div><label>Fach</label><select name="subject" required>${subjects.map((s) => `<option>${esc(s)}</option>`).join("")}</select></div>
        <div><label>Anzahl</label><input type="number" name="count" value="10" min="3" max="30"></div>
        <button>✨ Karten aus Notizen erstellen</button>
      </form>
    </div>` : ""}
    <h2>📒 Unterrichtsthemen</h2>
    <p class="muted small">${S.status.ai
      ? "Werden automatisch aus deinem Goodnotes-Backup gelesen. Du kannst auch eine PDF hochladen oder Themen selbst eintragen."
      : "Neue Seiten in deinen Goodnotes-Notizbüchern werden automatisch erkannt (Fach = Name des Notizbuchs) und im Lernplan zum Wiederholen eingeplant. Themen kannst du hier selbst ergänzen."}</p>
    ${S.status.ai ? `<div class="card row">
      <input type="file" id="notesFile" accept="application/pdf" class="grow">
      <button data-action="notes-upload">PDF auswerten</button>
    </div>` : ""}
    <div class="card">
      <form id="topicForm" class="form">
        <div><label>Fach</label><select name="subject" required>${subjectOptions()}</select></div>
        <div><label>Thema</label><input name="topic" required></div>
        <div class="full"><label>Was wurde gemacht? (optional)</label><input name="summary"></div>
        <button>+ Thema</button>
      </form>
    </div>
    ${subjects
      .map((s) => {
        const ts = S.topics.filter((t) => t.subject === s).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
        if (!ts.length) return "";
        return `<details class="card"><summary>${esc(s)} <span class="muted small">(${ts.length})</span></summary>
          ${ts.map((t) => `<div class="item"><div class="grow"><div class="title">${esc(t.topic)}</div><div class="muted small">${t.date ? esc(t.date) + " · " : ""}${esc(t.summary)}</div></div><button class="ghost" data-action="topic-del" data-id="${t.id}">✕</button></div>`).join("")}
        </details>`;
      })
      .join("")}`;
}
after.karten = () => {
  $("#cardForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    busy(f.querySelector("button"), async () => {
      await api("/cards", { body: { subject: f.subject.value, front: f.front.value, back: f.back.value } });
      toast("Karte gespeichert");
      await refresh();
    });
  };
  if ($("#genForm")) $("#genForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    busy(f.querySelector("button"), async () => {
      const cards = await api("/cards/generate", { body: { subject: f.subject.value, count: Number(f.count.value) } });
      toast(`${cards.length} neue Karten erstellt`);
      await refresh();
    });
  };
  $("#topicForm").onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    busy(f.querySelector("button"), async () => {
      await api("/topics", { body: { subject: f.subject.value, topic: f.topic.value, summary: f.summary.value } });
      await refresh();
    });
  };
};

// ---------- Einrichten / Mehr ----------
function draftTable() {
  if (!draft) return "";
  if (draft.kind === "timetable") {
    return `<div class="card">
      <h3>Erkannter Stundenplan – bitte prüfen</h3>
      ${draft.notes ? `<p class="muted small">ℹ️ ${esc(draft.notes)}</p>` : ""}
      ${draft.rows.some((r) => !r.start) ? `<p class="alert small">Bei einigen Stunden fehlen Uhrzeiten – bitte ergänzen (z. B. 1. Std. 08:00–08:45).</p>` : ""}
      <div class="tablewrap"><table><thead><tr><th>Tag</th><th>Von</th><th>Bis</th><th>Fach</th><th>Raum</th><th></th></tr></thead><tbody>
      ${draft.rows
        .map(
          (r, i) => `<tr data-i="${i}">
          <td><select data-f="weekday">${[1, 2, 3, 4, 5, 6].map((w) => `<option value="${w}" ${r.weekday == w ? "selected" : ""}>${WD[w]}</option>`).join("")}</select></td>
          <td><input type="time" data-f="start" value="${esc(r.start)}"></td>
          <td><input type="time" data-f="end" value="${esc(r.end)}"></td>
          <td><input data-f="subject" value="${esc(r.subject)}"></td>
          <td><input data-f="room" value="${esc(r.room)}" style="width:70px"></td>
          <td><button class="ghost" data-action="draft-del" data-i="${i}">✕</button></td></tr>`,
        )
        .join("")}</tbody></table></div>
      <div class="row" style="margin-top:10px"><button class="secondary" data-action="draft-add">+ Zeile</button><span class="grow"></span>
      <button class="ghost" data-action="draft-cancel">Verwerfen</button><button data-action="draft-save">Stundenplan speichern</button></div>
    </div>`;
  }
  return `<div class="card">
    <h3>${draft.manual ? "Arbeitszeiten eintragen" : "Erkannter Arbeitsplan – bitte prüfen"}</h3>
    <p class="muted small" style="margin-top:0">Feste Schichten: Wochentag wählen. Einzelne Schichten: Datum eintragen.</p>
    ${draft.notes ? `<p class="muted small">ℹ️ ${esc(draft.notes)}</p>` : ""}
    <div class="tablewrap"><table><thead><tr><th>Datum</th><th>oder Wochentag</th><th>Von</th><th>Bis</th><th>Notiz</th><th></th></tr></thead><tbody>
    ${draft.rows
      .map(
        (r, i) => `<tr data-i="${i}">
        <td><input type="date" data-f="date" value="${esc(r.date)}"></td>
        <td><select data-f="weekday"><option value="0">–</option>${[1, 2, 3, 4, 5, 6, 7].map((w) => `<option value="${w}" ${r.weekday == w ? "selected" : ""}>${WD[w]}</option>`).join("")}</select></td>
        <td><input type="time" data-f="start" value="${esc(r.start)}"></td>
        <td><input type="time" data-f="end" value="${esc(r.end)}"></td>
        <td><input data-f="note" value="${esc(r.note)}"></td>
        <td><button class="ghost" data-action="draft-del" data-i="${i}">✕</button></td></tr>`,
      )
      .join("")}</tbody></table></div>
    <label style="margin-top:8px"><input type="checkbox" id="workReplace" style="width:auto;height:auto"> Bisherigen Arbeitsplan ersetzen (sonst hinzufügen)</label>
    <div class="row" style="margin-top:10px"><button class="secondary" data-action="draft-add">+ Zeile</button><span class="grow"></span>
    <button class="ghost" data-action="draft-cancel">Verwerfen</button><button data-action="draft-save">Arbeitsplan speichern</button></div>
  </div>`;
}

// ---------- Stundenplan-Raster (kostenlos eintippen) ----------
const fmt = (m) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const COMMON = ["Mathematik", "Deutsch", "Englisch", "Biologie", "Chemie", "Physik", "Geschichte", "PGW", "Geographie", "Informatik", "Spanisch", "Französisch", "Latein", "Kunst", "Musik", "Sport", "Religion", "Philosophie", "Theater", "Seminar"];

function buildGrid() {
  const periods = (S.settings.periods || []).map((p) => ({ ...p }));
  const cells = {};
  for (const l of S.timetable) {
    periods.forEach((p, i) => {
      if (mins(p.start) < mins(l.end) && mins(p.end) > mins(l.start)) cells[`${l.weekday}-${i}`] = { subject: l.subject, room: l.room };
    });
  }
  return { periods, cells };
}
function readGrid() {
  main.querySelectorAll("#gridCard [data-cell]").forEach((el) => {
    const [key, field] = el.dataset.cell.split("|");
    grid.cells[key] ??= {};
    grid.cells[key][field] = el.value.trim();
  });
  main.querySelectorAll("#gridCard [data-period]").forEach((el) => {
    const [i, field] = el.dataset.period.split("|");
    grid.periods[i][field] = el.value;
  });
}
function gridHtml() {
  if (!grid) return "";
  const subs = [...new Set([...S.subjects, ...COMMON])];
  return `<div class="card" id="gridCard">
    <h3>Stundenplan eintippen</h3>
    <p class="muted small" style="margin-top:0">Links die Zeiten deiner Schulstunden (einmal einstellen), dann pro Tag das Fach eintragen. Doppelstunden einfach in beide Felder schreiben – sie werden zusammengefasst. Leer = frei.</p>
    <datalist id="subjectList">${subs.map((s) => `<option value="${esc(s)}">`).join("")}</datalist>
    <div class="tablewrap"><table class="grid">
      <thead><tr><th>Std.</th><th>Zeit</th>${[1, 2, 3, 4, 5].map((w) => `<th>${WD[w]}</th>`).join("")}</tr></thead>
      <tbody>${grid.periods
        .map(
          (p, i) => `<tr><td class="muted">${i + 1}.</td>
          <td style="min-width:110px"><input type="time" data-period="${i}|start" value="${p.start}"><input type="time" data-period="${i}|end" value="${p.end}"></td>
          ${[1, 2, 3, 4, 5]
            .map((w) => {
              const c = grid.cells[`${w}-${i}`] || {};
              return `<td style="min-width:110px"><input list="subjectList" data-cell="${w}-${i}|subject" value="${esc(c.subject || "")}" placeholder="–"><input data-cell="${w}-${i}|room" value="${esc(c.room || "")}" placeholder="Raum" class="small"></td>`;
            })
            .join("")}</tr>`,
        )
        .join("")}</tbody></table></div>
    <div class="row" style="margin-top:10px">
      <button class="secondary" data-action="grid-addperiod">+ Stunde</button>
      <button class="ghost" data-action="grid-delperiod">− Stunde</button>
      <span class="grow"></span>
      <button class="ghost" data-action="grid-cancel">Abbrechen</button>
      <button data-action="grid-save">Stundenplan speichern</button>
    </div>
  </div>`;
}

function statusLine(ok, label, hint) {
  return `<div class="item"><span>${ok ? "✅" : "⚪️"}</span><div class="grow"><div class="title">${label}</div><div class="muted small">${hint}</div></div></div>`;
}

function viewSetup() {
  const st = S.status;
  const origin = location.origin;
  const tt = [...S.timetable].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start));
  const work = [...S.work].sort((a, b) => (a.date || "0").localeCompare(b.date || "0") || a.weekday - b.weekday);
  const pushSupported = "serviceWorker" in navigator && "PushManager" in window;
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  return `
    <h1>Einrichten & Mehr</h1>

    ${gridHtml()}
    ${S.status.ai ? `<h2>📷 Pläne einscannen</h2>
    <div class="card">
      <p class="muted small" style="margin-top:0">Foto oder Scan (JPG, PNG, PDF) hochladen – die KI digitalisiert das Blatt, du prüfst danach alles.</p>
      <div class="form">
        <div><label>Was ist es?</label><select id="scanKind"><option value="timetable">Stundenplan</option><option value="work">Arbeitsplan</option></select></div>
        <div><label>Dein Name auf dem Arbeitsplan (optional)</label><input id="scanPerson" placeholder="nur nötig, wenn mehrere draufstehen"></div>
        <div class="full"><input type="file" id="scanFile" accept="image/*,application/pdf" capture="environment"></div>
        <button data-action="scan" ${st.ai ? "" : "disabled"}>✨ Einscannen</button>
      </div>
    </div>
` : ""}
    ${draftTable()}

    <div class="grid2">
    <div>
      <h2>Stundenplan <button class="ghost" data-action="grid-open">eintippen / ändern</button></h2>
      <div class="list">${tt.map((l) => `<div class="item"><div class="time">${WD[l.weekday]} ${l.start}–${l.end}</div><div class="grow">${esc(l.subject)} <span class="muted small">${esc(l.room)}</span></div></div>`).join("") || `<div class="empty">Noch kein Stundenplan</div>`}</div>
    </div>
    <div>
      <h2>Arbeitszeiten <button class="ghost" data-action="work-edit">eintragen / ändern</button></h2>
      <div class="list">${work.map((w) => `<div class="item"><div class="time">${w.date ? esc(niceDate(w.date)) : "jeden " + WD[w.weekday]}</div><div class="grow">${w.start}–${w.end} <span class="muted small">${esc(w.note)}</span></div></div>`).join("") || `<div class="empty">Keine Arbeitszeiten</div>`}</div>
    </div>
    </div>

    <h2>⏱️ Lernzeit</h2>
    <div class="card">
      <form id="settingsForm" class="form">
        <div><label>Min. pro Tag</label><input type="number" name="dailyMinMinutes" value="${S.settings.dailyMinMinutes}" step="5"></div>
        <div><label>Max. pro Tag</label><input type="number" name="dailyMaxMinutes" value="${S.settings.dailyMaxMinutes}" step="5"></div>
        <div><label>Max. vor Klausuren</label><input type="number" name="examMaxMinutes" value="${S.settings.examMaxMinutes}" step="5"></div>
        <div><label>Klausur-Vorlauf (Tage)</label><input type="number" name="examPrepDays" value="${S.settings.examPrepDays}"></div>
        <div><label>Länge einer Einheit</label><input type="number" name="sessionMinutes" value="${S.settings.sessionMinutes}" step="5"></div>
        <div><label>Pause nach Schule/Arbeit</label><input type="number" name="bufferMinutes" value="${S.settings.bufferMinutes}" step="5"></div>
        <div><label>Frühester Start</label><input type="time" name="earliestStart" value="${S.settings.earliestStart}"></div>
        <div><label>Am Wochenende ab</label><input type="time" name="weekendStart" value="${S.settings.weekendStart}"></div>
        <div><label>Spätestens fertig</label><input type="time" name="latestEnd" value="${S.settings.latestEnd}"></div>
        <button>Speichern & neu planen</button>
      </form>
    </div>

    <h2>🔔 Benachrichtigungen</h2>
    <div class="card">
      ${!pushSupported ? `<p class="muted">Dieser Browser unterstützt keine Push-Nachrichten.</p>` : ""}
      ${/iPhone|iPad/.test(navigator.userAgent) && !standalone ? `<p class="alert small">Auf iPhone/iPad: erst über <b>Teilen → Zum Home-Bildschirm</b> installieren und die App von dort öffnen – dann funktionieren Benachrichtigungen.</p>` : ""}
      <p class="muted small">Registrierte Geräte: ${S.pushDevices.length ? esc(S.pushDevices.join(", ")) : "keine"}</p>
      <div class="row"><button data-action="push-enable" ${pushSupported ? "" : "disabled"}>Auf diesem Gerät aktivieren</button><button class="secondary" data-action="push-test">Test senden</button></div>
    </div>

    <h2>🔗 Verbindungen</h2>
    <div class="list">
      ${statusLine(true, st.ai ? "KI an (günstiges Modell)" : "Kostenlose Version – ohne KI", st.ai ? "Scans, E-Mails und Notizen werden von der KI ausgewertet (wenige Cent im Monat)" : "Alles läuft kostenlos. Optional: ANTHROPIC_API_KEY eintragen für Scans und automatische Auswertung")}
      ${statusLine(st.mail, "IServ-E-Mails", st.mail ? `Neue Mails werden alle paar Minuten gelesen – sie bleiben ungelesen${st.ai ? "" : ". Mails mit Hausaufgaben/Klausuren werden erkannt und vorgeschlagen"}` : "ISERV_HOST, ISERV_USER, ISERV_PASSWORD eintragen")}
      ${statusLine(st.vertretung, "Vertretungsplan", st.vertretung ? `Wird regelmäßig geprüft${st.klasse ? ` (für ${esc(st.klasse)})` : ""}` : "VERTRETUNG_URLS und KLASSE eintragen")}
      ${statusLine(st.goodnotes, "Goodnotes-Backup", st.goodnotes ? "Neue Seiten werden automatisch gelesen" : "GOODNOTES_DIR eintragen (Backup-Ordner, siehe Anleitung)")}
    </div>

    <h2>📲 iPad-Erinnerungen & Kalender</h2>
    <div class="card small">
      <p style="margin-top:0"><b>Hausaufgaben in die Erinnerungen-App:</b> Lege auf dem iPad einen Kurzbefehl an (Anleitung in der README). Er ruft diese Adresse ab:</p>
      <p><code>${esc(origin)}/api/shortcut/homework?token=${esc(S.shortcutToken)}&amp;mark=1</code></p>
      <p><b>Lernplan im Kalender (Handy, iPad, PC):</b> Kalender abonnieren mit</p>
      <p><code>${esc(origin.replace(/^https?/, "webcal"))}/api/calendar.ics?token=${esc(S.shortcutToken)}</code></p>
      <p class="muted">Diese Adressen sind geheim – nicht weitergeben.</p>
    </div>

    <h2>📋 Protokoll</h2>
    <details class="card"><summary>Letzte Ereignisse</summary>
      ${S.log.map((l) => `<div class="small"><span class="muted">${new Date(l.at).toLocaleString("de-DE")}</span> [${esc(l.kind)}] ${esc(l.message)}</div>`).join("") || `<p class="muted small">Noch nichts.</p>`}
    </details>
    <p><button class="danger" data-action="logout">Abmelden</button></p>`;
}
after.einrichten = () => {
  $("#settingsForm").onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = {};
    for (const [k, v] of f) body[k] = /^\d+$/.test(v) ? Number(v) : v;
    busy(e.target.querySelector("button"), async () => {
      await api("/settings", { method: "PUT", body });
      toast("Gespeichert – Lernplan neu erstellt");
      await refresh();
    });
  };
  // Änderungen im Entwurf mitschreiben
  main.querySelectorAll("tr[data-i] [data-f]").forEach((el) => {
    el.onchange = () => {
      const i = Number(el.closest("tr").dataset.i);
      draft.rows[i][el.dataset.f] = el.dataset.f === "weekday" ? Number(el.value) : el.value;
    };
  });
};

// ---------- Aktionen ----------
const actions = {
  async sync(btn) {
    const r = await api("/sync", { body: {} });
    const parts = [];
    if (r.mail?.found) parts.push(`${r.mail.found} aus E-Mails`);
    if (r.vertretung?.fresh) parts.push(`${r.vertretung.fresh} Vertretungen`);
    if (r.goodnotes?.added) parts.push(`${r.goodnotes.added} Themen`);
    toast(parts.length ? "Neu: " + parts.join(", ") : "Alles aktuell ✅");
    await refresh();
  },
  async replan() {
    await api("/replan", { body: {} });
    toast("Lernplan neu erstellt");
    await refresh();
  },
  async "plan-done"(el) {
    await api(`/plan/${encodeURIComponent(el.dataset.id)}`, { method: "PATCH", body: { done: el.checked } });
    if (el.checked) toast("Stark! 💪");
    await refresh();
  },
  async "hw-done"(el) {
    await api(`/homework/${el.dataset.id}`, { method: "PATCH", body: { done: el.checked } });
    await refresh();
  },
  async "hw-del"(el) {
    if (!confirm("Hausaufgabe löschen?")) return;
    await api(`/homework/${el.dataset.id}`, { method: "DELETE" });
    await refresh();
  },
  async "exam-del"(el) {
    if (!confirm("Klausur löschen?")) return;
    await api(`/exams/${el.dataset.id}`, { method: "DELETE" });
    await refresh();
  },
  async "topic-del"(el) {
    await api(`/topics/${el.dataset.id}`, { method: "DELETE" });
    await refresh();
  },
  async "import-text"() {
    const text = $("#importText").value.trim();
    if (!text) return toast("Bitte erst Text einfügen");
    const r = await api("/import-text", { body: { text } });
    if (r.suggestion) {
      if (!r.suggestion.type && !r.suggestion.date) return toast("Nichts erkannt – bitte von Hand eintragen");
      $("#importText").value = "";
      return prefill(r.suggestion, r.suggestion.type === "exam" ? "exam" : "homework");
    }
    toast(`${r.added} Einträge übernommen. ${r.summary}`, 6000);
    await refresh();
  },
  async scan() {
    const file = $("#scanFile").files[0];
    if (!file) return toast("Bitte erst ein Foto oder eine PDF auswählen");
    const kind = $("#scanKind").value;
    const fd = new FormData();
    fd.append("file", await shrinkImage(file));
    fd.append("kind", kind);
    fd.append("person", $("#scanPerson").value);
    const r = await api("/scan", { body: fd });
    if (kind === "timetable") {
      const times = Object.fromEntries((r.periodTimes || []).map((p) => [p.period, p]));
      draft = {
        kind,
        notes: r.notes,
        rows: r.lessons.map((l) => ({
          weekday: l.weekday,
          start: l.start || times[l.period?.split("-")[0]]?.start || "",
          end: l.end || times[l.period?.split("-").pop()]?.end || "",
          subject: l.subject,
          room: l.room,
          teacher: l.teacher,
        })),
      };
    } else {
      draft = { kind, notes: r.notes, rows: r.shifts.map((s) => ({ date: s.date, weekday: s.date ? 0 : s.weekday, start: s.start, end: s.end, note: s.note })) };
    }
    toast(`${draft.rows.length} Einträge erkannt – bitte prüfen`);
    render();
  },
  "draft-add"() {
    draft.rows.push(draft.kind === "timetable" ? { weekday: 1, start: "", end: "", subject: "", room: "" } : { date: "", weekday: 0, start: "", end: "", note: "" });
    render();
  },
  "draft-del"(el) {
    draft.rows.splice(Number(el.dataset.i), 1);
    render();
  },
  "draft-cancel"() {
    draft = null;
    render();
  },
  async "draft-save"() {
    const rows = draft.rows.filter((r) => r.start && r.end && (draft.kind !== "timetable" || r.subject));
    if (draft.kind === "timetable") {
      await api("/timetable", { method: "PUT", body: rows });
    } else {
      const replace = $("#workReplace")?.checked;
      await api("/work", { method: "PUT", body: replace ? rows : [...S.work, ...rows] });
    }
    toast("Gespeichert – Lernplan wurde angepasst");
    draft = null;
    await refresh();
  },
  "setup-start"() {
    grid = buildGrid();
    location.hash = "#einrichten";
  },
  "mail-take"(el) {
    const m = S.inbox.find((x) => x.id === el.dataset.id);
    pendingMail = m.id;
    prefill({ ...(m.suggestion || {}), title: m.suggestion?.title || m.subject }, el.dataset.type);
  },
  async "mail-done"(el) {
    await api(`/inbox/${el.dataset.id}`, { method: "PATCH", body: { handled: true } });
    await refresh();
  },
  "grid-open"() {
    grid = buildGrid();
    render();
    $("#gridCard")?.scrollIntoView({ behavior: "smooth" });
  },
  "grid-cancel"() {
    grid = null;
    render();
  },
  "grid-addperiod"() {
    readGrid();
    const last = grid.periods.at(-1);
    const end = last ? fmt(mins(last.end) + 45) : "08:45";
    grid.periods.push({ start: last ? last.end : "08:00", end });
    render();
  },
  "grid-delperiod"() {
    readGrid();
    grid.periods.pop();
    render();
  },
  async "grid-save"() {
    readGrid();
    const lessons = [];
    for (let wd = 1; wd <= 5; wd++) {
      let cur = null;
      grid.periods.forEach((p, i) => {
        const c = grid.cells[`${wd}-${i}`] || {};
        const subject = (c.subject || "").trim();
        if (cur && subject && subject === cur.subject && (c.room || "") === (cur.room || "")) {
          cur.end = p.end; // Doppelstunde zusammenfassen
        } else {
          if (cur) lessons.push(cur);
          cur = subject ? { weekday: wd, start: p.start, end: p.end, subject, room: c.room || "" } : null;
        }
      });
      if (cur) lessons.push(cur);
    }
    await api("/settings", { method: "PUT", body: { periods: grid.periods } });
    await api("/timetable", { method: "PUT", body: lessons });
    grid = null;
    toast(`Stundenplan gespeichert (${lessons.length} Stunden) – Lernplan erstellt`);
    await refresh();
  },
  "tt-edit"() {
    draft = { kind: "timetable", rows: S.timetable.map((l) => ({ ...l })) };
    render();
    $("table")?.scrollIntoView({ behavior: "smooth" });
  },
  "work-edit"() {
    draft = { kind: "work", manual: true, rows: S.work.length ? S.work.map((w) => ({ ...w })) : [{ date: "", weekday: 1, start: "", end: "", note: "" }], replace: true };
    render();
    const cb = $("#workReplace");
    if (cb) cb.checked = true;
    $("table")?.scrollIntoView({ behavior: "smooth" });
  },
  async "notes-upload"() {
    const file = $("#notesFile").files[0];
    if (!file) return toast("Bitte eine PDF auswählen");
    const fd = new FormData();
    fd.append("file", file);
    const r = await api("/notes/upload", { body: fd });
    toast(`${r.added} neue Themen (${r.subject || "?"})`);
    await refresh();
  },
  "quiz-start"() {
    const due = S.cards.filter((c) => c.due <= today());
    quiz = { cards: due.sort(() => Math.random() - 0.5).slice(0, 20), index: 0, flipped: false, right: 0 };
    render();
  },
  flip() {
    if (!quiz) return;
    quiz.flipped = !quiz.flipped;
    render();
  },
  async answer(el) {
    const ok = el.dataset.ok === "1";
    const card = quiz.cards[quiz.index];
    if (ok) quiz.right++;
    quiz.index++;
    quiz.flipped = false;
    render();
    await api(`/cards/${card.id}/review`, { body: { correct: ok } });
  },
  async "quiz-end"() {
    quiz = null;
    await refresh();
  },
  async "push-enable"() {
    const perm = await Notification.requestPermission();
    if (perm !== "granted") return toast("Benachrichtigungen wurden nicht erlaubt");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(S.vapidPublicKey) });
    const device = /iPad/.test(navigator.userAgent) ? "iPad" : /iPhone|Android/.test(navigator.userAgent) ? "Handy" : "PC";
    await api("/push/subscribe", { body: { subscription: sub.toJSON(), device } });
    toast("Benachrichtigungen aktiviert ✅");
    await refresh();
  },
  async "push-test"() {
    await api("/push/test", { body: {} });
    toast("Test gesendet");
  },
  async logout() {
    await api("/logout", { body: {} });
    S = null;
    renderLogin();
  },
};

document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.type === "checkbox") return;
  e.preventDefault();
  const fn = actions[el.dataset.action];
  if (fn) busy(el.tagName === "BUTTON" ? el : null, () => fn(el));
});
document.addEventListener("change", (e) => {
  const el = e.target.closest("input[type=checkbox][data-action]");
  if (el) busy(null, () => actions[el.dataset.action](el));
});

function b64ToBytes(b64) {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

// Große Handyfotos vor dem Hochladen verkleinern (schneller, günstiger)
async function shrinkImage(file) {
  if (!file.type.startsWith("image/") || file.size < 1.5e6) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    return new File([blob], "scan.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

// ---------- Start ----------
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
// Beim Zurückkehren zur App (anderes Gerät hat evtl. etwas geändert) neu laden
const idle = () =>
  document.visibilityState === "visible" && S && !draft && !quiz && !grid && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
document.addEventListener("visibilitychange", () => idle() && refresh().catch(() => {}));
setInterval(() => idle() && refresh().catch(() => {}), 120000);

refresh().catch((e) => {
  if (!S && !$("#loginForm")) main.innerHTML = `<p class="center muted">Server nicht erreichbar: ${esc(e.message)}</p>`;
});
