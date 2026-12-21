// Schlüsselmomente einer Partie (wie chess.com „Key Moments“), Marken „Kritisch“
// und „Knifflig“ und die Liste der eigenen Fehler zum Nochmal-Versuchen.
// Reine Logik: braucht nur Partie, Klassifizierung (review()) und Engine-Linien.
import { Chess } from 'chess.js';
import { winProb } from '../classify.js';

export const ERRORS = ['C', 'D', 'F', 'V'];
export const GOOD = ['SSS', 'SS'];

// Kritisch: Nur ein Zug hält die Stellung. Der beste Zug ist deutlich besser als
// der zweitbeste, und es steht etwas auf dem Spiel (nicht schon völlig entschieden).
export function isCritical(ev) {
  const l0 = ev?.lines?.[0], l1 = ev?.lines?.[1];
  if (!l0 || !l1) return false;
  const w0 = winProb(l0), w1 = winProb(l1);
  return w0 - w1 >= 0.2 && w0 >= 0.3 && w1 <= 0.9;
}

// Knifflig: Der Fehler war schwer zu sehen. Der bessere Zug war ruhig (kein Schlagen,
// kein Schach) oder die Strafe kommt erst nach einem ruhigen Zwischenzug.
export function isTricky(ply, c, bestPv, refut) {
  if (!ERRORS.includes(c?.cls) || !c.best) return false;
  const quiet = (fen, uci) => {
    try {
      const x = new Chess(fen);
      const m = x.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      return !m.captured && !x.inCheck() && !m.promotion;
    } catch { return false; }
  };
  const bestQuiet = quiet(ply.fen, c.best);
  const refutQuiet = refut?.[0] ? quiet(ply.fenAfter, refut[0]) : false;
  // Der gespielte Zug war der zweitbeste Vorschlag der Engine oder sah aktiv aus
  return bestQuiet || refutQuiet;
}

// Alle Marken je Halbzug: { critical: bool, tricky: bool }
export function marks(game, rv, evals) {
  if (!rv?.classes) return [];
  return game.plies.map((p, i) => {
    const c = rv.classes[i];
    const ev = evals[i];
    return {
      critical: c.cls !== 'book' && isCritical(ev),
      tricky: isTricky(p, c, ev?.lines?.[0]?.pv, evals[i + 1]?.lines?.[0]?.pv),
    };
  });
}

// Gewinnchance aus Sicht von `color` vor bzw. nach Halbzug i
const pov = (wins, i, color) => (wins[i] == null ? null : color === 'w' ? wins[i] : 1 - wins[i]);

// Schlüsselmomente: die Züge, die die Partie entschieden haben.
// side: 'w' | 'b' | null (null = beide Seiten). Rückgabe nach Halbzug sortiert.
export function keyMoments(game, rv, evals, side = null, { max = 8 } = {}) {
  if (!rv?.classes) return [];
  const mk = marks(game, rv, evals);
  const wins = rv.winsWhite || [];
  const cand = [];
  game.plies.forEach((p, i) => {
    const c = rv.classes[i];
    if (side && p.color !== side) return;
    const before = pov(wins, i, p.color), after = pov(wins, i + 1, p.color);
    const swing = before != null && after != null ? before - after : c.loss;
    let kind = null, weight = 0;
    if (c.cls === 'F' || c.cls === 'V') { kind = c.cls === 'V' ? 'verpasst' : 'patzer'; weight = 3 + c.loss * 10; }
    else if (c.cls === 'D') { kind = 'fehler'; weight = 2 + c.loss * 10; }
    else if (c.cls === 'SSS') { kind = 'brillant'; weight = 3.5; }
    else if (c.cls === 'SS') { kind = 'grossartig'; weight = 2.6; }
    else if (c.cls === 'C') { kind = 'ungenau'; weight = 1 + c.loss * 10; }
    else if (mk[i]?.critical && ['S', 'A'].includes(c.cls) && !side) { kind = 'gehalten'; weight = 1.2; }
    if (!kind) return;
    // Wendepunkte zählen mehr: Gewinn wird Remis, Remis wird Verlust
    const turned = before != null && after != null && ((before >= 0.6 && after < 0.45) || (before >= 0.4 && after < 0.2));
    if (turned) weight += 1.5;
    cand.push({ i, ply: i + 1, color: p.color, san: p.san, cls: c.cls, kind, weight, swing: +swing.toFixed(3), before, after, turned, critical: !!mk[i]?.critical, tricky: !!mk[i]?.tricky });
  });
  // Die wichtigsten auswählen, aber nicht drei Ungenauigkeiten, wenn es Patzer gibt
  const picked = cand.sort((a, b) => b.weight - a.weight).slice(0, max);
  return picked.sort((a, b) => a.i - b.i);
}

export const KIND_TEXT = {
  patzer: 'Patzer', fehler: 'Fehler', verpasst: 'Verpasste Chance', ungenau: 'Ungenauigkeit',
  brillant: 'Brillanter Zug', grossartig: 'Großartiger Zug', gehalten: 'Einziger Zug gefunden',
};

// Fehler einer Seite, die man im Review nochmal versuchen kann (größter Verlust zuerst
// begrenzt, dann in Partiereihenfolge)
export function retryList(game, rv, side, { max = 10, minLoss = 0.05 } = {}) {
  if (!rv?.classes || !side) return [];
  const list = [];
  game.plies.forEach((p, i) => {
    const c = rv.classes[i];
    if (p.color !== side || !ERRORS.includes(c.cls) || !c.best) return;
    if (c.loss < minLoss && c.cls !== 'V') return;
    list.push({ i, cls: c.cls, loss: c.loss });
  });
  return list.sort((a, b) => b.loss - a.loss).slice(0, max).sort((a, b) => a.i - b.i);
}

// Auswertung eines Versuchs: Ist `uci` in der Stellung vor Halbzug i gut genug?
// Nutzt zuerst die vorhandenen Engine-Linien; braucht sonst eine Bewertung der
// Stellung nach dem Zug (afterLines, aus Sicht des Gegners am Zug).
export const RETRY_OK = 0.05;
export function judgeRetry(ev, uci, { played, afterLines } = {}) {
  const lines = ev?.lines || [];
  const best = lines[0];
  if (!best) return { ok: false, unknown: true };
  if (uci === played) return { ok: false, loss: null, same: true };
  const Wb = winProb(best);
  if (best.pv[0] === uci) return { ok: true, best: true, loss: 0, Wb, Wp: Wb };
  const l = lines.find(x => x.pv[0] === uci);
  if (l) {
    const Wp = winProb(l);
    const loss = Math.max(0, Wb - Wp);
    return { ok: loss <= RETRY_OK, loss, Wb, Wp };
  }
  if (afterLines?.[0]) {
    const a = afterLines[0];
    const Wp = 1 - winProb(a);
    const loss = Math.max(0, Wb - Wp);
    return { ok: loss <= RETRY_OK, loss, Wb, Wp };
  }
  return { ok: false, needEngine: true };
}

// Neue Genauigkeit nach dem Nochmal-Versuchen: Gelöste Fehler zählen mit der
// Genauigkeit des gefundenen Zuges. results: Map(i -> { solved, acc })
export function retryClasses(classes, results) {
  return classes.map((c, i) => {
    const r = results.get(i);
    if (!r?.solved) return c;
    return { ...c, acc: r.acc ?? 100 };
  });
}
