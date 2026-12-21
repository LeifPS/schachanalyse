// Trainer aus eigenen Partien: Aus jeder analysierten Partie entstehen Übungen
// für sechs Trainer (wie bei Aimchess). Reine Logik ohne DOM, läuft auch unter
// `node --test`. Eingabe: Partie (gameFromPgn), Engine-Bewertungen (evals) und
// die gespeicherten Fehler-Tags (tags.js).
import { Chess } from 'chess.js';
import { winProb, flip } from '../classify.js';

export const TRAINERS = {
  advantage: {
    name: 'Vorteil verwerten', short: 'Vorteil',
    goal: 'Du stehst klar besser. Bring den Vorteil gegen Stockfish nach Hause.',
    why: 'Gewonnene Stellungen nicht zu gewinnen kostet die meisten Punkte.',
  },
  defense: {
    name: 'Verteidiger', short: 'Verteidigung',
    goal: 'Du stehst schlechter. Halte die Stellung gegen Stockfish zusammen.',
    why: 'Zähe Verteidigung rettet halbe und ganze Punkte.',
  },
  blunder: {
    name: 'Patzer-Verhinderer', short: 'Patzer',
    goal: 'Erst siehst du, wie dein Zug bestraft wird. Dann findest du den sicheren Zug.',
    why: 'Wer die Drohung des Gegners sieht, patzt nicht mehr.',
  },
  intuition: {
    name: 'Intuition', short: 'Intuition',
    goal: 'Vier Züge, einer davon ist ein Fehler. Finde ihn schnell.',
    why: 'Ein Gefühl für gefährliche Züge spart Zeit am Brett.',
  },
  time: {
    name: 'Zeit-Trainer', short: 'Zeit',
    goal: 'Stellungen, in denen du in Zeitnot oder zu schnell gepatzt hast. Löse sie mit Uhr.',
    why: 'Unter Zeitdruck richtig entscheiden lernt man nur unter Zeitdruck.',
  },
  mix: {
    name: '360', short: '360',
    goal: 'Ein Mix aus allen Trainern, gewichtet nach deinen Schwächen.',
    why: 'Alles auf einmal, wie in einer echten Partie.',
  },
};
export const KINDS = ['advantage', 'defense', 'blunder', 'intuition', 'time'];

// Grenzen in Zentibauern (aus Sicht der Seite am Zug)
export const ADV = { min: 200, max: 900 };
export const DEF = { min: -650, max: -150 };
const MIN_PLY = 14;         // Eröffnung auslassen
const RUN_GAP = 6;          // neue Phase nach so vielen Halbzügen ohne Vorteil
const PER_GAME = 2;         // höchstens so viele Stellungen je Trainer und Partie
const GOOD = 0.06;          // „guter Zug“: höchstens so viel Gewinnchance unter dem besten

const mainLine = ev => (ev?.lines?.[0] && (ev.lines[0].cp != null || ev.lines[0].mate != null) ? ev.lines[0] : null);
const scoreOf = l => (l.mate != null ? { mate: l.mate } : { cp: l.cp });

/** Zug in UCI ausführen, Ergebnis-Stellung (FEN) oder null */
export function play(fen, uci) {
  const c = new Chess(fen);
  try { c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch { return null; }
  return c.fen();
}
export function sanOf(fen, uci) {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return null; }
}

/** Gewinnchance aus meiner Sicht für jede Stellung i (vor Halbzug i). null, wenn unbekannt. */
export function myWins(game, evals, side) {
  const me = side === 'white' ? 'w' : 'b';
  const n = game.plies.length;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const ev = evals[i];
    const l = mainLine(ev);
    const s = l ? scoreOf(l) : ev?.terminal || null;
    if (!s) { out.push(null); continue; }
    const fen = i < n ? game.plies[i].fen : game.plies[n - 1]?.fenAfter;
    const stm = fen?.split(' ')[1];
    out.push(winProb(stm === me ? s : flip(s)));
  }
  return out;
}

/** Zusammenhängende Abschnitte, in denen `ok(i)` für meine Züge gilt. Gibt den ersten Index je Abschnitt. */
function runStarts(idx, ok) {
  const starts = [];
  let last = -99;
  for (const i of idx) {
    if (!ok(i)) continue;
    if (i - last > RUN_GAP) starts.push(i);
    last = i;
  }
  return starts;
}

const base = (type, rec, game, i) => ({
  id: `${type}:${rec.id}:${i}`, type, gid: rec.id, i,
  fen: game.plies[i].fen, color: rec.side,
  opp: rec.side === 'white' ? rec.black : rec.white, date: rec.date || '', move: Math.floor(i / 2) + 1,
  gameMove: game.plies[i].san, gameUci: game.plies[i].uci,
});

/**
 * Alle Übungen einer Partie.
 * @param {Object} rec   IndexedDB-Eintrag `tags|…` (id, side, tags, white, black, date, result)
 * @param {Object} game  gameFromPgn(rec.pgn)
 * @param {Array} evals  Engine-Ergebnisse je Stellung (findAnalysis(...).evals), darf fehlen
 */
