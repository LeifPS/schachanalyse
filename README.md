# Afterchess

Für die Zeit nach der Partie: Schachpartien analysieren, Fehler verstehen und besser werden – mit Stockfish 19 direkt im Browser.
(Repo und Worker heißen weiter `schachanalyse`, damit die Adresse gleich bleibt.)

- Partien von chess.com (Benutzername), als PGN oder auf einem freien Brett
- Jeder Zug bekommt einen Kreis: **SSS** brillant, **SS** einziger guter Zug, **S** bester Zug, **A–F** von exzellent bis Patzer, dazu Buchzug und Verpasst
- Genauigkeit, geschätzte Spielstärke (Elo), Bewertungskurve, Engine-Varianten, Phasen
- Statistiken über viele Partien eines chess.com-Spielers

## Technik

- Cloudflare Worker (`src/worker.js`) liefert `public/` aus, setzt COOP/COEP für Multi-Thread-Stockfish,
  setzt den ~99 MB großen Stockfish aus 20-MB-Teilen zusammen und leitet die chess.com-API weiter.
- App-Quellcode in `src/app/`, gebaut mit `npm run build` nach `public/app.js`.
  - `main.js` setzt nur zusammen. `core/` enthält Zustand, Engine-Steuerung, Navigation (`#/start`, `#/training` …), Darstellung und den eigenen chess.com-Namen; `review/` die Analyse-Ansicht (Brett, Panel, Steuerung, Analyse); `pages/` Startseite (persönliches Cockpit), „Partie analysieren“ und Einstellungen.
