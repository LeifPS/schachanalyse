// Das „Gehirn“ der Bots im Browser: lädt Maia-Netze, fragt Stockfish und
// entscheidet den nächsten Zug.
import { parseNet, forward } from './maia-net.js';
import { encodePlanes, movesWithPolicy } from './encode.js';
import { pickHumanMove, styleBonus } from './bots.js';
import { bookMove } from './book.js';
import { Engine } from '../engine.js';
import { cpOf } from '../classify.js';
import { Chess } from 'chess.js';

const CACHE = 'afterchess-maia-v1';
const nets = new Map();

/** Lädt ein Maia-Netz (1100…1900), einmal heruntergeladen bleibt es im Browser. */
export function loadNet(level) {
  if (!nets.has(level)) {
    const url = `/maia/maia-${level}.bin`;
    const p = (async () => {
      let res = null;
      const cache = self.caches ? await caches.open(CACHE).catch(() => null) : null;
      if (cache) res = await cache.match(url).catch(() => null);
      if (!res) {
        res = await fetch(url);
        if (!res.ok) throw new Error('Maia-Netz konnte nicht geladen werden');
        if (cache) cache.put(url, res.clone()).catch(() => {});
      }
      return parseNet(await res.arrayBuffer());
    })();
    p.catch(() => nets.delete(level));
    nets.set(level, p);
  }
  return nets.get(level);
}

// Kurze Pause, damit der Browser vor der Rechnung noch zeichnen kann
const yieldUi = () => new Promise(r => setTimeout(r, 0));

/** Maia-Vorhersage für die letzte Stellung der Geschichte. */
export async function maiaPredict(history, level) {
  const net = await loadNet(level);
  await yieldUi();
  const out = forward(net, encodePlanes(history));
  return { cands: movesWithPolicy(history[history.length - 1], out.policy), wdl: out.wdl };
}

// ---------- Stockfish für die starken Bots (eigene, kleine Instanz) ----------
let sf = null;
function botEngine() {
  if (!sf) { sf = new Engine('lite', { threads: 1, hash: 32 }); sf.start().catch(() => { sf = null; }); }
  return sf.start().then(() => sf);
}

async function sfSearch(fen, { elo = null, multipv = 1, movetime = 600, depth = null } = {}) {
  const e = await botEngine();
  await e.halt();
  if (elo) { e.send('setoption name UCI_LimitStrength value true'); e.send(`setoption name UCI_Elo value ${Math.max(1320, Math.min(3190, elo))}`); }
  else e.send('setoption name UCI_LimitStrength value false');
  return e.analyze(fen, depth ? { depth, multipv, movetime } : { movetime, multipv });
}

const scoreOf = l => cpOf({ cp: l.cp, mate: l.mate });

/**
 * Nächster Zug des Bots.
 * match: Match-Objekt; bot: aus bots.js; opts.book: Repertoire-Baum (optional)
 * Ergebnis: { uci, why, cands, wdl, think }
 *   why: 'book' | 'policy' | 'blunder' | 'guard' | 'engine' | 'only'
 */
export async function chooseMove(match, bot, { book = null, random = Math.random } = {}) {
  const fen = match.fen;
  const legal = new Chess(fen).moves({ verbose: true });
  if (legal.length === 1) { const m = legal[0]; return { uci: m.from + m.to + (m.promotion || ''), why: 'only', cands: null }; }

  // Eröffnungsbuch aus dem Profil (nur ab Grundstellung)
  if (book && match.fromStart()) {
    const san = bookMove(book, match.sans(), { random });
    if (san) {
      const m = legal.find(x => x.san === san);
      if (m) return { uci: m.from + m.to + (m.promotion || ''), why: 'book', cands: null, san };
    }
  }

  if (bot.kind === 'engine' || bot.kind === 'max') {
    const r = await sfSearch(fen, bot.kind === 'max' ? { movetime: 1500, depth: 22 } : { elo: bot.uciElo, movetime: 700 });
    const top = r.lines[0];
    return { uci: r.bestmove, why: 'engine', cands: null, score: top ? { cp: top.cp, mate: top.mate } : null };
  }

  const ctx = { enemyKing: kingSquare(fen, match.turn === 'w' ? 'b' : 'w') };
  const { cands, wdl } = await maiaPredict(match.history(), bot.net || 1100);
  const pick = pickHumanMove(cands, bot, { random, ctx });

  if (bot.kind === 'hybrid') {
    // Stockfish verhindert grobe Fehler: menschlicher Kandidat nur, wenn er nicht viel schlechter ist
    const r = await sfSearch(fen, { multipv: 6, depth: 13, movetime: 900 });
    const lines = r.lines.filter(l => l?.pv?.length);
    if (lines.length) {
      const best = scoreOf(lines[0]);
      const ok = new Map(lines.filter(l => best - scoreOf(l) <= bot.guard).map(l => [l.pv[0], l]));
      if (ok.has(pick.cand.uci)) return { uci: pick.cand.uci, why: pick.reason, cands, wdl };
      const allowed = cands.filter(c => ok.has(c.uci));
      if (allowed.length) {
        const alt = pickHumanMove(allowed, { ...bot, blunder: 0 }, { random, ctx });
        return { uci: alt.cand.uci, why: 'guard', cands, wdl };
      }
      return { uci: lines[0].pv[0], why: 'guard', cands, wdl };
    }
  }
  return { uci: pick.cand.uci, why: pick.reason, cands, wdl };
}

function kingSquare(fen, color) {
  const c = new Chess(fen);
  for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return null;
}

/** Wahrscheinlichkeit, mit der ein Mensch der Stufe den Zug spielen würde (für „menschlicher Tipp“). */
export async function humanChoices(history, level, n = 3) {
  const { cands } = await maiaPredict(history, level);
  return cands.slice(0, n).map(c => ({ uci: c.uci, san: c.san, p: c.p }));
}

export { styleBonus };
