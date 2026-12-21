// Spielen gegen Bots. Andere Bereiche (Trainer, Lektionen, Analyse) nutzen
// playFrom(fen, opts), um eine Stellung gegen einen Bot auszuspielen.
import { initPlay as init } from './view.js';

let api = null;

export function initPlay(deps) { api = init(deps); return api; }

/** Siehe view.js: Promise mit { outcome, result, reason, score, pgn, accuracy, … }. */
export function playFrom(fen, opts) {
  if (!api) throw new Error('Spielen ist noch nicht bereit');
  return api.playFrom(fen, opts);
}

export { BOTS, botForElo, botById } from './bots.js';

/**
 * Einzelner menschenähnlicher Antwortzug (UCI) für eine Stellung, ohne Oberfläche.
 * Standard: Maia auf Wertung `elo`, Stockfish verhindert Fehler über `guard` Zentibauern
 * (so verteidigt der Gegner zäh wie ein Mensch, schenkt aber nichts her).
 */
export async function botReply(fen, { elo = 1500, guard = 60, bot = null, pre = [] } = {}) {
  const [{ chooseMove }, { Match }, { netFor }] = await Promise.all([import('./brain.js'), import('./match.js'), import('./bots.js')]);
  const b = bot || { id: 'reply', name: 'Bot', elo, kind: 'hybrid', net: netFor(elo), guard };
  const m = new Match({ startFen: fen, pre, user: fen.split(' ')[1] === 'w' ? 'b' : 'w' });
  const r = await chooseMove(m, b);
  return r?.uci || null;
}
