// Bewertungslogik: Gewinnchance, Zugklassen wie bei chess.com,
// Genauigkeit, geschätzte Elo, Partiephasen.
import { Chess } from 'chess.js';

// Kategorien wie bei chess.com (interne Schlüssel bleiben, damit gespeicherte Daten passen)
export const CLASSES = {
  SSS:  { name: 'Brillant',  text: 'ist brillant!' },
  SS:   { name: 'Großartig', text: 'ist ein großartiger Zug!' },
  book: { name: 'Theorie',   text: 'ist Theorie.' },
  S:    { name: 'Am besten', text: 'ist der beste Zug.' },
  A:    { name: 'Exzellent', text: 'ist exzellent.' },
  B:    { name: 'Gut',       text: 'ist gut.' },
  C:    { name: 'Ungenau',   text: 'ist ungenau.' },
  D:    { name: 'Fehler',    text: 'ist ein Fehler.' },
  V:    { name: 'Verpasst',  text: 'ist ein verpasster Gewinn.' },
  F:    { name: 'Patzer',    text: 'ist ein Patzer.' },
};
export const ORDER = ['SSS', 'SS', 'book', 'S', 'A', 'B', 'C', 'D', 'V', 'F'];

// Grenzen für verlorene Gewinnchance (0..1), abgeglichen mit den Anzahlen, die
// chess.com für eine echte Partie angezeigt hat (LeifPS – begoogg, Dez 2026).
const LIMITS = [['A', 0.025], ['B', 0.05], ['C', 0.10], ['D', 0.25]];
// Sonderregeln für Matts: ein ausgelassenes Matt ist mindestens ungenau,
// ein zugelassenes Matt mindestens ein Fehler.
const MISSED_MATE = 0.09, ALLOWED_MATE = 0.15;

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Gewinnchance (Expected Points) aus Sicht der Seite, für die der Score gilt.
export function winProb(s, k = 0.00368208) {
  if (s.mate != null) {
    if (s.mate > 0) return 1;
    if (s.mate < 0) return 0;
    return 0; // mate 0 = man ist matt
  }
  return 1 / (1 + Math.exp(-k * s.cp));
}
// Zentibauern für Durchschnittsverlust (Matt = ±1000)
export function cpOf(s) {
  if (s.mate != null) return s.mate > 0 ? 1000 : -1000;
  return Math.max(-1000, Math.min(1000, s.cp));
}
export const flip = s => (s.mate != null ? { mate: -s.mate } : { cp: -s.cp });

export function fmtScore(s) {
  if (!s) return '';
  if (s.mate != null) return s.mate === 0 ? '#' : (s.mate > 0 ? 'M' : '-M') + Math.abs(s.mate);
  const v = s.cp / 100;
  return (v > 0 ? '+' : '') + v.toFixed(Math.abs(v) >= 10 ? 0 : 1);
}

function material(c) {
  let w = 0, b = 0;
  for (const row of c.board()) for (const p of row) if (p) (p.color === 'w' ? (w += VAL[p.type]) : (b += VAL[p.type]));
  return { w, b };
}
export function nonPawnMaterial(c) {
  let m = 0;
  for (const row of c.board()) for (const p of row) if (p && p.type !== 'p' && p.type !== 'k') m += VAL[p.type];
  return m;
}
const bal = (c, color) => { const m = material(c); return color === 'w' ? m.w - m.b : m.b - m.w; };

function uciMove(c, uci) {
  try { return c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; }
}

// Opfer: Nach dem Zug verliert der Ziehende entlang der besten Engine-Variante
// dauerhaft mindestens 2 Punkte Material (also mehr als einen Bauern).
// Wie viel Material (in Bauern) verliert der Ziehende dauerhaft, wenn er `uci` spielt
// und danach die Variante `replyPv` folgt?
function lineLoss(fenBefore, uci, replyPv) {
  const c = new Chess(fenBefore);
  const me = c.turn();
  const b0 = bal(c, me);
  if (!uciMove(c, uci)) return 0;
  const after = [bal(c, me)];
  for (const m of (replyPv || []).slice(0, 6)) {
    if (!uciMove(c, m)) break;
    after.push(bal(c, me));
  }
  const replies = after.slice(1);
  if (!replies.length) return Math.max(0, b0 - after[0]);
  if (b0 - Math.min(...replies) < 2) return 0;
  // Stände nach unseren eigenen Antworten (also nachdem wir zurückschlagen konnten)
  const settled = replies.filter((_, i) => i % 2 === 1);
  const vals = settled.length ? settled : [replies[0]];
  return Math.max(0, b0 - Math.max(...vals));
}

