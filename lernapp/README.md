# 📚 Lern-App – dein automatischer Lernplan

Eine App für **Handy, iPad und PC**, die alle dieselben Daten haben – **komplett kostenlos**.

> **Kostenlos:** Ohne KI-Schlüssel kostet die App 0 €. Alles Wichtige funktioniert: Lernplan, Vertretungsplan mit
> Push-Nachricht, Mails mit Hausaufgaben-Erkennung, Goodnotes (neue Seiten), Karteikarten, iPad-Erinnerungen, Kalender.
> Den Stundenplan tippst du einmal in ein Raster ein (ca. 10 Minuten).
> **Optional** kannst du später einen Claude-API-Schlüssel eintragen (günstiges Modell, wenige Cent im Monat):
> dann kann die App Pläne aus Fotos einscannen, Handschrift in Goodnotes lesen und Mails/Karteikarten automatisch erstellen.

| Funktion | Kostenlos (ohne KI) | Mit KI (optional) |
|---|---|---|
| Stundenplan/Arbeitsplan | im Raster eintippen | Foto einscannen |
| Lernplan, Klausur-Countdown, Erinnerungen | ✅ | ✅ |
| Vertretungsplan + Push | ✅ Tabelle wird nach deiner Klasse/Kursen gefiltert | ✅ (hilft bei ungewöhnlichem Format) |
| IServ-Mails (bleiben ungelesen) | ✅ erkennt Hausaufgabe/Klausur, Fach, Datum → Übernehmen mit 1 Tipp | trägt automatisch ein |
| Goodnotes | ✅ erkennt neue Seiten pro Notizbuch → „Mathe: Notizen S. 41–43 wiederholen“ | liest die Themen aus der Handschrift |
| Karteikarten | ✅ selbst erstellen, Abfrage mit Wiederholung | zusätzlich automatisch aus Notizen |
| iPad-Erinnerungen, Kalender-Abo | ✅ | ✅ |

Die App:

- nimmt deinen **Stundenplan + Arbeits-/Schichtplan** auf (eintippen, mit KI auch einscannen),
- erstellt daraus einen **Lernplan** (normal 30–60 Min./Tag, vor Klausuren mehr) in deinen freien Zeiten,
- liest dein **IServ-Postfach**, ohne dass Mails als gelesen markiert werden, und trägt Hausaufgaben, Klausuren und Termine automatisch ein,
- prüft den **IServ-Vertretungsplan** und schickt dir bei Änderungen eine **Push-Nachricht**,
- liest dein **Goodnotes-Backup** und erkennt, welche Themen im Unterricht dran waren,
- überträgt Hausaufgaben in die **iPad-Erinnerungen** (per Kurzbefehl),
- hat **Klausur-Countdowns** und **Karteikarten** (aus deinen Notizen erstellt, Wiederholung in wachsenden Abständen),
- Extras: Lernplan als **Kalender-Abo**, Erinnerung um 15 Uhr („Dein Plan für heute“) und um 19 Uhr („Hausaufgaben für morgen“), Text einfügen (z. B. Nachricht vom Lehrer) → KI trägt ein.

```
 Handy ─┐                         ┌─ IServ (E-Mail + Vertretungsplan)
 iPad  ─┼──(Tailscale, HTTPS)──► Raspberry Pi ─┼─ Goodnotes-Backup (Google Drive/OneDrive)
 PC    ─┘                         └─ Claude-API (KI)
```

Der Raspberry Pi läuft rund um die Uhr, speichert alles und prüft im Hintergrund.

---

## 1. Raspberry Pi vorbereiten

Raspberry Pi OS (64-bit) installieren, dann im Terminal:

```bash
# Node.js 22 installieren
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git

# App holen
git clone https://github.com/BenjaminSven/Franz-Kafka.git
cp -r Franz-Kafka/lernapp ~/lernapp
cd ~/lernapp
npm install

# Einstellungen
cp .env.example .env
nano .env        # APP_PASSWORD eintragen (Rest später)
npm start        # Test: http://<IP-des-Pi>:3000 im Browser öffnen
```

