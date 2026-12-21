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
- Engine: [Stockfish.js 19](https://github.com/nmrugg/stockfish.js) (GPL-3.0), Brett: chessground (GPL-3.0),
  Regeln: chess.js (BSD-2), Eröffnungen: lichess-org/chess-openings (CC0).
- Figurensets aus lichess-org/lila (`public/pieces/`): Staunty, Gioco, Maestro, Cardinal (sadsnake1, CC BY-NC-SA 4.0),
  Caliente (avi, CC BY-NC-SA 4.0), California (Jerry S., CC BY-NC-SA 4.0), Chessnut (Alexis Luengas, Apache 2.0),
  Klassisch/cburnett (Colin M. L. Burnett, GPL 2+). Nur für nicht kommerzielle Nutzung.
- Flaggen: flag-icons (Panayiotis Lipiridis, MIT).
- App-Symbol/Favicon: goldene Dame, abgeleitet von „Staunty“ (sadsnake1, CC BY-NC-SA 4.0).

Deploy: `npx wrangler deploy` (bzw. automatisch über Cloudflare Workers Builds).

## Lernfunktionen

- **Heute**: persönlicher Tagesplan aus chess.com-Wertung, eigenen Fehlern und Repertoire: Fehler wiederholen, Taktik zur größten Schwäche, eine Eröffnungslinie, eine Herausforderung. Die Schwierigkeit folgt einer eigenen Trainings-Wertung. Logik in `src/app/training/` (Profil-Schnittstelle in `profile.js`, austauschbar über `setProfileSource`), Tests mit `npm test`.
- **Training**: eigene Fehler als Aufgaben, Wiederholung nach 1, 3, 7, 21, 60 Tagen (lokal im Browser).
- **Lernpfad**: Taktikaufgaben nach Themen aus der Lichess-Aufgaben-Datenbank (CC0, `public/puzzles.json`).
- **Fortschritt**: Spielstärke-Verlauf, Wochenbericht, Eröffnungs-Bericht.
- **Erklärungen mit Haiku**: Worker-Route `/api/explain`. Der Schlüssel liegt als Secret `API_KEY` im Worker.
  Eine Durable Object (`CostBrake`) zählt die geschätzten Kosten mit und sperrt ab `BUDGET_USD` (Standard 0,05 US-Dollar, in `wrangler.jsonc`).
  Zum Zurücksetzen oder Erhöhen `BUDGET_USD` anheben und neu deployen.