// Opfer: Der Zug gibt dauerhaft mindestens 2 Bauern Material her, und zwar
// FREIWILLIG – die besten anderen Züge hätten dieses Material nicht verloren.
// (Eine gefesselte oder sowieso verlorene Figur aufzugeben ist kein Opfer.)
function isSacrifice(fenBefore, uci, replyPv, lines) {
  const piece = new Chess(fenBefore).get(uci.slice(0, 2));
  if (!piece || piece.type === 'k') return false;
  const lost = lineLoss(fenBefore, uci, replyPv);
  if (lost < 2) return false;
  const alts = (lines || []).filter(l => l.pv?.[0] && l.pv[0] !== uci);
  if (!alts.length) return false;
  const altLost = Math.min(...alts.map(l => lineLoss(fenBefore, l.pv[0], l.pv.slice(1))));
  return lost - altLost >= 2;
}

// Hauptfunktion: klassifiziert alle Züge einer Partie.
// plies[i] = { fen (vorher), uci, san, fenAfter, color }
// evals[i] = Engine-Ergebnis für Stellung i (vor Zug i), evals[n] = Endstellung
export function classifyGame(plies, evals, openings, ratings = {}) {
  const out = [];
  let inBook = !!openings;
  for (let i = 0; i < plies.length; i++) {
    const p = plies[i];
    const ev = evals[i], evAfter = evals[i + 1];
    const best = ev.lines[0];
    const second = ev.lines[1];
    const W = s => winProb(s);
    const bestScore = { cp: best.cp, mate: best.mate };
    const Wbest = W(bestScore);
    // Bewertung des gespielten Zuges (aus Sicht des Ziehenden)
    let playedScore;
    const sameLine = ev.lines.find(l => l.pv[0] === p.uci);
    if (best.pv[0] === p.uci) playedScore = bestScore;
    else if (sameLine && sameLine.depth >= best.depth - 1) playedScore = { cp: sameLine.cp, mate: sameLine.mate };
    else playedScore = flip(evAfter.lines[0] ? { cp: evAfter.lines[0].cp, mate: evAfter.lines[0].mate } : evAfter.terminal);
    if (evAfter.terminal) playedScore = flip(evAfter.terminal);
    const Wplayed = W(playedScore);
    const loss = Math.max(0, Wbest - Wplayed);
    let lossCls = loss;
    if (bestScore.mate > 0 && !(playedScore.mate > 0) && !(playedScore.cp >= 9000)) lossCls = Math.max(lossCls, MISSED_MATE);
    if (!(bestScore.mate < 0) && (playedScore.mate < 0 || playedScore.mate === 0 || playedScore.cp <= -9000)) lossCls = Math.max(lossCls, ALLOWED_MATE);
    const cpLoss = Math.max(0, cpOf(bestScore) - cpOf(playedScore));

    // Buch
    let book = null;
    if (inBook) {
      const key = p.fenAfter.split(' ').slice(0, 3).join(' ');
      book = openings[key] || null;
      if (!book) inBook = false;
    }

    let cls;
    // S nur für den besten Zug (oder einen Zug, den die Engine exakt gleich bewertet)
    const enc = sc => sc.mate != null ? (sc.mate > 0 ? 10000 - sc.mate : -10000 - sc.mate) : sc.cp;
    const isBest = best.pv[0] === p.uci || (bestScore.mate == null && playedScore.mate == null && Math.abs(playedScore.cp) < 9000 && playedScore.cp >= bestScore.cp - 3) || (bestScore.mate != null && playedScore.mate === bestScore.mate);
    const legal = new Chess(p.fen).moves().length;
    if (book) cls = 'book';
    else if (legal === 1) cls = 'S';
    else {
      if (isBest) cls = 'S';
      else { for (const [k, lim] of LIMITS) if (lossCls <= lim) { cls = k; break; } cls ??= 'F'; }
      const Wsecond = second ? W({ cp: second.cp, mate: second.mate }) : null;
      // SSS: gutes Opfer, danach nicht schlecht, Alternativen nicht ebenfalls klar gewonnen
      if ((cls === 'S' || cls === 'A') && Wplayed >= 0.5 && (Wsecond == null || Wsecond < 0.95)
        && isSacrifice(p.fen, p.uci, evAfter.lines[0]?.pv, ev.lines)) cls = 'SSS';
      // SS: einziger guter Zug (Abstand zur zweitbesten Option groß), kein simples Zurückschlagen
      else if (cls === 'S' && best.pv[0] === p.uci && Wsecond != null && Wbest - Wsecond >= 0.18 && Wbest >= 0.35
        && Wbest <= 0.98 && !isRecapture(plies[i - 1], p)) cls = 'SS';
      // Verpasst: Der Gegner hat gerade einen Fehler gemacht, und man nutzt ihn nicht
      // (jeder eigene Fehler direkt danach, wie bei chess.com)
      const prev = out[i - 1];
      if (['C', 'D', 'F'].includes(cls) && prev && ['D', 'F', 'V'].includes(prev.cls)) cls = 'V';
    }
    // Genauigkeit: Gewinnchance (Lichess) und reiner Bauernverlust zusammen, damit
    // auch Ungenauigkeiten in schon entschiedenen Stellungen zählen
    const cpAcc = Math.max(0, Math.min(100, 103 * Math.exp(-0.0045 * Math.min(cpLoss, 1000)) - 3));
    const acc = cls === 'book' ? 100 : 0.5 * moveAccuracy(Wbest * 100, Wplayed * 100) + 0.5 * cpAcc;
    out.push({
      i, cls, loss: lossCls, cpLoss, acc, book,
      Wbefore: Wbest, Wafter: Wplayed,
      best: best.pv[0], bestScore, playedScore,
    });
  }
  return out;
}

