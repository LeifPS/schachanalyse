// Fehler-Tagging: Jeder deiner Fehler bekommt ein Motiv (warum es schiefging),
// die Partiephase und die Bedenkzeit. Reine Logik auf Basis von chess.js und den
// Engine-Linien, die schon in der Analyse stehen. Keine zusätzliche Engine-Arbeit.
import { Chess } from 'chess.js';
import { winProb } from './classify.js';
import { idbSet } from './store.js';

export const MOTIVES = {
  matt_verpasst: { name: 'Matt verpasst', hint: 'Es gab ein Matt, du hast es nicht gespielt.' },
  matt_erlaubt: { name: 'Mattdrohung übersehen', hint: 'Dein Zug erlaubt ein Matt.' },
  grundreihe: { name: 'Grundreihenmatt', hint: 'Die eigene oder gegnerische Grundreihe war das Problem.' },
  haengend: { name: 'Hängende Figur', hint: 'Dein Zug lässt eine Figur oder einen Bauern ungedeckt stehen.' },
  figur_verpasst: { name: 'Figurengewinn verpasst', hint: 'Du hättest Material gewinnen können.' },
  gabel_erlaubt: { name: 'Gabel erlaubt', hint: 'Der Gegner greift mit einem Zug zwei Ziele an.' },
  gabel_verpasst: { name: 'Gabel verpasst', hint: 'Du hättest zwei Ziele gleichzeitig angreifen können.' },
  fesselung_verpasst: { name: 'Fesselung verpasst', hint: 'Eine Fesselung oder ein Spieß war möglich.' },
  gegnerfehler: { name: 'Gegnerfehler nicht genutzt', hint: 'Der Gegner hat gepatzt, du hast es nicht ausgenutzt.' },
  sonst: { name: 'Stellungsfehler', hint: 'Kein klares Muster, die Stellung wurde einfach schlechter.' },
};

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const val = t => VAL[t] ?? 0;
const other = c => (c === 'w' ? 'b' : 'w');
const sqOf = (f, r) => 'abcdefgh'[f] + (r + 1);

// Wie viel Material gewinnt ein Schlagzug netto (einfache Tauschrechnung, ein Rückschlag)?
function captureNet(fen, uci) {
  const c = new Chess(fen);
  let m;
  try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return 0; }
  if (!m.captured) return 0;
  const recapture = c.attackers(m.to, other(m.color)).length > 0;
  return val(m.captured) - (recapture ? val(m.piece) : 0);
}

// Greift die Figur auf `from` mindestens zwei lohnende Ziele an? (Gabel)
// Lohnend: König (Schach), höherwertige Figur, oder ungedeckte Figur ab Läufer/Springer.
function forkTargets(fen, from) {
  const c = new Chess(fen);
  const me = c.get(from);
  if (!me) return 0;
  const foe = other(me.color);
  let n = 0;
  for (const row of c.board()) for (const p of row) {
    if (!p || p.color !== foe) continue;
    if (!c.attackers(p.square, me.color).includes(from)) continue;
    const covered = c.attackers(p.square, foe).length > 0;
    if (p.type === 'k' || val(p.type) > val(me.type) || (!covered && val(p.type) >= 3)) n++;
  }
  return n;
}

// Zug ausführen und Stellung danach liefern
function after(fen, uci) {
  const c = new Chess(fen);
  try { c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; }
  return c;
}

// Fesselung/Spieß: Ein Läufer, Turm oder eine Dame zielt auf eine Figur, hinter der
// der König oder eine wertvollere Figur steht.
const DIRS = { b: [[1, 1], [1, -1], [-1, 1], [-1, -1]], r: [[1, 0], [-1, 0], [0, 1], [0, -1]] };
DIRS.q = [...DIRS.b, ...DIRS.r];
function pinOrSkewer(fen, uci) {
  const c = after(fen, uci);
  if (!c) return false;
  const p = c.get(uci.slice(2, 4));
  if (!p || !DIRS[p.type]) return false;
  const f0 = 'abcdefgh'.indexOf(uci[2]), r0 = +uci[3] - 1;
  for (const [df, dr] of DIRS[p.type]) {
    let f = f0 + df, r = r0 + dr, first = null;
    while (f >= 0 && f < 8 && r >= 0 && r < 8) {
      const q = c.get(sqOf(f, r));
      if (q) {
        if (q.color === p.color) break;
        if (!first) first = q;
        else {
          if (val(first.type) >= 3 && (q.type === 'k' || val(q.type) > val(first.type))) return true;
          break;
        }
      }
      f += df; r += dr;
    }
  }
  return false;
}

