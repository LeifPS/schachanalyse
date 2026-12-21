import { Chess } from 'chess.js';

// Baut plies wie die App (fen vorher, uci, san, fenAfter, color, captured) aus SAN-Zügen.
export function makePlies(sans, startFen) {
  const c = new Chess(startFen);
  return sans.map(san => {
    const fen = c.fen();
    const m = c.move(san);
    return { fen, uci: m.from + m.to + (m.promotion || ''), san: m.san, fenAfter: c.fen(), color: m.color, captured: m.captured };
  });
}

// Engine-Ergebnis für eine Stellung: line(uci, cp) bzw. line(uci, null, mate)
export const line = (uci, cp, mate, depth = 20, rest = []) => ({ pv: [uci, ...rest], cp: mate == null ? cp : undefined, mate: mate ?? undefined, depth });
export const ev = (...lines) => ({ lines });