- Engine: [Stockfish.js 19](https://github.com/nmrugg/stockfish.js) (GPL-3.0), Brett: chessground (GPL-3.0),
  Regeln: chess.js (BSD-2), Eröffnungen: lichess-org/chess-openings (CC0).
- Figurensets aus lichess-org/lila (`public/pieces/`): Staunty, Gioco, Maestro, Cardinal (sadsnake1, CC BY-NC-SA 4.0),
  Caliente (avi, CC BY-NC-SA 4.0), California (Jerry S., CC BY-NC-SA 4.0), Chessnut (Alexis Luengas, Apache 2.0),
  Klassisch/cburnett (Colin M. L. Burnett, GPL 2+). Nur für nicht kommerzielle Nutzung.
- Flaggen: flag-icons (Panayiotis Lipiridis, MIT).
- App-Symbol/Favicon: goldene Dame, abgeleitet von „Staunty“ (sadsnake1, CC BY-NC-SA 4.0).

Tests: `npm test` (Node, ohne Browser).

Deploy: `npx wrangler deploy` (bzw. automatisch über Cloudflare Workers Builds).

## Entwicklung

Node.js ab 22.15. Alle gebauten Dateien liegen in `public/` im Repo, für normale Änderungen am App-Code reicht:

```sh
npm ci
npm run build     # bündelt src/app nach public/app.js und baut style.css
npm test          # Tests (node:test), u. a. Zugbewertung und Prüfung der Daten in public/
npm run dev       # lokal mit wrangler
```

Externe Quellen (Engine, Figuren, Eröffnungen, Aufgaben) neu holen und alles daraus bauen:

```sh
npm run sources                 # lädt nach .sources/: Stockfish 19.0.1 (npm), Figuren (lichess-org/lila), Eröffnungen (lichess-org/chess-openings)
npm run build:all               # Engine teilen, Figuren, Flaggen, openings.json, lines.json
npm run sources -- --puzzles    # zusätzlich Lichess-Aufgaben-Datenbank (ca. 300 MB)
npm run gen:puzzles             # public/puzzles.json: 100 Aufgaben je Lernpfad-Thema
```

Die Pfade lassen sich mit `SOURCES_DIR`, `SF_DIR`, `LILA_PIECES` und `OPEN_DIR` überschreiben.
GitHub Actions (`.github/workflows/ci.yml`) führt bei jedem Push und Pull Request Tests und Build aus.

## Lernfunktionen

- **Heute**: persönlicher Tagesplan aus chess.com-Wertung, eigenen Fehlern und Repertoire: Fehler wiederholen, Taktik zur größten Schwäche, eine Eröffnungslinie, eine Herausforderung. Die Schwierigkeit folgt einer eigenen Trainings-Wertung. Logik in `src/app/training/` (Profil-Schnittstelle in `profile.js`, austauschbar über `setProfileSource`), Tests mit `npm test`.
- **Training**: eigene Fehler als Aufgaben, Wiederholung nach 1, 3, 7, 21, 60 Tagen (lokal im Browser).
- **Lernpfad**: Taktikaufgaben nach Themen aus der Lichess-Aufgaben-Datenbank (CC0, `public/puzzles.json`).
- **Spielerprofil** (`src/app/profile/`): lädt alle chess.com-Partien eines Spielers (Monatsarchive, abgeschlossene Monate bleiben im Browser gespeichert) und rechnet daraus Wertungsverläufe je Modus, Eröffnungsrepertoire mit Varianten und Leistung, Fehlermotive aus den eigenen Stockfish-Analysen, Zeitnot, Tageszeit, Tilt, Stärken und Schwächen. `trainingFocus(profil)` liefert die Schwerpunkte fürs Training; jede Neuberechnung löst das Ereignis `afterchess:profile` aus, „üben“ löst `afterchess:train` aus.
- **Fortschritt**: Spielstärke-Verlauf, Wochenbericht, Eröffnungs-Bericht.
- **Insights** (`src/app/insights/`, Adresse `#/insights`): sechs Kategorien (Eröffnung, Taktik, Endspiel, Vorteil verwerten, Verteidigung, Zeitmanagement) als Perzentil „besser als X % deiner Wertungsgruppe“, wahlweise gegen das Ziel +200/+400, mit Trend, Beispielen aus den eigenen Partien und einem Wochenplan. Die Vergleichswerte (`public/insights/benchmarks.json`) erzeugt `npm run gen:benchmarks` aus der Lichess-Datenbank (nur Partien mit Computeranalyse, je Zeitklasse und 100er-Wertungsband); App und Skript rechnen mit derselben Datei `metrics.js`. Die Kurzfassung liegt für andere Bereiche in `localStorage` unter `insightsFocus` (Ereignis `afterchess:insights`).
- **Erklärungen mit Haiku**: Worker-Route `/api/explain`. Der Schlüssel liegt als Secret `API_KEY` im Worker.
  Eine Durable Object (`CostBrake`) zählt die geschätzten Kosten mit und sperrt ab `BUDGET_USD` (Standard 0,05 US-Dollar, in `wrangler.jsonc`).
  Zum Zurücksetzen oder Erhöhen `BUDGET_USD` anheben und neu deployen.

## Konten und Geräte-Abgleich

Ohne Anmeldung läuft alles wie bisher im **Gastmodus**: Daten bleiben nur im Browser (localStorage/IndexedDB).
Mit Konto (Name + Passwort, optional mit chess.com-Name verknüpft) werden Training, Lernpfad, Eröffnungen,
zuletzt analysierte Partien, Fehler-Merkmale je Partie, bezahlte Haiku-Erklärungen und Einstellungen
über den Worker auf alle Geräte verteilt. Engine-Bewertungen bleiben lokal (groß, jederzeit neu berechenbar).

- Server: `src/accounts.js` (Routen `/api/account/*`, `/api/sync`), Tabellen in `src/schema.js`, Speicher: Cloudflare D1.
- App: `src/app/sync.js` (Konto-Dialog, Abgleich). Welche Daten abgeglichen werden und wie zwei Stände
  zusammengeführt werden, steht in `src/sync-merge.js` (von Worker und App gemeinsam genutzt).
- Abgleich: Jede Änderung wird vorgemerkt und nach wenigen Sekunden hochgeladen; beim Öffnen, beim Zurückkehren
  in den Tab und alle 5 Minuten werden neue Daten abgeholt. Fortschritt (Training, Eröffnungen, Lernpfad,
  „Zuletzt analysiert“) wird zusammengeführt statt überschrieben, alles andere gilt „neuester Stand gewinnt“.
  Gast-Daten werden bei der ersten Anmeldung ins Konto übernommen.
- chess.com-Bestätigung: Die App zeigt einen Code (`afterchess-xxxxxx`), der kurz im chess.com-Profil unter „Ort“
  stehen muss. Der Worker prüft das über die öffentliche chess.com-API.
- Sicherheit: Passwörter mit PBKDF2-SHA256 (100 000 Runden), Sitzungs-Token nur als Hash gespeichert (180 Tage gültig),
  Bremse nach 10 Fehlversuchen je Name (15 Minuten) und 10 neuen Konten je IP und Stunde. Keine E-Mail, daher keine
  Passwort-Wiederherstellung. Konto löschen entfernt alle Server-Daten.

**Einrichten (einmalig):**

1. `npx wrangler d1 create afterchess` (oder im Cloudflare-Dashboard unter Storage & Databases → D1 → Create).
2. In `wrangler.jsonc` den vorbereiteten `d1_databases`-Block einkommentieren und die ausgegebene `database_id` eintragen.
3. Deployen. Die Tabellen werden beim ersten Aufruf automatisch angelegt.

Solange das Binding `DB` fehlt, ist der Konto-Knopf ausgeblendet und die App läuft im Gastmodus.

Tests: `npm test` (Node 22+, nutzt `node:sqlite` als D1-Ersatz).

## Erfolge und Push-Erinnerungen

Seite **Erfolge** (`#/erfolge`, Code in `src/app/rewards/`): XP für alles, was in der App geübt wird, Level mit Rängen,
Tagesziel mit Serie und Serien-Schutz, sechs Fähigkeiten, Abzeichen in vier Stufen, Aktivitäts-Kalender,
Wochenvergleich, Jahresrückblick zum Durchtippen und Teilen-Karten als PNG. Läuft ohne Server; mit Konto wird der
Stand über `ls:rewards` abgeglichen.

**Push-Erinnerungen einrichten (einmalig, braucht die D1-Datenbank von oben):**

1. `node scripts/gen-vapid.mjs` ausführen.
2. `VAPID_PUBLIC` in `wrangler.jsonc` unter `"vars"` eintragen, den privaten Schlüssel mit `npx wrangler secret put VAPID_PRIVATE` hinterlegen
   (optional `VAPID_SUBJECT`, z. B. `mailto:du@example.com`).
3. In `wrangler.jsonc` die Zeile `"triggers": { "crons": ["0 * * * *"] }` einkommentieren und deployen.

Danach erscheint auf der Erfolge-Seite die Einstellung „Erinnerungen“: tägliche Erinnerung zur gewählten Stunde, wenn
das Tagesziel noch offen ist, und Meldung neuer chess.com-Partien (stündlich geprüft). Server: `src/push.js`
(Routen `/api/push/*`, Cron), Verschlüsselung ohne Bibliothek in `src/webpush.js`, Service Worker `public/sw.js`.
Auf dem iPhone funktioniert Push nur, wenn die App zum Home-Bildschirm hinzugefügt wurde.