// Spielt die Linie bis zum Matt und prüft, ob es ein Grundreihenmatt ist
function isBackRankMate(fen, pv) {
  const c = new Chess(fen);
  let last = null;
  for (const u of pv.slice(0, 10)) {
    try { last = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { return false; }
    if (c.isCheckmate()) break;
  }
  if (!c.isCheckmate() || !last) return false;
  const loser = c.turn();
  let ks = null;
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === loser) ks = p.square;
  if (!ks) return false;
  const home = loser === 'w' ? '1' : '8';
  return ks[1] === home && ['r', 'q'].includes(last.piece) && last.to[1] === home;
}

// ---- Zeit ----
function secs(s) {
  if (!s) return null;
  const p = s.split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
}
// { base, inc } aus dem TimeControl-Header ("600+5", "180"); Tagespartien: null
export function timeControl(headers) {
  const tc = headers?.TimeControl;
  if (!tc || tc.includes('/')) return null;
  const [b, i] = tc.split('+');
  return { base: +b || 0, inc: +i || 0 };
}
// Bedenkzeit je Halbzug in Sekunden (null, wenn keine Uhr in der Partie steht)
export function spentTimes(game) {
  const tc = timeControl(game.headers);
  const prev = { w: tc?.base ?? null, b: tc?.base ?? null };
  return game.plies.map(p => {
    const left = secs(p.clock);
    if (left == null) return { spent: null, left: null };
    const before = prev[p.color];
    prev[p.color] = left;
    if (before == null) return { spent: null, left };
    return { spent: Math.max(0, before - left + (tc?.inc || 0)), left };
  });
}

// ---- Motiv eines einzelnen Fehlers ----
export function motifOf(ply, c, evAfter) {
  const fen = ply.fen;
  const me = ply.color;
  const best = c.best;
  const refut = evAfter?.lines?.[0]?.pv || [];
  const bestPv = c.bestPv || [];
  const missedMate = c.bestScore.mate > 0 && !(c.playedScore.mate > 0);
  const allowedMate = c.playedScore.mate != null && c.playedScore.mate <= 0 && !(c.bestScore.mate < 0);
  if (missedMate) {
    return bestPv.length && isBackRankMate(fen, bestPv) ? 'grundreihe' : 'matt_verpasst';
  }
  if (allowedMate) {
    return refut.length && isBackRankMate(ply.fenAfter, refut) ? 'grundreihe' : 'matt_erlaubt';
  }
  // Was passiert nach meinem Zug? Die stärkste Antwort der Engine ist `refut[0]`.
  if (refut[0]) {
    const net = captureNet(ply.fenAfter, refut[0]);
    if (net >= 2) return 'haengend';
    const a = after(ply.fenAfter, refut[0]);
    if (a && forkTargets(a.fen(), refut[0].slice(2, 4)) >= 2) return 'gabel_erlaubt';
  }
  // Was hätte ich besser gemacht?
  if (best) {
    if (captureNet(fen, best) >= 2) return 'figur_verpasst';
    const a = after(fen, best);
    if (a && forkTargets(a.fen(), best.slice(2, 4)) >= 2) return 'gabel_verpasst';
    if (pinOrSkewer(fen, best)) return 'fesselung_verpasst';
  }
  return c.cls === 'V' ? 'gegnerfehler' : 'sonst';
}

export const ERROR_CLASSES = ['C', 'D', 'F', 'V'];

