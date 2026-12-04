// IServ: Login per Formular und Vertretungsplan abrufen.
// Jede Schule hat ihren Plan an einer anderen Adresse – deshalb VERTRETUNG_URLS in der .env.
import crypto from "node:crypto";
import { config, iservConfigured } from "./config.js";
import { getDb, id, saveSoon, log } from "./store.js";
import { parseVertretung } from "./ai.js";
import { parseVertretungHtml } from "./vertretung-parse.js";
import { subjectsList } from "./ingest.js";
import { notify } from "./push.js";
import { today } from "./dates.js";

class CookieJar {
  cookies = new Map();
  store(res) {
    for (const c of res.headers.getSetCookie?.() || []) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }
}

const base = () => `https://${config.iservHost}`;
const UA = "Mozilla/5.0 (Lernapp)";

async function request(jar, url, opts = {}, hops = 0) {
  const res = await fetch(url, {
    ...opts,
    redirect: "manual",
    headers: { "User-Agent": UA, Cookie: jar.header(), ...(opts.headers || {}) },
  });
  jar.store(res);
  if (res.status >= 300 && res.status < 400 && res.headers.get("location") && hops < 10) {
    const next = new URL(res.headers.get("location"), url).toString();
    return request(jar, next, { method: "GET" }, hops + 1);
  }
  return { res, url, text: await res.text() };
}

function hiddenInputs(html) {
  const out = {};
  for (const m of html.matchAll(/<input[^>]*type=["']hidden["'][^>]*>/gi)) {
    const name = m[0].match(/name=["']([^"']+)/i)?.[1];
    const value = m[0].match(/value=["']([^"']*)/i)?.[1] ?? "";
    if (name) out[name] = value;
  }
  return out;
}

const looksLikeLogin = (html) => /name=["']_password["']|name=["']password["']/i.test(html);

let session = null; // CookieJar nach erfolgreichem Login

async function login() {
  const jar = new CookieJar();
  const page = await request(jar, `${base()}/iserv/auth/login`);
  const action = page.text.match(/<form[^>]*action=["']([^"']+)["']/i)?.[1];
  const form = new URLSearchParams({ ...hiddenInputs(page.text), _username: config.iservUser, _password: config.iservPassword });
  const target = action ? new URL(action.replace(/&amp;/g, "&"), page.url).toString() : page.url;
  const result = await request(jar, target, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
  });
  if (looksLikeLogin(result.text)) throw new Error("IServ-Login fehlgeschlagen (Benutzername/Passwort prüfen)");
  session = jar;
  return jar;
}

export function htmlToText(html) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(td|th)>/gi, " | ")
    .replace(/<\/(tr|p|div|h\d|li)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

async function fetchPage(url) {
  const full = url.startsWith("http") ? url : `${base()}${url.startsWith("/") ? "" : "/"}${url}`;
  if (!session) await login();
  let r = await request(session, full);
  if (looksLikeLogin(r.text)) {
    await login();
    r = await request(session, full);
  }
  if (!r.res.ok) throw new Error(`Vertretungsplan ${full}: HTTP ${r.res.status}`);
  return r.text;
}

export const vertretungConfigured = () => iservConfigured() && config.vertretungUrls.length > 0;

let running = false;

export async function checkVertretung({ force = false } = {}) {
  if (!vertretungConfigured() || running) return { skipped: true };
  running = true;
  const db = getDb();
  try {
    const pages = [];
    for (const url of config.vertretungUrls) pages.push(await fetchPage(url));
    const hash = crypto.createHash("sha256").update(pages.map(htmlToText).join("\n")).digest("hex");
    if (!force && db.state.vertretungHash.all === hash) return { unchanged: true };
    db.state.vertretungHash.all = hash;

    // Kostenlos: Tabelle direkt auslesen. Nur wenn das Format unbekannt ist und KI aktiv ist, hilft die KI.
    const entries = [];
    for (const html of pages) {
      const parsed = parseVertretungHtml(html, config.klasse, config.kurse);
      if (parsed) entries.push(...parsed);
      else if (config.aiEnabled) entries.push(...(await parseVertretung(htmlToText(html), [config.klasse, ...config.kurse].join(", "), subjectsList())).entries);
      else log("vertretung", "Tabellenformat nicht erkannt – bitte Screenshot schicken, dann wird der Filter angepasst.");
    }
    const key = (e) => [e.date, e.period, e.subject, e.kind, e.details].join("|").toLowerCase();
    const known = new Set(db.substitutions.map(key));
    const fresh = entries.filter((e) => !known.has(key(e)));

    // Alte Tage entfernen, neue Einträge der Tage aus dem Plan ersetzen
    const dates = new Set(entries.map((e) => e.date));
    db.substitutions = db.substitutions
      .filter((s) => s.date >= today() && !dates.has(s.date))
      .concat(entries.map((e) => ({ id: id(), ...e, seen: !fresh.includes(e) })));
    saveSoon();

    for (const e of fresh.filter((e) => !e.date || e.date >= today())) {
      const when = e.date === today() ? "Heute" : e.date;
      await notify(
        `🔄 ${e.kind}: ${e.subject || "Info"}`,
        `${when}${e.period ? `, ${e.period}. Std.` : ""} – ${e.details}`.trim(),
        "/#heute",
      );
    }
    if (fresh.length) log("vertretung", `${fresh.length} neue Änderung(en) im Vertretungsplan`);
    return { fresh: fresh.length };
  } catch (err) {
    session = null;
    log("vertretung", err.message);
    return { error: err.message };
  } finally {
    running = false;
  }
}
