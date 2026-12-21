// Durch die Partie gehen, eigene Züge (Varianten) und Live-Analyse
import { Chess } from 'chess.js';
import { winProb, flip } from '../classify.js';
import { addMove, review, fens } from '../game.js';
import { $ } from '../ui.js';
import { lsSet } from '../store.js';
import { S } from '../core/state.js';
import { getEngine } from '../core/engine-ctl.js';
import { updateBoard, renderPlayers, renderOverlay, renderEval, setShapes, curFen } from './board.js';
import { renderMoves, renderCoach, renderLines, renderVariation, renderGraph, setPtab, toSan } from './panel.js';
import { runAnalysis } from './analysis.js';
import { retryMove, retryActive } from './review2.js';

export function refresh() {
  if (!S.game) return;
  updateBoard(); renderPlayers(); renderMoves(); renderCoach(); renderLines(); renderVariation(); renderGraph();
  document.dispatchEvent(new CustomEvent('afterchess:position', { detail: curFen() }));
}

// ---------- Navigation ----------
export function goTo(i) {
  if (!S.game || retryActive()) return;
  if (S.vari) exitVariation(false);
  S.cur = Math.max(0, Math.min(S.game.plies.length, i));
  refresh();
  if (S.game.free) live();
}
export function step(d) {
  if (retryActive()) return;
  if (S.vari) {
    const ni = S.vari.idx + d;
    if (ni < 0) return;
    if (ni === 0 && d < 0) { S.vari.idx = 0; refresh(); live(); return; }
    if (ni > S.vari.moves.length) return;
    S.vari.idx = ni; refresh(); live(); return;
  }
  goTo(S.cur + d);
}
export function exitVariation(doRefresh = true) {
  if (!S.vari) return;
  S.cur = S.vari.base;
  S.vari = null;
  S.live.token++;
  S.engine?.stop();
  if (doRefresh) refresh();
}
// ---------- Eigene Züge auf dem Brett ----------
export function onUserMove(from, to) {
  if (retryMove(from, to)) return;
  const fen = curFen();
  const c = new Chess(fen);
  const piece = c.get(from);
  const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
  let m;
  try { m = c.move({ from, to, promotion: promo }); } catch { updateBoard(); return; }
  const uci = m.lan;
  const g = S.game;
  if (g.free && !S.vari) { // Freies Brett: Zug wird Teil der Partie
    addMove(g, S.cur, uci);
    S.evals.length = S.cur + 1;
    S.cur++;
    S.rv = review(g, S.evals, S.openings);
    refresh();
    runAnalysis();
    return;
  }
  if (!S.vari && S.cur < g.plies.length && g.plies[S.cur].uci === uci) { goTo(S.cur + 1); return; }
  if (!S.vari) S.vari = { base: S.cur, moves: [], idx: 0 };
  const v = S.vari;
  if (v.idx < v.moves.length && v.moves[v.idx].uci === uci) { v.idx++; refresh(); live(); return; }
  v.moves.length = v.idx;
  v.moves.push({ uci, san: m.san, fen: m.after, from: m.from, to: m.to, color: m.color, before: m.before });
  v.idx++;
  setPtab('moves');
  refresh();
  live();
}

// Live-Analyse der aktuellen Varianten-Stellung
export async function live() {
  const token = ++S.live.token;
  const fen = curFen();
  S.live.fen = fen; S.live.lines = S.varEval.get(fen)?.lines || null;
  renderLines(); renderEval(); setShapes();
  if (!S.vari && !S.game.free) return;
  if (S.analyzing) return; // nach der Partieanalyse wird live() erneut aufgerufen
  const eng = await getEngine();
  if (token !== S.live.token) return;
  eng.stop();
  const c = new Chess(fen);
  if (c.isGameOver()) { S.live.lines = null; renderLines(); return; }
  const target = Math.max(S.depth, 20);
  if ((S.varEval.get(fen)?.depth || 0) >= target) { classifyVar(); return; }
  await eng.analyze(fen, {
    depth: target, multipv: 3,
    onInfo: lines => {
      if (token !== S.live.token) return;
      S.live.lines = lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv, depth: l.depth }));
      if (lines[0].depth >= 12) S.varEval.set(fen, { lines: S.live.lines, depth: lines[0].depth });
      renderLines(); renderEval(); setShapes();
    },
  }).then(r => {
    if (r.lines.length) S.varEval.set(fen, { lines: r.lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv, depth: l.depth })), depth: r.depth });
    if (token === S.live.token) { classifyVar(); renderLines(); }
  });
}

// Bewertet Variantenzüge, sobald Stellung davor und danach bekannt sind
export function classifyVar() {
  if (!S.vari) return;
  const baseFen = fens(S.game)[S.vari.base];
  S.vari.moves.forEach((m, k) => {
    const before = k === 0 ? (S.evals[S.vari.base]?.lines?.length ? S.evals[S.vari.base] : S.varEval.get(baseFen)) : S.varEval.get(S.vari.moves[k - 1].fen);
    const after = S.varEval.get(m.fen);
    const tAfter = new Chess(m.fen).isCheckmate() ? { cp: -10000 } : null;
    if (!before?.lines?.length || (!after?.lines?.length && !tAfter)) return;
    const best = before.lines[0];
    const Wb = winProb(best);
    const Wp = tAfter ? 1 : (best.pv[0] === m.uci ? Wb : winProb(flip(after.lines[0])));
    const loss = Math.max(0, Wb - Wp);
    m.cls = best.pv[0] === m.uci ? 'S' : loss <= 0.025 ? 'A' : loss <= 0.05 ? 'B' : loss <= 0.10 ? 'C' : loss <= 0.25 ? 'D' : 'F';
    m.bestSan = toSan(m.before, best.pv[0]);
  });
  renderVariation(); renderCoach(); renderOverlay();
}

export function initControls() {
  $('#cFirst').onclick = () => S.vari ? exitVariation() || goTo(0) : goTo(0);
  $('#cPrev').onclick = () => step(-1);
  $('#cNext').onclick = () => step(1);
  $('#cLast').onclick = () => goTo(S.game?.plies.length || 0);
  $('#cFlip').onclick = () => { S.orient = S.orient === 'white' ? 'black' : 'white'; refresh(); };
  $('#cArrow').onclick = () => { S.arrow = !S.arrow; lsSet('arrow', S.arrow); $('#cArrow').classList.toggle('off', !S.arrow); setShapes(); };
  $('#cArrow').classList.toggle('off', !S.arrow);
  document.addEventListener('keydown', e => {
    if ($('#view-review').hidden || e.target.closest('input,textarea')) return;
    if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
    else if (e.key === 'Home') goTo(0);
    else if (e.key === 'End') goTo(S.game.plies.length);
    else if (e.key === 'f') $('#cFlip').click();
    else if (e.key === 'b') $('#cArrow').click();
    else if (e.key === 'Escape') exitVariation();
  });
}