export function exercisesFromGame(rec, game, evals) {
  if (!rec?.side || !game?.plies?.length) return [];
  const me = rec.side === 'white' ? 'w' : 'b';
  const out = [];
  const tags = (rec.tags || []).filter(t => t.color === rec.side);
  const mineIdx = game.plies.map((p, i) => (p.color === me ? i : -1)).filter(i => i >= MIN_PLY);
  const won = rec.result === (rec.side === 'white' ? '1-0' : '0-1');

  if (evals?.length) {
    const W = myWins(game, evals, rec.side);
    const cpAt = i => { const l = mainLine(evals[i]); return l && l.mate == null ? l.cp : null; };
    const later = (i, k = 24) => W.slice(i + 1, i + 1 + k).filter(v => v != null);

    // Vorteil verwerten: klarer Vorteil, aber kein Matt in Sicht
    const adv = runStarts(mineIdx, i => { const cp = cpAt(i); return cp != null && cp >= ADV.min && cp <= ADV.max; })
      .map(i => {
        const lw = later(i), drop = lw.length ? W[i] - Math.min(...lw) : 0;
        // Vorrang: Vorteil später verspielt, Partie nicht gewonnen
        return { ...base('advantage', rec, game, i), cp: cpAt(i), w: +W[i].toFixed(3), slipped: +Math.max(0, drop).toFixed(3), prio: +(Math.max(0, drop) + (won ? 0 : 0.3) + 0.05).toFixed(3) };
      })
      .sort((a, b) => b.prio - a.prio).slice(0, PER_GAME);
    out.push(...adv);

    // Verteidiger: klar schlechter, aber nicht verloren
    const def = runStarts(mineIdx, i => { const cp = cpAt(i); return cp != null && cp >= DEF.min && cp <= DEF.max; })
      .map(i => {
        const lw = later(i), drop = lw.length ? W[i] - Math.min(...lw) : 0;
        return { ...base('defense', rec, game, i), cp: cpAt(i), w: +W[i].toFixed(3), slipped: +Math.max(0, drop).toFixed(3), prio: +(Math.max(0, drop) + 0.05).toFixed(3) };
      })
      .sort((a, b) => b.prio - a.prio).slice(0, PER_GAME);
    out.push(...def);
  }

  for (const t of tags) {
    if (!t.best || !t.fen) continue;
    const i = t.i;
    if (!game.plies[i] || game.plies[i].fen !== t.fen) continue; // Tag passt nicht zur Partie
    const tagBase = { ...base('x', rec, game, i), played: t.uci, playedSan: t.move, best: t.best, alt: t.alt || null, bestPv: t.bestPv || [], loss: t.loss, wb: t.wb ?? null, motif: t.motif, phase: t.phase };

    // Patzer-Verhinderer: mein Zug hat etwas zugelassen, und die Strafe ist bekannt
    const allowed = !['gegnerfehler', 'figur_verpasst', 'gabel_verpasst', 'fesselung_verpasst', 'matt_verpasst'].includes(t.motif);
    if (allowed && t.loss >= 0.15 && t.refut?.[0] && t.uci !== t.best) {
      const fenAfter = play(t.fen, t.uci);
      if (fenAfter && play(fenAfter, t.refut[0])) {
        out.push({ ...tagBase, id: `blunder:${rec.id}:${i}`, type: 'blunder', fenAfter, punish: t.refut[0], punishPv: t.refut.slice(0, 4), prio: +t.loss.toFixed(3) });
      }
    }

    // Intuition: der gespielte Fehler zwischen guten Zügen
    if (t.loss >= 0.12 && evals?.[i]?.lines?.length >= 2) {
      const lines = evals[i].lines.filter(l => l?.pv?.[0] && (l.cp != null || l.mate != null));
      const wBest = lines.length ? winProb(scoreOf(lines[0])) : 0;
      const goods = [];
      for (const l of lines) {
        const u = l.pv[0];
        if (u === t.uci || goods.includes(u)) continue;
        if (wBest - winProb(scoreOf(l)) <= GOOD) goods.push(u);
      }
      if (goods.length >= 2 || (goods.length >= 1 && t.loss >= 0.25)) {
        const options = shuffle([t.uci, ...goods.slice(0, 3)], seed(`${rec.id}:${i}`));
        out.push({ ...tagBase, id: `intuition:${rec.id}:${i}`, type: 'intuition', options, prio: +t.loss.toFixed(3) });
      }
    }

    // Zeit-Trainer: Fehler in Zeitnot oder aus der Hüfte geschossen
    const hasty = t.flags?.includes('hastig'), trouble = t.flags?.includes('zeitnot');
    if ((hasty || trouble) && t.loss >= 0.1) {
      out.push({
        ...tagBase, id: `time:${rec.id}:${i}`, type: 'time', mode: trouble ? 'zeitnot' : 'hastig',
        spent: t.spent, left: t.left, limit: timeLimit(t), think: trouble ? 0 : 5, prio: +t.loss.toFixed(3),
      });
    }
  }
  return out;
}

/** Bedenkzeit für eine Zeit-Aufgabe in Sekunden */
export function timeLimit(t) {
  if (t.flags?.includes('zeitnot')) return Math.round(Math.max(6, Math.min(20, (t.left ?? 10) * 1.5)));
  return 30;
}

// ---------- kleine Zufallshilfen (reproduzierbar) ----------
export function seed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
export function shuffle(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