// Alle Fehler einer Partie als Liste. `side` = 'white' | 'black' | null (null: beide Seiten)
export function tagGame(game, evals, rv, side = null) {
  if (!rv?.classes) return null;
  const times = spentTimes(game);
  const tc = timeControl(game.headers);
  const tags = [];
  game.plies.forEach((ply, i) => {
    const c = rv.classes[i];
    if (!ERROR_CLASSES.includes(c.cls)) return;
    const col = ply.color === 'w' ? 'white' : 'black';
    if (side && side !== col) return;
    const bestPv = evals[i].lines[0]?.pv || [];
    let motif;
    try { motif = motifOf(ply, { ...c, bestPv }, evals[i + 1]); } catch { motif = 'sonst'; }
    // Zweite Lösung: gleichwertiger Alternativzug (für Trainingsaufgaben)
    const l0 = evals[i].lines[0], l1 = evals[i].lines[1];
    const alt = l1 && l0 && l1.pv[0] !== l0.pv[0] && Math.abs(winProb(l0) - winProb(l1)) <= 0.03 ? l1.pv[0] : null;
    const t = times[i];
    const flags = [];
    if (t.spent != null) {
      if (t.spent <= 2) flags.push('hastig');
      if (t.spent >= 40) flags.push('lang');
      if (tc && t.left != null && t.left <= Math.max(15, tc.base * 0.08)) flags.push('zeitnot');
    }
    tags.push({
      i, move: ply.san, color: col, cls: c.cls, motif, phase: rv.phases[i],
      loss: +c.loss.toFixed(3), spent: t.spent, left: t.left, flags,
      fen: ply.fen, uci: ply.uci, best: c.best, alt, bestPv: bestPv.slice(0, 6),
      refut: (evals[i + 1]?.lines?.[0]?.pv || []).slice(0, 5), wb: +c.Wbefore.toFixed(3), wa: +c.Wafter.toFixed(3),
      mb: c.bestScore.mate ?? null, mp: c.playedScore.mate ?? null,
    });
  });
  return tags;
}

// Welche Seite bin ich in dieser Partie? (chess.com-Benutzername aus den Metadaten)
export function mySide(game) {
  const me = (game.meta?.user || '').toLowerCase();
  if (!me) return null;
  if (game.white.name.toLowerCase() === me) return 'white';
  if (game.black.name.toLowerCase() === me) return 'black';
  return null;
}

// Kennzahlen einer Partie aus meiner Sicht (für Fortschritt und Eröffnungs-Bericht)
export function gameSummary(game, rv, side) {
  if (!side || !rv?.classes) return null;
  const me = side === 'white' ? 'w' : 'b';
  const mine = i => game.plies[i].color === me;
  const sum = rv.summary?.[me] || {};
  let openLoss = 0, openMoves = 0;
  game.plies.forEach((p, i) => { if (mine(i) && rv.phases[i] === 'open' && rv.classes[i].cls !== 'book') { openLoss += rv.classes[i].loss; openMoves++; } });
  const j = rv.phases.findIndex(ph => ph !== 'open');
  const wj = rv.winsWhite[j < 0 ? rv.winsWhite.length - 1 : j];
  const wOpen = wj == null ? null : +(side === 'white' ? wj : 1 - wj).toFixed(3);
  const r = game.result;
  let score = null;
  if (r === '1/2-1/2') score = 0.5; else if (r === '1-0') score = side === 'white' ? 1 : 0; else if (r === '0-1') score = side === 'black' ? 1 : 0;
  const elo = side === 'white' ? game.white.elo : game.black.elo;
  const errs = rv.classes.filter((c, i) => mine(i) && ['C', 'D', 'F', 'V'].includes(c.cls)).length;
  const n = game.plies.filter((_, i) => mine(i)).length;
  return { acc: sum.acc ?? null, est: sum.elo ?? null, elo: elo ? +elo : null, openLoss: +openLoss.toFixed(3), openMoves, wOpen, score, errs, n };
}

// Tags samt Partie-Infos speichern (Grundlage für Training, Fortschritt und Eröffnungs-Bericht)
export async function saveGameTags(game, rv, tags, side) {
  await idbSet(`tags|${game.id}`, {
    id: game.id, side, tags, ts: Date.now(), date: game.date, user: game.meta?.user || null,
    white: game.white.name, black: game.black.name, result: game.result,
    opening: rv.opening ? rv.opening[1] : null, tc: game.headers?.TimeControl || null,
    sum: gameSummary(game, rv, side),
    pgn: game.pgn, meta: { user: game.meta?.user || null, id: game.id },
  });
}
