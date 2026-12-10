# ♟️ Schach-Wächter für Android (Samsung & Co.)

Eine echte Android-App: Alle **5 Minuten**, die Instagram offen ist, schiebt sich eine
Schach-Taktikaufgabe über Instagram. Erst nach **zwei richtigen Lösungen** kommst du zurück.
Punktesystem und Aufgaben sind dieselben wie in der Chrome-Version (8.122 Lichess-Aufgaben,
Schwierigkeit passt sich an deinen Punktestand an).

## Installation (Samsung Galaxy, Android 8 oder neuer)

1. **`Schach-Waechter.apk`** aufs Handy laden (z. B. per Mail, Google Drive, USB oder direkt hier
   von GitHub im Handy-Browser).
2. In „Eigene Dateien“ / Downloads auf die APK tippen.
   - Fragt das Handy nach **„Unbekannte Apps installieren“** → für die App, mit der du die Datei
     öffnest (z. B. Eigene Dateien oder Chrome), **zulassen**.
   - Warnt **Play Protect** („unbekannte App“) → **Weitere Details → Trotzdem installieren**.
     Die Warnung kommt, weil die App nicht aus dem Play Store stammt.
   - Falls **Auto Blocker** (Samsung, Einstellungen → Sicherheit und Datenschutz → Auto Blocker)
     an ist, blockiert er Installationen außerhalb des Play Stores – kurz ausschalten.
3. App **Schach-Wächter** öffnen und den Anweisungen folgen:
   **Einstellungen → Eingabehilfe → Installierte Apps → Schach-Wächter → Ein.**
4. Ist der Schalter **grau** („Eingeschränkte Einstellung“)? Das ist ein Schutz von Android 13+
   für Apps, die nicht aus dem Play Store kommen:
   **Einstellungen → Apps → Schach-Wächter → ⋮ (oben rechts) → „Eingeschränkte Einstellungen zulassen“**,
   dann Schritt 3 wiederholen.

Fertig! In der App siehst du Punkte, Serie, Restzeit, kannst das Intervall (1–120 Min.) ändern,
den Wächter pausieren oder ohne Sperre trainieren.

### Tipp für Samsung: App nicht schlafen legen
Samsung beendet manchmal Hintergrund-Dienste. Falls die Aufgabe irgendwann nicht mehr kommt:
**Einstellungen → Akku → Hintergrundnutzungslimits → Apps, die nie in den Standby-Modus wechseln
→ Schach-Wächter hinzufügen.**

## Wie funktioniert die Erkennung?

Die App nutzt die **Eingabehilfe** (Bedienungshilfe-Schnittstelle) von Android, aber **nur**,
um zu erfahren, welche App gerade im Vordergrund ist. Sie liest keine Texte, Nachrichten oder
Bildschirminhalte und hat keine Internet-Berechtigung.

- Gezählt wird nur, solange Instagram (oder Instagram Lite) offen **und der Bildschirm an** ist.
- Nach Ablauf erscheint das Rätsel über Instagram. Mit „Zurück“ landest du auf dem Startbildschirm,
  nicht in Instagram. Öffnest du Instagram wieder, ist das Rätsel sofort wieder da.
- Fehler → Punkte weg, die richtige Figur wird blau markiert und du probierst weiter. Mit Fehler gelöste
  Aufgaben zählen nicht für die 2 nötigen Lösungen.
- Instagram im Handy-**Browser** wird nicht erkannt, nur die App.
- **Reels-Sperre** (in der App ein-/ausschaltbar, Standard: an): Tippst du unten in Instagram auf den
  **Reels-Button**, springt die App sofort zurück und zeigt „🚫 Reels sind gesperrt“.
  Hinweis: Gesperrt wird der Reels-Tab. Ein einzelnes Reel, das im Feed oder in einer Nachricht
  auftaucht, wird nicht erkannt.

## Selbst bauen

```bash
./build.sh      # braucht nur Java 17+, Python 3, curl und zip
```

Das Skript lädt die nötigen Bausteine von Maven Central (android-all von Robolectric zum
Kompilieren, `dx` für den Dex-Code, Googles `apksig` zum Signieren). Das Manifest wird von
`buildtools/axml.py` ins binäre Android-Format übersetzt. Ein Android-SDK ist nicht nötig.
Die Rätsel-Seiten werden aus `../extension/` übernommen.

Hinweis: Beim ersten Bauen wird ein eigener Signaturschlüssel (`schachwaechter.keystore`)
angelegt. Für Updates muss derselbe Schlüssel benutzt werden, sonst die App vorher deinstallieren.
