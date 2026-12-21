// Kommentierte PGN aus einer analysierten Partie: Bewertung je Zug ([%eval]),
// Zeichen (!!, !, ?!, ?, ??) nach der Zug-Klasse und bei Fehlern die bessere
// Fortsetzung als Variante. Ohne Browser nutzbar (Tests).
import { Chess } from 'chess.js';
import { whiteScore, fens } from '../game.js';
import { CLASSES } from '../classify.js';

const NAG = { SSS: '$3', SS: '$1', C: '$6', D: '$2', V: '$2', F: '$4' };
const WORD = { SSS: 'Brillant', SS: 'Großartig', C: 'Ungenau', D: 'Fehler', V: 'Verpasster Gewinn', F: 'Patzer' };

export function evalTag(s) {
  if (!s) return '';
  if (s.mate != null) return `[%eval #${s.mate}]`;
  return `[%eval ${(s.cp / 100).toFixed(2)}]`;
}
const fmt = s => (s?.mate != null ? `#${s.mate}` : s ? `${s.cp >= 0 ? '+' : ''}${(s.cp / 100).toFixed(1)}` : '');

/** UCI-Folge ab fen als SAN mit Zugnummern, höchstens n Halbzüge */
export function pvSan(fen, uciList, n = 6) {
  const c = new Chess(fen);
  const out = [];
  for (const u of (uciList || []).slice(0, n)) {
    const mv = (() => { try { return c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { return null; } })();
    if (!mv) break;
    const no = +c.fen().split(' ')[5] - (mv.color === 'b' ? 1 : 0);
    out.push(mv.color === 'w' ? `${no}. ${mv.san}` : out.length ? mv.san : `${no}... ${mv.san}`);
  }
  return out.join(' ');
}

function headers(game, extra) {
  const h = [];
  const fromPgn = String(game.pgn || '').split('\n').filter(l => /^\[\w+ ".*"\]$/.test(l.trim())).map(l => l.trim());
  const has = k => fromPgn.some(l => l.startsWith(`[${k} `));
  h.push(...fromPgn);
  if (!has('White')) h.push(`[White "${game.white?.name || '?'}"]`);
  if (!has('Black')) h.push(`[Black "${game.black?.name || '?'}"]`);
  if (!has('Result')) h.push(`[Result "${game.result || '*'}"]`);
  if (game.startFen && !game.startFen.startsWith('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w') && !has('FEN')) h.push(`[SetUp "1"]`, `[FEN "${game.startFen}"]`);
  for (const [k, v] of Object.entries(extra)) if (v != null && !has(k)) h.push(`[${k} "${String(v).replace(/"/g, "'")}"]`);
  return h;
}

/**
 * game: { plies:[{fen, fenAfter, san, uci, color}], startFen, pgn, white, black, result }
 * evals: Engine-Bewertungen je Stellung (Index 0 = Startstellung), rv: review() (classes, summary)
 */
export function annotatedPgn(game, evals = [], rv = null, { lines = true } = {}) {
  const F = fens(game);
  const cls = rv?.classes || [];
  const sum = rv?.summary;
  const extra = { Annotator: 'Afterchess (Stockfish 19)' };
  if (sum?.w?.acc != null) extra.WhiteAccuracy = sum.w.acc.toFixed(1);
  if (sum?.b?.acc != null) extra.BlackAccuracy = sum.b.acc.toFixed(1);
  const out = [];
  game.plies.forEach((p, i) => {
    const no = +p.fen.split(' ')[5];
    if (p.color === 'w') out.push(`${no}.`);
    else if (i === 0 || out.at(-1)?.endsWith('}') || out.at(-1)?.endsWith(')')) out.push(`${no}...`);
    out.push(p.san);
    const c = cls[i];
    if (c && NAG[c.cls]) out.push(NAG[c.cls]);
    const s = whiteScore(F[i + 1], evals[i + 1]);
    const words = [];
    if (s) words.push(evalTag(s));
    if (c && WORD[c.cls]) {
      let w = `${WORD[c.cls]}.`;
      if (['C', 'D', 'V', 'F'].includes(c.cls) && c.best) {
        const bs = pvSan(p.fen, [c.best], 1).replace(/^\d+\.(\.\.)? /, '');
        if (bs) w += ` Besser war ${bs}${c.bestScore ? ` (${fmt(p.color === 'w' ? c.bestScore : flipS(c.bestScore))})` : ''}.`;
      }
      words.push(w);
    }
    if (words.length) out.push(`{ ${words.join(' ')} }`);
    if (lines && c && ['D', 'V', 'F'].includes(c.cls)) {
      const pv = evals[i]?.lines?.[0]?.pv;
      if (pv?.length) {
        const v = pvSan(p.fen, pv, 6);
        if (v) out.push(`(${v})`);
      }
    }
  });
  out.push(game.result || '*');
  return `${headers(game, extra).join('\n')}\n\n${wrap(out.join(' '))}\n`;
}
const flipS = s => (s.mate != null ? { mate: -s.mate } : { cp: -s.cp });

function wrap(s, w = 80) {
  const words = s.split(' '), lines = [];
  let cur = '';
  for (const x of words) { if ((cur + ' ' + x).trim().length > w && cur) { lines.push(cur); cur = x; } else cur = cur ? cur + ' ' + x : x; }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

export const CLASS_NAMES = Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [k, v.name]));
