// Kleine Bausteine für die Puzzle-Ansichten: Brett-Layout, Mini-Brett,
// Wertungskurve, Teilen.
import { Chess } from 'chess.js';
import { esc } from '../ui.js';
import { PuzzleBoard, uciMove } from './board.js';

/** Brett links, Seitenleiste rechts (wie Lernpfad/Training). Gibt { board, panel } zurück. */
export function boardLayout(root, { coordinates = true, top = '' } = {}) {
  root.innerHTML = `<div class="review trainer pz-play">
    <div class="boardcol">${top}<div class="boardbox"><div class="cg-wrap-host pz-board"></div></div></div>
    <aside class="panel tpanel"><div class="tpanelin pz-panel"></div></aside></div>`;
  const board = new PuzzleBoard(root.querySelector('.pz-board'), { coordinates });
  return { board, panel: root.querySelector('.pz-panel'), top: root.querySelector('.pz-top') };
}

const PN = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
/** Statisches Mini-Brett aus FEN (ohne Chessground, für Karten-Übersichten) */
export function miniBoard(fen, { flip = false, mark = [] } = {}) {
  const rows = fen.split(' ')[0].split('/');
  const cells = [];
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { for (let k = 0; k < +ch; k++) cells.push({ r, f: f++, p: null }); }
      else cells.push({ r, f: f++, p: ch });
    }
  }
  const order = flip ? cells.slice().reverse() : cells;
  return `<div class="pz-mini">${order.map(c => {
    const sq = 'abcdefgh'[c.f] + (8 - c.r);
    const dark = (c.r + c.f) % 2 === 1;
    const pc = c.p ? `<i class="pc ${PN[c.p.toLowerCase()]} ${c.p === c.p.toUpperCase() ? 'white' : 'black'}"></i>` : '';
    return `<span class="${dark ? 'd' : 'l'}${mark.includes(sq) ? ' m' : ''}">${pc}</span>`;
  }).join('')}</div>`;
}

/** Endstellung einer Aufgabe (z. B. das Mattbild) */
export function finalPosition(p) {
  const c = new Chess(p.fen);
  let last = null;
  for (const u of p.moves) last = uciMove(c, u);
  return { fen: c.fen(), last, player: new Chess(p.fen).turn() === 'w' ? 'b' : 'w' };
}

/** Wertungskurve als kleines SVG */
export function sparkline(values, { w = 260, h = 56 } = {}) {
  if (values.length < 2) return '';
  const lo = Math.min(...values), hi = Math.max(...values), span = Math.max(20, hi - lo);
  const pts = values.map((v, i) => [i / (values.length - 1) * w, h - 4 - (v - lo) / span * (h - 8)]);
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  return `<svg class="pz-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${d} L${w} ${h} L0 ${h}Z" class="a"/><path d="${d}" class="l"/></svg>`;
}

/** Teilen: Systemdialog, sonst Zwischenablage. Gibt 'shared' | 'copied' | null zurück. */
export async function share(text) {
  try { if (navigator.share) { await navigator.share({ text }); return 'shared'; } } catch (e) { if (e?.name === 'AbortError') return null; }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return null; }
}

export const fmtTime = s => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s % 60))).padStart(2, '0')}`;
export const sideName = c => c === 'w' ? 'Weiß' : 'Schwarz';
export const icon = (name) => `<svg class="ic"><use href="#i-${esc(name)}"/></svg>`;
