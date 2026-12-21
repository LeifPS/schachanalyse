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
