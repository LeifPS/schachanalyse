// Brücke zum Eröffnungs-Explorer (Paket „Explorer & Tablebase“).
// Liefert für eine Stellung, was Spieler deiner Stärke dort spielen und wie es ausgeht.
// Solange der Explorer fehlt oder eine Stellung nicht kennt, springt ein Ersatz ein:
// die Eröffnungsbibliothek (lines.json) als Häufigkeit und deine eigenen Partien
// als echte menschliche Antworten auf deinem Niveau.
import { Chess } from 'chess.js';
import { posKey, positionStats } from './model.js';

let realQuery = null;
let realBand = null;
// Der Explorer meldet sich hier an: setExplorer({ query, bandFor })
export function setExplorer(x) { realQuery = x?.query || null; realBand = x?.bandFor || null; }
export const hasExplorer = () => !!realQuery;

let linesIdx = null;
async function linesIndex() {
  if (linesIdx) return linesIdx;
  linesIdx = (async () => {
    const m = new Map();
    let ls = [];
    try { ls = await (await fetch('lines.json')).json(); } catch { return m; }
    for (const l of ls) {
      const c = new Chess();
      for (const san of String(l[2] || '').split(' ')) {
        const k = posKey(c.fen());
        let mv; try { mv = c.move(san); } catch { break; }
        const e = m.get(k) || new Map();
        const s = e.get(mv.san) || { san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), games: 0 };
        s.games++; e.set(mv.san, s); m.set(k, e);
      }
    }
    return m;
  })();
  return linesIdx;
}

// Eigene Partien als Mini-Buch (beide Farben), Ergebnis in Weiß/Remis/Schwarz umgerechnet
let ownIdx = null, ownSrc = null;
export function setOwnGames(games) {
  if (games === ownSrc) return;
  ownSrc = games;
  ownIdx = new Map();
  for (const side of ['w', 'b']) {
    for (const [k, node] of positionStats(games, side, 24)) {
      const e = ownIdx.get(k) || new Map();
      for (const [san, s] of node.moves) {
        const x = e.get(san) || { san, uci: s.uci, games: 0, white: 0, draws: 0, black: 0 };
        x.games += s.n;
        // s.pts aus Sicht von `side`; Remis lassen sich nicht trennen, grob als halbe Punkte zählen
        const myWins = s.pts, myRest = s.n - s.pts;
        if (side === 'w') { x.white += myWins; x.black += myRest; } else { x.black += myWins; x.white += myRest; }
        e.set(san, x);
      }
      ownIdx.set(k, e);
    }
  }
}

export function bandFor(rating) {
  if (realBand) try { return realBand(rating); } catch {}
  return rating || null;
}

/**
 * Was wird hier gespielt? { total, moves:[{ san, uci, games, white, draws, black, share }], source } oder null.
 * source: 'explorer' (echte Datenbank), 'mine' (deine Partien), 'book' (Eröffnungsbibliothek)
 */
export async function query(fen, band) {
  if (realQuery) {
    try {
      const r = await realQuery(fen, band);
      if (r?.moves?.length) return { ...r, source: 'explorer' };
    } catch {}
  }
  const k = posKey(fen);
  const own = ownIdx?.get(k);
  if (own?.size) {
    const moves = [...own.values()].map(m => ({ ...m })).sort((a, b) => b.games - a.games);
    const total = moves.reduce((a, m) => a + m.games, 0);
    moves.forEach(m => { m.share = m.games / total; });
    return { total, moves, source: 'mine' };
  }
  const idx = await linesIndex();
  const e = idx.get(k);
  if (!e?.size) return null;
  const moves = [...e.values()].map(m => ({ ...m, white: 0, draws: 0, black: 0 })).sort((a, b) => b.games - a.games);
  const total = moves.reduce((a, m) => a + m.games, 0);
  moves.forEach(m => { m.share = m.games / total; });
  return { total, moves, source: 'book' };
}

// Namen der Eröffnung an einer Stellung (aus openings.json, erste drei FEN-Felder)
export function openingName(openings, fen) {
  if (!openings) return null;
  return openings[String(fen).split(' ').slice(0, 3).join(' ')] || null;
}