**Optional – KI:** Nur wenn du willst: auf [platform.claude.com](https://platform.claude.com) anmelden → *API Keys* →
Schlüssel erstellen und in `.env` bei `ANTHROPIC_API_KEY` eintragen. Die App nutzt dann das günstigste Modell
(Claude Haiku 5.5): geschätzt 20–30 Cent im Monat. Dafür musst du Guthaben aufladen (z. B. 5 €) – setz in der Console
am besten ein Limit. Ohne Schlüssel bleibt alles kostenlos.

**Automatisch starten** (läuft dann auch nach Neustart):

```bash
sudo cp deploy/lernapp.service /etc/systemd/system/
sudo systemctl enable --now lernapp
journalctl -u lernapp -f     # Protokoll ansehen
```

## 2. Von überall erreichbar machen (Handy, iPad, PC) – mit Tailscale

Push-Nachrichten und „App installieren“ auf dem iPhone/iPad funktionieren nur über **HTTPS**.
Am einfachsten und sichersten mit [Tailscale](https://tailscale.com) (kostenlos): Die App ist dann nur für **deine** Geräte erreichbar, auch unterwegs.

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale serve --bg 3000
```

Tailscale zeigt dir eine Adresse wie `https://raspberrypi.tail1234.ts.net`. Installiere die Tailscale-App auf **Handy, iPad und PC**
(mit demselben Konto anmelden) – dann öffnest du die Lern-App überall unter dieser Adresse.

## 3. App installieren und Benachrichtigungen einschalten

- **iPhone/iPad:** Adresse in Safari öffnen → Teilen-Symbol → **„Zum Home-Bildschirm“**. App vom Home-Bildschirm öffnen,
  anmelden → *Mehr* → **„Auf diesem Gerät aktivieren“** (Benachrichtigungen).
- **Android:** In Chrome öffnen → Menü → **„App installieren“** → *Mehr* → Benachrichtigungen aktivieren.
- **PC:** In Chrome/Edge öffnen → Installieren-Symbol in der Adressleiste → Benachrichtigungen aktivieren.

Danach: *Mehr* → **Stundenplan eintippen** (einmal die Zeiten eurer Schulstunden einstellen, dann pro Tag die Fächer)
und **Arbeitszeiten eintragen** (feste Schichten pro Wochentag oder einzelne Schichten mit Datum).
Mit KI-Schlüssel kannst du stattdessen beides einscannen.

## 4. IServ verbinden (E-Mails + Vertretungsplan)

In `.env` eintragen:

```
ISERV_HOST=deine-schule.de        # die Adresse, mit der du IServ öffnest (ohne https://)
ISERV_USER=vorname.nachname
ISERV_PASSWORD=dein-iserv-passwort
```

**E-Mails:** Die App liest neue Mails alle 5 Minuten über IMAP. Das Postfach wird **schreibgeschützt** geöffnet und
Mails werden mit `BODY.PEEK` geladen – sie bleiben **ungelesen**, deine Benachrichtigung auf dem Handy bleibt also.
Beim ersten Start werden die Mails der letzten 7 Tage angesehen. Kostenlos erkennt die App Wörter wie „Hausaufgabe“,
„bis Dienstag“, „Klausur am 12.1.“ und das Fach; du bekommst eine Push-Nachricht und übernimmst den Vorschlag
unter *Aufgaben* mit einem Tipp (oder „Nichts zu tun“).

**Vertretungsplan:** Jede Schule hat ihn an einer anderen Stelle. So findest du die Adresse:
1. IServ am PC im Browser öffnen → Vertretungsplan öffnen.
2. Rechtsklick auf den Plan → *Frame in neuem Tab öffnen* (oder die Adresse aus der Adressleiste kopieren).
3. Die Adresse ab `/iserv/…` in `.env` bei `VERTRETUNG_URLS` eintragen (mehrere Seiten, z. B. heute und morgen, mit Komma trennen).
4. Bei `KLASSE` deine Stufe eintragen (z. B. `S3`) und optional bei `KURSE` deine Kurse, so wie sie in der Fach-Spalte stehen
   (z. B. `ma1, de2, bio3`) – dann bekommst du nur Meldungen für deine Kurse.

Der Plan wird **ohne KI** ausgelesen (Untis-Tabellen, wie sie die meisten IServ-Schulen nutzen). Erkennt die App das
Format nicht, steht das im *Protokoll*.

> Falls es nicht klappt: Schick mir einen Screenshot vom Vertretungsplan (ohne Namen), dann passe ich das genau an.

Danach `sudo systemctl restart lernapp`. Unter *Mehr → Verbindungen* siehst du, was verbunden ist, und unter *Protokoll* eventuelle Fehler.

## 5. Goodnotes-Notizen

1. **Goodnotes auf dem iPad:** Einstellungen → **Backup** → *Automatisches Backup* an → Cloud **Google Drive** (oder OneDrive/Dropbox) → Format **PDF**.
2. **Auf dem Pi** das Backup herunterladen mit [rclone](https://rclone.org):
   ```bash
   sudo apt install -y rclone
   rclone config                   # neue Verbindung "gdrive" zu Google Drive anlegen (Anleitung folgt im Programm)
   mkdir -p ~/goodnotes-backup
   rclone sync "gdrive:GoodNotes" ~/goodnotes-backup     # Ordnernamen ggf. anpassen
   crontab -e                      # Zeile einfügen, um alle 15 Minuten zu synchronisieren:
   */15 * * * * rclone sync "gdrive:GoodNotes" /home/pi/goodnotes-backup
   ```
3. In `.env`: `GOODNOTES_DIR=/home/pi/goodnotes-backup`

Die App schaut alle 30 Minuten nach geänderten Notizbüchern.
- **Kostenlos:** Sie merkt, welche Seiten neu sind, und erkennt das Fach am Namen des Notizbuchs (nenn sie z. B. „Mathe“, „Bio“,
  „Deutsch“). Im Lernplan steht dann z. B. „Mathematik: heutigen Unterricht wiederholen – Notizen S. 41–43“.
  Beim allerersten Durchlauf merkt sie sich nur den Stand.
- **Mit KI:** Die neuen Seiten (höchstens 8 pro Durchlauf) werden gelesen und die Themen erkannt („Kettenregel“),
  daraus kannst du Karteikarten erstellen lassen.

## 6. Hausaufgaben in die iPad-Erinnerungen

In der App unter *Mehr → iPad-Erinnerungen* steht deine persönliche Adresse. Auf dem iPad in der App **Kurzbefehle**:

1. Neuer Kurzbefehl „Hausaufgaben holen“.
2. Aktion **URL** → deine Adresse einfügen (die mit `&mark=1` am Ende).
3. Aktion **Inhalte von URL abrufen**.
4. Aktion **Wörterbuchwert abrufen** → Wert für `items`.
5. Aktion **Wiederholen mit jedem Objekt**, darin:
   - **Wörterbuchwert abrufen** → `title` von *Wiederholungsobjekt*
   - **Wörterbuchwert abrufen** → `due` von *Wiederholungsobjekt* → **Daten aus Eingabe abrufen**
   - **Erinnerung hinzufügen**: Titel = *title*, Liste = „Hausaufgaben“, Fällig = *Datum*
6. Unter **Automation** → *Neue Automation* → *Tageszeit* (z. B. 14:00 und 19:00, täglich) → *Sofort ausführen* → Kurzbefehl „Hausaufgaben holen“.

Jede Hausaufgabe wird nur einmal übertragen (`mark=1`). Abhaken in den Erinnerungen und in der App ist getrennt.

## 7. Lernplan im Kalender (optional)

Die `webcal://…`-Adresse aus *Mehr* auf iPhone/iPad antippen → *Abonnieren*. Am PC in Outlook/Google Kalender
„Kalender aus URL hinzufügen“. So siehst du Lerneinheiten und Klausuren direkt im Kalender.

---

## Wie der Lernplan entsteht

- **Freie Zeit** = ab Schulende + 30 Min. Pause (frühestens 14:00, am Wochenende ab 10:00) bis 21:00, ohne Arbeitsschichten (15 Min. vorher, 30 Min. danach frei).
- **Hausaufgaben** werden 1–3 Tage vor der Abgabe an dem Tag mit dem meisten Platz eingeplant (zählen nicht zur Lernzeit).
- **Klausuren:** in den 7 Tagen davor täglich 1 Einheit, 3–4 Tage vorher 2, die letzten 2 Tage 3 Einheiten (je 25 Min.), Themen abwechselnd.
- **Wiederholen:** heutigen Unterricht nacharbeiten bzw. für morgen vorbereiten, bis mindestens 30 Min. erreicht sind.
- **Karteikarten:** 10 Min. täglich, wenn Karten vorhanden sind.
- Normal höchstens **60 Min.** Lernen, an Tagen vor Klausuren bis **90 Min.** – alles unter *Mehr → Lernzeit* änderbar.

## Kosten

| | Kosten |
|---|---|
| App, Raspberry Pi (hast du), Tailscale, rclone, Push-Nachrichten | 0 € |
| Strom für den Raspberry Pi | ca. 1 € im Monat |
| KI (optional, Claude Haiku 5.5) | geschätzt 20–30 Cent im Monat, nur mit eigenem Schlüssel |

## Datenschutz

Alle Daten liegen auf deinem Raspberry Pi (`data/db.json`). Ohne KI verlässt nichts deinen Pi (außer zu IServ und Google Drive).
Mit KI bekommt die Claude-API nur das, was ausgewertet werden muss (Scan, E-Mail-Text, neue Notizseiten, Vertretungsplan-Text). Zugangsdaten stehen nur in der `.env` auf dem Pi.

## Für Entwickler

```bash
npm install
APP_PASSWORD=testtest123 npm start      # http://localhost:3000
npm run check                            # Syntaxprüfung
```

Aufbau: `server/` (Express-API, Planer, IMAP, IServ, Goodnotes, Push, KI) · `public/` (Web-App ohne Build-Schritt, PWA mit Service Worker).
