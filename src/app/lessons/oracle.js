// Gegner und Schiedsrichter für die Drills: zuerst die Lichess-Tablebase (bis 7 Steine,
// perfektes Spiel), sonst Stockfish im Browser.
import { Chess } from 'chess.js';
import { getEngine } from '../core/engine-ctl.js';
import { pieceCount, verdictFromTb, verdictFromEngine } from './core.js';
import { probe } from '../explorer/tablebase.js';

// Tablebase-Abfrage über das Explorer-Modul (Worker-Proxy mit Cache, sonst direkt).
// null bei mehr als 7 Steinen, Rochaderecht oder Fehler.
export async function tbProbe(fen) {
  if (pieceCount(fen) > 7 || fen.split(' ')[2] !== '-') return null;
  try { return await probe(fen); } catch { return null; }
}

async function engineLine(fen, depth = 16) {
  const eng = await getEngine();
  const r = await eng.analyze(fen, { depth, multipv: 1 });
  const l = r?.lines?.[0];
  return { cp: l?.cp, mate: l?.mate, best: r?.bestmove };
}

// Urteil über eine Stellung aus Sicht von `player` ('w'/'b'): 'win' | 'draw' | 'loss' | null
// plus der beste Zug für die Seite am Zug. source: 'tb' oder 'sf'.
export async function judge(fen, player) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { verdict: c.turn() === player ? 'loss' : 'win', best: null, source: 'rule' };
  if (c.isDraw() || c.isStalemate()) return { verdict: 'draw', best: null, source: 'rule' };
  const toMove = c.turn() === player;
  const tb = await tbProbe(fen);
  if (tb && tb.category) {
    return { verdict: verdictFromTb(tb.category, toMove), best: tb.moves?.[0]?.uci || null, moves: tb.moves, dtm: tb.dtm, dtz: tb.dtz, source: 'tb' };
  }
  try {
    const e = await engineLine(fen);
    return { verdict: verdictFromEngine(e, toMove), best: e.best, mate: e.mate, cp: e.cp, source: 'sf' };
  } catch {
    return { verdict: null, best: null, source: 'none' };
  }
}

// Zug des Gegners: Tablebase-Bestzug (zögert den Verlust am längsten hinaus), sonst Stockfish
export async function opponentMove(fen) {
  const tb = await tbProbe(fen);
  if (tb?.moves?.length) return tb.moves[0].uci;
  const e = await engineLine(fen, 14);
  return e.best && e.best !== '(none)' ? e.best : null;
}
