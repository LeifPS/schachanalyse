// Eine analysierte Partie der App in einen Insights-Datensatz übersetzen (ohne DOM).
// Eingang: Partie aus gameFromPgn, Ergebnis von review(), Seite des Nutzers.
import { gameCounts, timeClassOf } from './metrics.js';
import { timeControl, spentTimes } from '../tags.js';

const scoreFor = (result, side) =>
  result === '1/2-1/2' ? 0.5 : result === '1-0' ? (side === 'w' ? 1 : 0) : result === '0-1' ? (side === 'b' ? 1 : 0) : null;

export function siteOf(game) {
  const s = `${game.headers?.Site || ''} ${game.id || ''}`;
  return /lichess/i.test(s) || /^li-/.test(game.id || '') ? 'lichess' : 'chess.com';
}

// Auf Zeit verloren? chess.com: "X won on time", Lichess: Termination "Time forfeit"
export function lostOnTime(game, score) {
  if (score !== 0) return false;
  const t = game.headers?.Termination || '';
  return /on time|time forfeit/i.test(t);
}

/**
 * @returns {null | { id, date, tc, site, rating, side, score, counts, opening, plies, moments }}
 *  moments: markante Stellen für die Detailansichten (Halbzug-Index + Art)
 */
export function recordFromReview(game, rv, side /* 'white' | 'black' */) {
  if (!rv?.classes || !rv.winsWhite || !game.plies.length) return null;
  const s = side === 'white' ? 'w' : side === 'black' ? 'b' : null;
  if (!s) return null;
  const tc = timeControl(game.headers);
  const tclass = timeClassOf(tc) || 'daily';
  const score = scoreFor(game.result, s);
  const times = tc ? spentTimes(game) : null;
  const clocks = times && times.some(t => t.left != null) ? times.map(t => t.left) : null;
  const npm = rv.phases.map(p => (p === 'end' ? 0 : 99));
  const firstColor = game.plies[0].color;
  const counts = gameCounts({
    wins: rv.winsWhite, side: s, firstColor, npm, clocks, tc: clocks ? tc : null, score,
    timeout: lostOnTime(game, score),
  });
  const elo = +(s === 'w' ? game.white.elo : game.black.elo) || null;
  const moments = momentsOf(game, rv, s, clocks, tc);
  return {
    id: game.id, date: game.date || null, tc: tclass, site: siteOf(game), rating: elo, side, score,
    opp: s === 'w' ? game.black.name : game.white.name,
    opening: rv.opening ? rv.opening[1] : null, plies: game.plies.length, counts, moments,
  };
}

// Markante Momente: größter eigener Patzer, verpasste Strafe, beste Stellung (für Verwertung),
// schlechteste Stellung (für Verteidigung), Fehler in Zeitnot, Endspielfehler, Stand nach Zug 12.
function momentsOf(game, rv, s, clocks, tc) {
  const W = rv.winsWhite.map(v => (v == null ? null : s === 'w' ? v : 1 - v));
  const out = [];
  let best = null, worst = null, myMoves = 0;
  const limit = tc ? Math.max(10, tc.base * 0.1) : null;
  game.plies.forEach((p, i) => {
    const b = W[i], a = W[i + 1];
    if (b == null || a == null) return;
    if (p.color !== s) {
      if (a - b >= 0.2 && a >= 0.5 && W[i + 2] != null && a - W[i + 2] >= 0.1) out.push({ i: i + 1, k: 'unpunished', loss: +(a - W[i + 2]).toFixed(3), san: game.plies[i + 1]?.san });
      return;
    }
    myMoves++;
    const loss = b - a;
    if (loss >= 0.2) out.push({ i, k: 'blunder', loss: +loss.toFixed(3), san: p.san });
    if (loss >= 0.1 && rv.phases[i] === 'end') out.push({ i, k: 'endErr', loss: +loss.toFixed(3), san: p.san });
    if (loss >= 0.1 && limit != null && clocks && (i >= 2 ? clocks[i - 2] : tc.base) != null && (i >= 2 ? clocks[i - 2] : tc.base) <= limit) out.push({ i, k: 'rushErr', loss: +loss.toFixed(3), san: p.san });
    if (loss >= 0.1 && b >= 0.8) out.push({ i, k: 'convErr', loss: +loss.toFixed(3), san: p.san });
    if (myMoves === 12) out.push({ i: i + 1, k: 'edge', w: +a.toFixed(3) });
    if (!best || b > best.w) best = { i, w: b };
    if (!worst || b < worst.w) worst = { i, w: b };
  });
  if (best) out.push({ ...best, k: 'peak', w: +best.w.toFixed(3) });
  if (worst) out.push({ ...worst, k: 'low', w: +worst.w.toFixed(3) });
  return out;
}
