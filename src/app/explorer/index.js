// Eröffnungs-Explorer: Was spielen Menschen in dieser Stellung, wie oft, mit welchem Ergebnis?
// Datenquelle: eigenes Buch aus der Lichess-Datenbank (public/book/, scripts/gen-book.mjs),
// je Wertungsband. Optional live über den Worker (/api/explorer), wenn dort ein
// Lichess-Token hinterlegt ist – dann auch für Stellungen jenseits des Buchs und „Meister“.
//
// Öffentliche Schnittstelle (auch für die Repertoire-Werkstatt):
//   query(fen, band, opts) -> { total, white, draws, black, moves: [{ uci, san, white, draws, black, games, share }] } | null
//   band: Wertung ≥ 100 (chess.com, oder opts.source = 'lichess'), Band-Index 0…4, null/'all' = alle
import { Chess } from 'chess.js';
import { bookKey, posHash, BANDS, bandFor, SHARDS } from './key.js';

export { BANDS, bandFor, bookKey };

let metaP = null;
const shardCache = new Map(); // shard -> Promise<object>
const MAX_SHARDS = 256;

// fetch ist austauschbar (Tests in Node)
let fetcher = (url, init) => fetch(url, init);
export function setFetcher(fn) { fetcher = fn; shardCache.clear(); metaP = null; }

export function meta() {
  if (!metaP) metaP = fetcher('/book/meta.json').then(r => (r.ok ? r.json() : null)).catch(() => null);
  return metaP;
}

function loadShard(n) {
  let p = shardCache.get(n);
  if (p) { shardCache.delete(n); shardCache.set(n, p); return p; } // LRU: nach hinten
  p = fetcher(`/book/${n}.json`).then(r => (r.ok ? r.json() : {})).catch(() => { shardCache.delete(n); return {}; });
  shardCache.set(n, p);
  if (shardCache.size > MAX_SHARDS) shardCache.delete(shardCache.keys().next().value);
  return p;
}

// Rohdaten: [[uci, w0,d0,l0, …], …] oder null
export async function raw(fen) {
  const { id, shard } = posHash(bookKey(fen));
  const m = await meta();
  if (m && m.shards && m.shards !== SHARDS) return null; // Buch passt nicht zur App-Version
  const s = await loadShard(shard);
  return s[id] || null;
}

// Welche Bänder zählen? null = alle
export function bandsFor(band, opts = {}) {
  if (band == null || band === 'all') return null;
  if (Array.isArray(band)) return band;
  const n = +band;
  if (!Number.isFinite(n)) return null;
  if (n >= 100) {
    const b = bandFor(n, opts.source || 'chesscom');
    // Mit Nachbarband, wenn gewünscht (mehr Partien, ähnliches Niveau)
    return opts.wide ? [b - 1, b, b + 1].filter(x => x >= 0 && x < BANDS.length) : [b];
  }
  return n >= 0 && n < BANDS.length ? [n] : null;
}

// Rohdaten zusammenfassen (rein, testbar)
export function summarize(rows, fen, bands = null) {
  if (!rows) return null;
  const use = bands || BANDS.map(b => b.id);
  let chess = null;
  const sanOf = uci => {
    try { chess ||= new Chess(fen); const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); chess.undo(); return m.san; } catch { return uci; }
  };
  const moves = [];
  let W = 0, D = 0, L = 0;
  for (const r of rows) {
    let w = 0, d = 0, l = 0;
    for (const b of use) { w += r[1 + b * 3] || 0; d += r[2 + b * 3] || 0; l += r[3 + b * 3] || 0; }
    const games = w + d + l;
    if (!games) continue;
    moves.push({ uci: r[0], san: sanOf(r[0]), white: w, draws: d, black: l, games });
    W += w; D += d; L += l;
  }
  const total = W + D + L;
  if (!total) return null;
  moves.sort((a, b) => b.games - a.games);
  for (const m of moves) m.share = m.games / total;
  return { total, white: W, draws: D, black: L, moves };
}

export async function query(fen, band = null, opts = {}) {
  const rows = await raw(fen);
  const res = summarize(rows, fen, bandsFor(band, opts));
  if (res || !opts.live) return res;
  return liveQuery(fen, band, opts);
}

// Alle Bänder auf einmal (für die Band-Vergleichsansicht): [{ band, total, white, draws, black, moves }]
export async function queryAllBands(fen) {
  const rows = await raw(fen);
  if (!rows) return null;
  return BANDS.map(b => ({ band: b, ...(summarize(rows, fen, [b.id]) || { total: 0, white: 0, draws: 0, black: 0, moves: [] }) }));
}

// ---------- Live über den Worker (nur wenn dort ein Lichess-Token liegt) ----------
let liveOk = null;
export async function liveAvailable() {
  if (liveOk == null) liveOk = fetcher('/api/explorer/status').then(r => r.ok ? r.json() : { ok: false }).then(j => !!j.ok).catch(() => false);
  return liveOk;
}
const LI_RATINGS = [400, 1000, 1200, 1400, 1600, 1800, 2000, 2200, 2500];
export async function liveQuery(fen, band = null, opts = {}) {
  if (!(await liveAvailable())) return null;
  const db = opts.db === 'masters' ? 'masters' : 'lichess';
  const p = new URLSearchParams({ fen, moves: '20', topGames: db === 'masters' ? '8' : '0', recentGames: '0' });
  if (db === 'lichess') {
    p.set('speeds', 'blitz,rapid,classical');
    const bs = bandsFor(band, opts);
    if (bs) {
      const lo = Math.min(...bs.map(i => BANDS[i].min)), hi = Math.max(...bs.map(i => BANDS[i].max));
      p.set('ratings', LI_RATINGS.filter(r => r + 199 >= lo && r < hi).join(',') || '400');
    }
  }
  try {
    const r = await fetcher(`/api/explorer/${db}?${p}`);
    if (!r.ok) return null;
    const j = await r.json();
    const moves = (j.moves || []).map(m => ({ uci: fixCastle(m.uci, m.san), san: m.san, white: m.white, draws: m.draws, black: m.black, games: m.white + m.draws + m.black }));
    const total = j.white + j.draws + j.black;
    if (!total) return null;
    for (const m of moves) m.share = m.games / total;
    return { total, white: j.white, draws: j.draws, black: j.black, moves, live: db, topGames: j.topGames || [], opening: j.opening || null };
  } catch { return null; }
}
// Lichess-API schreibt Rochade als e1h1; chess.js/Chessground brauchen e1g1
function fixCastle(uci, san) {
  if (!/^O-O/.test(san || '')) return uci;
  const r = uci[1], long = san.startsWith('O-O-O');
  return `e${r}${long ? 'c' : 'g'}${r}`;
}

// ---------- Hilfen für die Anzeige ----------
export const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
// Erwartete Punkte aus Sicht der ziehenden Seite (0…1)
export function scoreFor(m, turn) {
  if (!m.games) return 0.5;
  const s = (m.white + m.draws / 2) / m.games;
  return turn === 'w' ? s : 1 - s;
}
