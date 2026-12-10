# ♟️ Schach-Wächter – Taktikaufgaben statt Endlos-Scrollen

![Vorschau](vorschau.png)

Alle **5 Minuten**, die du auf Instagram verbringst, wird Instagram gesperrt und du musst eine
**zwei Schach-Taktikaufgaben** lösen. Erst nach zwei richtigen Lösungen geht's weiter.

## Punktesystem

- Du startest mit **1000 Punkten**.
- Jede Aufgabe hat eine Schwierigkeit (Lichess-Rating, ca. 400–3000).
- Es kommt immer eine Aufgabe, deren Schwierigkeit **ungefähr deinem Punktestand** entspricht.
  → Mehr Punkte = schwerere Aufgaben, weniger Punkte = leichtere Aufgaben.
- **Richtig gelöst:** Punkte kommen dazu (bis zu +32). Schwere Aufgabe → mehr Punkte.
- **Fehler:** Punkte werden abgezogen (bis zu −32, einmal pro Aufgabe). Leichte Aufgabe vergeigt → mehr Abzug.
  Der Zug wird zurückgenommen und die Figur, die ziehen muss, wird **blau markiert** – du darfst
  weiterprobieren. Beim zweiten Fehler im selben Zug wird auch das **Zielfeld** blau.
  Eine Aufgabe, die du erst nach einem Fehler schaffst, bringt keine Pluspunkte und zählt **nicht**
  für die 2 nötigen Lösungen.
- **Tipp** (zeigt die Figur, die ziehen muss) halbiert die Punkte für diese Aufgabe.
- Serie 🔥, Rekord und Stufe (Einsteiger … Großmeister-Niveau) werden mitgezählt.
- Aussehen und Zug-Sounds wie bei lichess (braunes Brett, cburnett-Figuren); Ton per 🔊 abschaltbar.

Rechnung wie beim Elo-System: `Gewinn = 32 · (1 − E)`, `Verlust = 32 · E`, mit
`E = 1 / (1 + 10^((Aufgabe − Punkte) / 400))`.

Die App enthält **8.122 echte Aufgaben** aus der Lichess-Puzzle-Datenbank (CC0) – sie funktioniert
komplett offline, ohne Konto.

---

## Variante A: Am Computer (Chrome / Edge / Brave) – vollautomatisch

1. Diesen Ordner herunterladen (grüner „Code“-Button → *Download ZIP*) und entpacken.
2. In Chrome `chrome://extensions` öffnen (Edge: `edge://extensions`).
3. Oben rechts **Entwicklermodus** einschalten.
4. **„Entpackte Erweiterung laden“** → den Ordner **`extension`** auswählen.
5. Fertig. Öffne instagram.com – nach 5 Minuten sichtbarer Zeit erscheint die Aufgabe.

Über das Erweiterungs-Symbol (♟️ in der Toolbar anpinnen) siehst du Punkte, Restzeit,
kannst das Intervall ändern (1–120 Min.), trainieren oder alles zurücksetzen.

Details:
- Gezählt wird nur Zeit, in der ein Instagram-Tab **sichtbar** ist – über alle Tabs zusammen.
- Während der Sperre werden Videos pausiert und Scrollen blockiert.
- **Reels-Sperre** (im Popup abschaltbar): Der Reels-Link wird ausgeblendet, `instagram.com/reels/…` leitet auf die Startseite um.

## Variante B: Am Handy (iPhone) – halbautomatisch per Kurzbefehl

Ein iPhone erlaubt keiner App, Instagram nach exakt 5 Minuten zu unterbrechen. Mit der
**Kurzbefehle-App** kommt man aber nah ran:

1. Web-Version online stellen: Im GitHub-Repo unter **Settings → Pages** als Quelle den Branch
   wählen (Ordner `/ (root)`). Danach ist sie unter
   `https://<dein-name>.github.io/<repo>/` erreichbar. Einmal in Safari öffnen und
   „Zum Home-Bildschirm“ hinzufügen.
2. Kurzbefehle-App → **Automation** → **+** → **App** → *Instagram* → „Wird geöffnet“
   → **Sofort ausführen**.
3. Aktion **„URL öffnen“** mit deiner GitHub-Pages-Adresse.

Jedes Mal, wenn du Instagram öffnest, springt das Rätsel auf. Nach einer richtigen Lösung zeigt
die Seite an, dass Instagram **5 Minuten frei** ist (Countdown). Ist die Zeit noch nicht um,
kannst du direkt zurück.

Zusätzlich hilfreich: In **Bildschirmzeit → App-Limits** Instagram auf z. B. 5 Minuten setzen –
dann schmeißt dich das iPhone raus und du landest beim nächsten Öffnen wieder beim Rätsel.

> **Android (Samsung usw.):** Dafür gibt es eine **eigene App**, die Instagram wirklich alle
> 5 Minuten unterbricht → siehe [`android/README.md`](android/README.md) und
> `android/Schach-Waechter.apk`.

Hinweis: Am Handy werden Punkte im Browser gespeichert (getrennt von den Punkten am Computer).

---

## Dateien

| Datei | Zweck |
|---|---|
| `extension/manifest.json` | Chrome-Erweiterung (Manifest V3) |
| `extension/background.js` | zählt die Instagram-Zeit, sperrt nach dem Intervall |
| `extension/content.js` | läuft auf instagram.com, zeigt das Rätsel-Overlay |
| `extension/puzzle.html/.js/.css` | Rätsel-Seite mit Brett, Punkten, adaptiver Auswahl |
| `extension/popup.html/.js` | Statistik & Einstellungen |
| `extension/puzzles.json` | 8.122 Aufgaben (Lichess, CC0) |
| `index.html` | Weiterleitung für GitHub Pages |
| `android/` | Android-App (APK, Quellcode, Build-Skript) |

## Lizenzen / Danke

- Aufgaben: [Lichess Puzzle-Datenbank](https://database.lichess.org/#puzzles), CC0
- Zuglogik: [chess.js](https://github.com/jhlywa/chess.js), BSD-2-Clause (`extension/lib/chess.js.LICENSE`)
- Figuren: „cburnett“ von Colin M.L. Burnett, CC BY-SA 3.0
- Brett (`board-brown.png`) und Sounds (`extension/sounds/`): aus [lila](https://github.com/lichess-org/lila), AGPLv3+