function isRecapture(prev, p) {
  if (!prev || !prev.captured) return false;
  return p.captured && prev.uci.slice(2, 4) === p.uci.slice(2, 4);
}

// Lichess-Genauigkeitsformel je Zug (Gewinnchance in %)
export function moveAccuracy(before, after) {
  const d = Math.max(0, before - after);
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * d) - 3.1669 + 1));
}

// Partie-Genauigkeit je Farbe: Durchschnitt der Zuggenauigkeiten, umgerechnet auf die
// chess.com-Skala. Kurve angepasst an 16 Partien mit echter chess.com-Genauigkeit
// (Wertung 230 bis 3440); 100 % bleibt 100 %.
export function gameAccuracy(classes, plies) {
  const res = {};
  for (const color of ['w', 'b']) {
    const accs = plies.map((p, i) => (p.color === color ? classes[i].acc : null)).filter(v => v != null);
    if (!accs.length) { res[color] = null; continue; }
    const mean = accs.reduce((a, b) => a + b, 0) / accs.length;
    res[color] = Math.max(0, Math.min(100, 100 - 2.56 * Math.pow(100 - mean, 0.88)));
  }
  return res;
}

// Geschätzte Spielstärke für eine Partie.
// Kalibriert an ~50 000 Spielerpartien der Lichess-Datenbank (November 2026) mit
// Computeranalyse und bekannter Wertung (umgerechnet auf chess.com): eine Regression
// der Wertung auf den eigenen Ø-Bauernverlust (ACPL, stärkstes Signal), die Genauigkeit
// des Gegners und die Partielänge, gleich gewichtet über alle Wertungsbänder.
// Das Ergebnis der Partie fließt bewusst NICHT ein: Bei gleicher Spielqualität sagt es
// kaum etwas über die Stärke (Sieger und Verlierer lagen im Mittel nur ~60 Elo auseinander).
// Mit bekannter Wertung ist sie der Anker; die Partie verschiebt nur um das, was sie
// besser oder schlechter war als für diese Wertung üblich (gedämpft, höchstens ±350).
const PERF = { c: 1003.73, acpl: -417.73, opp: 10.38, n: 389.54 };
const PERF_AT = { c: 1049.3, r: 0.262 };  // erwartete Leistung je Wertung (gleiche Daten)
const PERF_K = 0.5, PERF_MAX = 350;
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export function gamePerformance({ acc, acpl, oppAcc, moves }) {
  // Genauigkeit des Gegners: wer gegen genaues Spiel bestehen muss, verliert leichter Material
  const o = clamp(oppAcc ?? acc ?? 75, 0, 100);
  return PERF.c + PERF.acpl * Math.log1p(clamp(acpl, 0, 300)) + PERF.opp * o + PERF.n * Math.log(clamp(moves, 8, 100));
}
/**
 * @param {{acc:number, acpl:number, oppAcc?:number, moves:number, rating?:number|string, oppRating?:number|string}} p
 * @returns {number|null} geschätzte Spielstärke (chess.com-Skala), auf 10 gerundet
 */
