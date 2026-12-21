// Endspiel-Tablebase (Syzygy, bis 7 Steine) über die Lichess-Tablebase-API.
// Erst über den eigenen Worker (/api/tb, mit Kanten-Cache), sonst direkt.
//
//   probe(fen)    -> { category, dtz, dtm, checkmate, stalemate, insufficient, moves: [...] } | null
//   bestMove(fen) -> uci des besten Zugs laut Tablebase | null
// category aus Sicht der Seite am Zug: win, cursed-win, maybe-win, draw, maybe-loss, blessed-loss, loss, unknown.
// moves[].category ist (wie bei Lichess) aus Sicht des Gegners nach dem Zug; dazu wdl aus Sicht des Ziehenden.

export const MAX_PIECES = 7;
const DIRECT = 'https://tablebase.lichess.ovh/standard';

let fetcher = (url, init) => fetch(url, init);
export function setFetcher(fn) { fetcher = fn; cache.clear(); }

export function pieceCount(fen) {
  return (String(fen).split(' ')[0].match(/[pnbrqk]/gi) || []).length;
}
export const inRange = fen => pieceCount(fen) <= MAX_PIECES;

const cache = new Map();
export async function probe(fen) {
  if (!fen || !inRange(fen)) return null;
  const f = String(fen).trim().split(/\s+/).slice(0, 4).join(' ') + ' 0 1';
  if (cache.has(f)) return cache.get(f);
  const p = (async () => {
    const q = `?fen=${encodeURIComponent(f.replace(/ /g, '_'))}`;
    for (const base of ['/api/tb', DIRECT]) {
      try {
        const r = await fetcher(base + q);
        if (r.ok) return normalize(await r.json());
      } catch { /* nächste Quelle */ }
    }
    return null;
  })();
  cache.set(f, p);
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  const res = await p;
  if (!res) cache.delete(f); // Fehler nicht merken
  return res;
}

// Kategorie des Gegners nach dem Zug -> Ergebnis für den Ziehenden
const FLIP = {
  win: 'loss', 'syzygy-win': 'loss', 'maybe-win': 'maybe-loss', 'cursed-win': 'blessed-loss',
  draw: 'draw', 'blessed-loss': 'cursed-win', 'maybe-loss': 'maybe-win', 'syzygy-loss': 'win', loss: 'win', unknown: 'unknown',
};
const RANK = { win: 6, 'maybe-win': 5, 'cursed-win': 4, draw: 3, unknown: 3, 'blessed-loss': 2, 'maybe-loss': 1, loss: 0 };
const norm = c => (c === 'syzygy-win' ? 'win' : c === 'syzygy-loss' ? 'loss' : c || 'unknown');

export function normalize(j) {
  if (!j || typeof j !== 'object') return null;
  const moves = (j.moves || []).map(m => ({
    uci: m.uci, san: m.san, category: norm(m.category), wdl: norm(FLIP[m.category] || 'unknown'),
    dtz: m.dtz ?? null, dtm: m.dtm ?? null, zeroing: !!m.zeroing, checkmate: !!m.checkmate, stalemate: !!m.stalemate,
  }));
  moves.sort(compareMoves);
  return {
    category: norm(j.category), dtz: j.dtz ?? null, dtm: j.dtm ?? null,
    checkmate: !!j.checkmate, stalemate: !!j.stalemate, insufficient: !!j.insufficient_material,
    moves,
  };
}

// Bester Zug zuerst: besseres Ergebnis; beim Gewinnen schnell (Matt, dann kurze DTM/DTZ, Schlagen/Bauernzug),
// beim Verlieren möglichst lange
export function compareMoves(a, b) {
  const ra = RANK[a.wdl] ?? 3, rb = RANK[b.wdl] ?? 3;
  if (ra !== rb) return rb - ra;
  if (a.checkmate !== b.checkmate) return a.checkmate ? -1 : 1;
  const d = x => Math.abs(x.dtm ?? x.dtz ?? 0);
  if (ra >= 4) { if (d(a) !== d(b)) return d(a) - d(b); return (b.zeroing ? 1 : 0) - (a.zeroing ? 1 : 0); }
  if (ra <= 2) return d(b) - d(a);
  return 0;
}

export async function bestMove(fen) {
  const r = await probe(fen);
  return r?.moves?.[0]?.uci || null;
}

export const LABEL = {
  win: 'Gewinn', 'cursed-win': 'Gewinn, aber 50-Züge-Regel → Remis', 'maybe-win': 'Wahrscheinlich Gewinn',
  draw: 'Remis', 'blessed-loss': 'Verloren, aber 50-Züge-Regel rettet', 'maybe-loss': 'Wahrscheinlich verloren',
  loss: 'Verloren', unknown: 'Unbekannt',
};
export const TONE = { win: 'win', 'cursed-win': 'draw', 'maybe-win': 'win', draw: 'draw', 'blessed-loss': 'draw', 'maybe-loss': 'loss', loss: 'loss', unknown: 'draw' };

// Kurztext „Matt in 12“ / „DTZ 7“ für eine Zeile
export function distText(m) {
  if (m.checkmate) return 'Matt';
  if (m.stalemate) return 'Patt';
  if (m.dtm != null && m.dtm !== 0) return `Matt in ${Math.ceil(Math.abs(m.dtm) / 2)}`;
  if (m.dtz != null && m.dtz !== 0) return `DTZ ${Math.abs(m.dtz)}`;
  return '';
}
