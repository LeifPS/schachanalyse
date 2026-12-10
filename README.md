# Schachanalyse

Schachpartien analysieren wie bei chess.com – mit Stockfish 19 direkt im Browser.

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

Deploy: `npx wrangler deploy` (bzw. automatisch über Cloudflare Workers Builds).
