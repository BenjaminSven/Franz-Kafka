// Zentrale Konfiguration aus Umgebungsvariablen (.env)
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "..");

const env = process.env;
// Alle Datumsberechnungen in deutscher Zeit
if (!env.TZ) env.TZ = "Europe/Berlin";

export const config = {
  port: Number(env.PORT || 3000),
  dataDir: path.resolve(ROOT, env.DATA_DIR || "data"),
  appPassword: env.APP_PASSWORD || "",
  timezone: env.TZ || "Europe/Berlin",

  // Claude-API (Schlüssel wird vom SDK aus ANTHROPIC_API_KEY gelesen)
  aiEnabled: Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN),
  // Günstigstes Modell als Standard (wenige Cent im Monat). Ohne Schlüssel läuft die App komplett kostenlos.
  model: env.CLAUDE_MODEL || "claude-haiku-5-5",

  // IServ
  iservHost: (env.ISERV_HOST || "").replace(/^https?:\/\//, "").replace(/\/+$/, ""),
  iservUser: env.ISERV_USER || "",
  iservPassword: env.ISERV_PASSWORD || "",
  imapHost: env.IMAP_HOST || env.ISERV_HOST || "",
  imapPort: Number(env.IMAP_PORT || 993),
  mailCheckMinutes: Number(env.MAIL_CHECK_MINUTES || 5),

  // Vertretungsplan
  vertretungUrls: (env.VERTRETUNG_URLS || "").split(",").map((s) => s.trim()).filter(Boolean),
  vertretungCheckMinutes: Number(env.VERTRETUNG_CHECK_MINUTES || 10),
  klasse: env.KLASSE || "",
  kurse: (env.KURSE || "").split(/[,;]/).map((s) => s.trim()).filter(Boolean),

  // Goodnotes-Backup-Ordner (z. B. per rclone von Google Drive synchronisiert)
  goodnotesDir: env.GOODNOTES_DIR || "",
  goodnotesCheckMinutes: Number(env.GOODNOTES_CHECK_MINUTES || 30),
  goodnotesMaxPagesPerRun: Number(env.GOODNOTES_MAX_PAGES || 8),

  vapidSubject: env.VAPID_SUBJECT || "mailto:lernapp@example.com",
};

export function iservConfigured() {
  return Boolean(config.iservHost && config.iservUser && config.iservPassword);
}
