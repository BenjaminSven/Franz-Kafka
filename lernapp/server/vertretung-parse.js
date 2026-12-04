// Vertretungsplan OHNE KI auslesen (kostenlos). Funktioniert mit den üblichen Untis-/IServ-Tabellen:
// Spalten wie "Klasse(n) | Stunde | Fach | Vertreter | Raum | Art | Text".
const decode = (s) =>
  s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
    .replace(/\s+/g, " ")
    .trim();

function tables(html) {
  const out = [];
  for (const t of html.matchAll(/<table([^>]*)>([\s\S]*?)<\/table>/gi)) {
    const rows = [];
    for (const r of t[2].matchAll(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...r[2].matchAll(/<t([dh])([^>]*)>([\s\S]*?)<\/t[dh]>/gi)].map((c) => ({
        th: c[1].toLowerCase() === "h",
        colspan: Number(c[2].match(/colspan=["']?(\d+)/i)?.[1] || 1),
        text: decode(c[3]),
      }));
      if (cells.length) rows.push(cells);
    }
    out.push({ attrs: t[1], rows });
  }
  return out;
}

const COLS = {
  klasse: /^klasse|^kl\.?$|^stufe|^kurs/i,
  stunde: /^stunde|^std\.?$|^st\.?$|^pos/i,
  fach: /^fach$|^fach\b(?!.*\()/i,
  altfach: /^\(fach\)|statt fach|^alt.*fach/i,
  vertreter: /^vertreter|^vertretung$|^lehrer$|^lehrkraft|^vertr\.?$/i,
  altlehrer: /^\(lehrer\)|statt lehrer|^\(le\.?\)/i,
  raum: /^raum$|^raum\b(?!.*\()/i,
  altraum: /^\(raum\)/i,
  art: /^art$|^typ$|^vertretungsart|^entfall$/i,
  text: /text|bemerkung|hinweis|info/i,
};

function mapHeader(cells) {
  const idx = {};
  cells.forEach((c, i) => {
    for (const [key, re] of Object.entries(COLS)) if (idx[key] === undefined && re.test(c.text)) { idx[key] = i; break; }
  });
  return idx.klasse !== undefined && (idx.stunde !== undefined || idx.art !== undefined) ? idx : null;
}

// Untis schreibt das Datum als "4.12.2026 Freitag" in den Seitentitel
function pageDate(html) {
  const m = decode(html).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (!m) return "";
  return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}

function tokenMatch(hay, token) {
  const t = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9äöü])${t}($|[^a-z0-9äöü])`, "i").test(hay);
}

// Gibt Einträge zurück oder null, wenn keine passende Tabelle erkannt wurde.
export function parseVertretungHtml(html, klasse, kurse = []) {
  const classTokens = String(klasse || "").split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
  const date = pageDate(html);
  let recognized = false;
  const entries = [];

  for (const table of tables(html)) {
    // Nachrichten zum Tag (Untis: <table class="info">)
    if (/class=["'][^"']*\binfo\b/i.test(table.attrs)) {
      const msg = table.rows.map((r) => r.map((c) => c.text).join(" ")).filter((t) => t && !/^nachrichten zum tag$/i.test(t)).join(" · ");
      if (msg) entries.push({ date, period: "", subject: "", kind: "Info", details: msg.slice(0, 400) });
      continue;
    }
    let idx = null;
    let currentClass = "";
    for (const row of table.rows) {
      if (!idx) {
        idx = mapHeader(row);
        if (idx) recognized = true;
        continue;
      }
      // Zwischenzeile mit nur der Klasse (z. B. "S3" über die ganze Breite)
      if (row.length === 1 && row[0].colspan > 1) {
        currentClass = row[0].text;
        continue;
      }
      if (mapHeader(row)) continue; // wiederholter Tabellenkopf
      const get = (k) => (idx[k] !== undefined ? row[idx[k]]?.text || "" : "");
      const cls = get("klasse") || currentClass;
      if (get("klasse")) currentClass = get("klasse");
      if (classTokens.length && !classTokens.some((t) => tokenMatch(cls, t))) continue;
      const subject = get("fach") || get("altfach");
      if (kurse.length && subject && !kurse.some((k) => tokenMatch(`${cls} ${subject} ${get("altfach")}`, k))) continue;

      const vertreter = get("vertreter");
      let kind = get("art");
      if (!kind) kind = /---|^\+$|entf/i.test(vertreter + " " + get("text")) ? "Entfall" : "Vertretung";
      const details = [
        vertreter && !/^(---|\+)$/.test(vertreter) ? `bei ${vertreter}` : "",
        get("altlehrer") && get("altlehrer") !== vertreter ? `statt ${get("altlehrer")}` : "",
        get("raum") && get("raum") !== "---" ? `Raum ${get("raum")}` : "",
        get("altraum") && get("altraum") !== get("raum") ? `(statt ${get("altraum")})` : "",
        get("text"),
      ]
        .filter(Boolean)
        .join(" · ");
      entries.push({ date, period: get("stunde").replace(/\s/g, ""), subject, kind, details: details || kind });
    }
  }
  return recognized ? entries : null;
}