export function estimateElo(p) {
  const { acc, acpl, moves } = p || {};
  if (acc == null || acpl == null || !(moves >= 8)) return null;
  const perf = gamePerformance(p);
  // Ohne eigene Wertung: die des Gegners als Anker (Paarungen liegen meist nah beieinander)
  const R = Number(p.rating) > 0 ? Number(p.rating) : Number(p.oppRating) > 0 ? Number(p.oppRating) : 0;
  const e = R > 0 ? R + clamp(PERF_K * (perf - (PERF_AT.c + PERF_AT.r * R)), -PERF_MAX, PERF_MAX) : perf;
  return Math.round(clamp(e, 100, 3200) / 10) * 10;
}

// Phase je Halbzug: Eröffnung, Mittelspiel, Endspiel
export function phaseOf(fen, fullmove, inBook) {
  const c = new Chess(fen);
  const npm = nonPawnMaterial(c);
  if (npm <= 26) return 'end';
  if (inBook || fullmove <= 10) return 'open';
  return 'mid';
}

// Zusammenfassung für die Übersicht
export function summarize(plies, classes, winsWhite, phases, ratings = {}, result = '*') {
  const acc = gameAccuracy(classes, plies);
  const sum = {};
  for (const color of ['w', 'b']) {
    const idx = plies.map((_, i) => i).filter(i => plies[i].color === color);
    const counts = Object.fromEntries(ORDER.map(k => [k, 0]));
    let cpl = 0;
    const ph = { open: [], mid: [], end: [] };
    for (const i of idx) {
      counts[classes[i].cls]++;
      cpl += Math.min(classes[i].cpLoss, 600);
      ph[phases[i]].push(classes[i]);
    }
    const acpl = idx.length ? cpl / idx.length : 0;
    const phase = {};
    for (const k of ['open', 'mid', 'end']) {
      const a = ph[k];
      if (!a.length) { phase[k] = null; continue; }
      const mean = a.reduce((s, c) => s + c.acc, 0) / a.length;
      phase[k] = { acc: mean, cls: phaseClass(mean) };
    }
    sum[color] = { acc: acc[color], acpl, counts, moves: idx.length, elo: null, phase };
  }
  for (const [c, o] of [['w', 'b'], ['b', 'w']]) {
    sum[c].elo = estimateElo({ acc: sum[c].acc, acpl: sum[c].acpl, oppAcc: sum[o].acc, moves: sum[c].moves, rating: ratings[c], oppRating: ratings[o] });
  }
  return sum;
}
function phaseClass(acc) {
  if (acc >= 95) return 'S';
  if (acc >= 88) return 'A';
  if (acc >= 78) return 'B';
  if (acc >= 65) return 'C';
  if (acc >= 50) return 'D';
  return 'F';
}
