// Partie einlesen, mit der Engine durchrechnen und auswerten
import { Chess } from 'chess.js';
import { classifyGame, summarize, phaseOf, winProb, flip } from './classify.js';
import { hash } from './store.js';

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function gameFromPgn(pgn, meta = {}) {
  const c = new Chess();
  c.loadPgn(pgn.trim());
  const h = c.getHeaders();
  const clocks = {};
  for (const { fen, comment } of c.getComments()) {
    const m = /%clk\s+([\d:.]+)/.exec(comment || '');
    if (m) clocks[fen] = m[1];
  }
  const hist = c.history({ verbose: true });
  const plies = hist.map(m => ({
    fen: m.before, fenAfter: m.after, uci: m.lan, san: m.san, color: m.color,
    captured: m.captured, from: m.from, to: m.to, clock: clocks[m.after] ? fmtClock(clocks[m.after]) : null,
  }));
  const startFen = hist.length ? hist[0].before : (h.FEN || START);
  const moves = plies.map(p => p.uci).join(' ');
  return {
    id: meta.id || hash(startFen + '|' + moves + '|' + (h.White || '') + (h.Date || '')),
    headers: h, plies, startFen, pgn,
    white: { name: h.White || 'Weiß', elo: h.WhiteElo && h.WhiteElo !== '?' ? h.WhiteElo : null },
    black: { name: h.Black || 'Schwarz', elo: h.BlackElo && h.BlackElo !== '?' ? h.BlackElo : null },
    result: h.Result || '*', date: h.Date || h.UTCDate || '', meta,
  };
}

export function gameFromFen(fen) {
  const c = new Chess(fen || START);
  return {
    id: 'frei-' + hash(c.fen() + Date.now()), headers: {}, plies: [], startFen: c.fen(), pgn: '', free: true,
    white: { name: 'Weiß', elo: null }, black: { name: 'Schwarz', elo: null }, result: '*', date: '', meta: {},
  };
}

export function addMove(game, ply, uci) {
  const fen = ply === 0 ? game.startFen : game.plies[ply - 1].fenAfter;
  const c = new Chess(fen);
  const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' });
  game.plies.length = ply;
  game.plies.push({ fen: m.before, fenAfter: m.after, uci: m.lan, san: m.san, color: m.color, captured: m.captured, from: m.from, to: m.to });
}

function fmtClock(s) {
  const [a, b, c] = s.split(':');
  const hh = +a, mm = +b, ss = Math.floor(+c);
  return hh ? `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${mm}:${String(ss).padStart(2, '0')}`;
}

export const fens = g => [g.startFen, ...g.plies.map(p => p.fenAfter)];

function terminal(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { cp: -10000 };
  if (c.isStalemate() || c.isInsufficientMaterial()) return { cp: 0 };
  return null;
}

// Zeitlimit je Stellung (ms) passend zur Tiefe – wie bei chess.com wird nicht ewig gerechnet
export const TIME_FOR = { 12: 250, 14: 400, 16: 700, 18: 1000, 20: 1800, 22: 2500, 26: 6000 };

// Rechnet alle noch fehlenden Stellungen durch – mit mehreren Engines gleichzeitig.
// evals wird direkt befüllt.
export const EARLY_FOR = { 12: 10, 14: 11, 16: 13, 18: 14 }; // ab dieser Tiefe darf früh aufgehört werden
export async function analyzeGame(engine, game, evals, { depth, onStep, cancelled }) {
  const F = fens(game);
  const todo = F.map((_, i) => i).filter(i => !evals[i] || (evals[i].want || evals[i].depth || 99) < depth && !evals[i].terminal);
  let done = F.length - todo.length;
  // Erst die Stellungen nahe am Anfang, damit Kurve und Züge von vorn gefüllt werden
  await Promise.all(todo.map(async i => {
    if (cancelled()) return;
    const t = terminal(F[i]);
    if (t) evals[i] = { terminal: t, lines: [], depth: 99 };
    else {
      const r = await engine.analyze(F[i], { depth, multipv: 2, movetime: TIME_FOR[depth] || 1000, early: EARLY_FOR[depth], cancelled });
      if (!r || cancelled()) return;
      evals[i] = { depth: r.depth, want: depth, lines: r.lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 12), depth: l.depth })) };
    }
    done++;
    onStep?.(i, done, F.length);
  }));
  return !cancelled();
}

// Weiß-Sicht-Score einer Stellung
export function whiteScore(fen, ev) {
  if (!ev) return null;
  const s = ev.terminal || (ev.lines[0] ? { cp: ev.lines[0].cp, mate: ev.lines[0].mate } : null);
  if (!s) return null;
  return fen.split(' ')[1] === 'w' ? s : flip(s);
}

export function review(game, evals, openings) {
  const F = fens(game);
  const winsWhite = F.map((f, i) => { const s = whiteScore(f, evals[i]); return s ? winProb(s) : null; });
  // Lücken zählen als fehlend (bei paralleler Analyse werden Stellungen nicht der Reihe nach fertig)
  let complete = evals.length >= F.length;
  for (let i = 0; complete && i < F.length; i++) if (!evals[i]) complete = false;
  if (!game.plies.length || !complete) return { winsWhite, classes: null, summary: null };
  const ratings = { w: game.white.elo, b: game.black.elo };
  const classes = classifyGame(game.plies, evals, openings, ratings);
  const phases = game.plies.map((p, i) => phaseOf(p.fen, +p.fen.split(' ')[5], classes[i].cls === 'book'));
  const summary = summarize(game.plies, classes, winsWhite.map(v => v * 100), phases, ratings, game.result);
  let opening = null;
  for (const c of classes) if (c.book) opening = c.book;
  return { winsWhite, classes, summary, phases, opening };
}
