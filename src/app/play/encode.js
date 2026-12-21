// Stellung → Eingabe-Ebenen für Maia (lc0 „classical 112 planes“) und
// Zug → Index im Zug-Kopf des Netzes. Nachgebaut nach lc0 (encoder.cc,
// lc0_az_policy_map.py); in test/play.test.js gegen die lc0-Tabelle geprüft.
import { Chess } from 'chess.js';

const PIECES = 'pnbrqk';
const STARTPOS = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

// FEN-Brett → 64 Felder (a1 = 0, h8 = 63), Einträge wie 'P', 'k' oder ''
function boardOf(fen) {
  const rows = fen.split(' ')[0].split('/');
  const sq = new Array(64).fill('');
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') f += +ch;
      else { sq[(7 - r) * 8 + f] = ch; f++; }
    }
  }
  return sq;
}

const posKey = fen => fen.split(' ').slice(0, 4).join(' ');

/**
 * history: FENs von alt nach neu, die letzte ist die aktuelle Stellung.
 * Gibt Float32Array(112*64) zurück, aus Sicht der Seite am Zug
 * (bei Schwarz am Zug wird das Brett gespiegelt).
 */
export function encodePlanes(history) {
  const planes = new Float32Array(112 * 64);
  const cur = history[history.length - 1].split(' ');
  const us = cur[1];
  const castle = cur[2] || '-';
  const set = p => planes.fill(1, p * 64, p * 64 + 64);
  const [wk, wq, bk, bq] = ['K', 'Q', 'k', 'q'].map(c => castle.includes(c));
  if (us === 'w') { if (wq) set(104); if (wk) set(105); if (bq) set(106); if (bk) set(107); }
  else { if (bq) set(104); if (bk) set(105); if (wq) set(106); if (wk) set(107); }
  if (us === 'b') set(108);
  planes.fill(+(cur[4] || 0), 109 * 64, 110 * 64);
  set(111);

  // Wiederholungen: Stellung kam in der Geschichte schon einmal vor
  const seen = new Map(), reps = history.map(f => { const k = posKey(f); const n = seen.get(k) || 0; seen.set(k, n + 1); return n; });
  const first = history[0];
  const firstIsStart = first.split(' ')[0] === STARTPOS;
  for (let i = 0; i < 8; i++) {
    let idx = history.length - 1 - i;
    let fen;
    if (idx >= 0) fen = history[idx];
    else if (firstIsStart) break; // Partie vom Anfang: frühere Ebenen bleiben leer
    else { fen = first; idx = 0; } // nur eine FEN: lc0 füllt mit der ältesten Stellung auf
    const mover = fen.split(' ')[1];
    // lc0 spiegelt jede zweite Ebene; echte Vorgänger landen so immer in der Sicht der Seite am Zug
    const persp = i % 2 ? (mover === 'w' ? 'b' : 'w') : mover;
    const sq = boardOf(fen);
    const base = i * 13;
    for (let s = 0; s < 64; s++) {
      const p = sq[s];
      if (!p) continue;
      const white = p === p.toUpperCase();
      const own = (persp === 'w') === white;
      const t = PIECES.indexOf(p.toLowerCase());
      const r = s >> 3, f = s & 7;
      const d = persp === 'w' ? s : (7 - r) * 8 + f;
      planes[(base + (own ? t : 6 + t)) * 64 + d] = 1;
    }
    if (idx < history.length && reps[idx] >= 1) set(base + 12);
  }
  return planes;
}

const QUEEN_DIRS = [[0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1]];
const KNIGHT_DIRS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];

/**
 * Index eines Zuges (UCI, z. B. "e2e4", "e7e8q") im Zug-Kopf (73 Ebenen × 64 Felder).
 * black = Schwarz am Zug (Brett gespiegelt). Rochade wie in lc0 als „König schlägt Turm“
 * (e1h1, e1a1); movesWithPolicy rechnet das um.
 */
export function moveIndex(uci, black) {
  let f0 = uci.charCodeAt(0) - 97, r0 = +uci[1] - 1, f1 = uci.charCodeAt(2) - 97, r1 = +uci[3] - 1;
  if (black) { r0 = 7 - r0; r1 = 7 - r1; }
  const df = f1 - f0, dr = r1 - r0, pr = uci[4];
  let ch;
  if (pr && pr !== 'n') ch = 64 + (df + 1) * 3 + 'rbq'.indexOf(pr);
  else {
    const kn = KNIGHT_DIRS.findIndex(([a, b]) => a === df && b === dr);
    if (kn >= 0) ch = 56 + kn;
    else {
      const s = Math.max(Math.abs(df), Math.abs(dr));
      const dir = QUEEN_DIRS.findIndex(([a, b]) => a === Math.sign(df) && b === Math.sign(dr));
      ch = dir * 7 + s - 1;
    }
  }
  return ch * 64 + r0 * 8 + f0;
}

/**
 * Legale Züge mit Maia-Wahrscheinlichkeit.
 * logits: Zug-Kopf aus forward(); fen: aktuelle Stellung.
 * Ergebnis absteigend: [{ uci, san, p, logit, move }]
 */
export function movesWithPolicy(fen, logits) {
  const c = new Chess(fen);
  const black = c.turn() === 'b';
  const list = c.moves({ verbose: true }).map(m => {
    const uci = m.from + m.to + (m.promotion || '');
    const rank = m.from[1];
    const nn = m.flags.includes('k') ? m.from + 'h' + rank : m.flags.includes('q') ? m.from + 'a' + rank : uci;
    return { uci, san: m.san, logit: logits[moveIndex(nn, black)], move: m };
  });
  const max = Math.max(...list.map(m => m.logit));
  let sum = 0;
  for (const m of list) { m.p = Math.exp(m.logit - max); sum += m.p; }
  for (const m of list) m.p /= sum;
  return list.sort((a, b) => b.p - a.p);
}
