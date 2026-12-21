// Gegner und Schiedsrichter für die Trainer. Standard ist Stockfish aus dem
// gemeinsamen Engine-Pool. Das Paket „Spielen gegen Bots“ kann über
// setOpponent() einen menschenähnlicheren Gegner (z. B. Maia) eintragen;
// bewertet wird immer mit Stockfish.
import { getEngine } from '../core/engine-ctl.js';

let custom = null;
/**
 * Eigenen Gegner eintragen.
 * @param {(fen:string, opts:{purpose:'advantage'|'defense'}) => Promise<string|null>} fn  liefert einen UCI-Zug
 */
export function setOpponent(fn) { custom = typeof fn === 'function' ? fn : null; }

const MOVETIME = 900;

/** Stellung bewerten: { score:{cp|mate} aus Sicht der Seite am Zug, best:uci, pv } */
export async function analyse(fen, { movetime = MOVETIME, depth = 18 } = {}) {
  const eng = await getEngine();
  const r = await eng.analyze(fen, { depth, movetime, multipv: 1 });
  const l = r?.lines?.[0];
  if (!l) return { score: null, best: r?.bestmove && r.bestmove !== '(none)' ? r.bestmove : null, pv: [] };
  return { score: l.mate != null ? { mate: l.mate } : { cp: l.cp }, best: l.pv?.[0] || r.bestmove, pv: l.pv || [] };
}

/** Antwortzug des Gegners. `res` = bereits vorhandene Analyse der Stellung (spart Rechenzeit). */
export async function reply(fen, res, purpose) {
  if (custom) {
    try { const u = await custom(fen, { purpose }); if (u) return u; } catch {}
  }
  return res?.best || (await analyse(fen)).best;
}

export const hasCustomOpponent = () => !!custom;
