// Brett für Editor und Training (Chessground + chess.js)
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';

export function makeBoard(el, { orientation = 'white', onMove } = {}) {
  let chess = new Chess();
  let canMove = () => true;
  const cg = Chessground(el, {
    coordinates: true, orientation, animation: { enabled: true, duration: 200 },
    highlight: { lastMove: true, check: true }, premovable: { enabled: false },
    movable: { free: false, showDests: true, events: { after: (o, d) => {
      const p = chess.get(o);
      const promo = p?.type === 'p' && (d[1] === '8' || d[1] === '1') ? 'q' : undefined;
      onMove?.(o + d + (promo || ''));
    } } },
    drawable: { enabled: true, visible: true },
  });
  const ro = new ResizeObserver(() => cg.redrawAll());
  ro.observe(el);

  function set(fen, { last, interactive = true, shapes = [] } = {}) {
    chess = new Chess(fen);
    const dests = new Map();
    const allow = interactive && canMove();
    if (allow) for (const m of chess.moves({ verbose: true })) { if (!dests.has(m.from)) dests.set(m.from, []); dests.get(m.from).push(m.to); }
    const color = chess.turn() === 'w' ? 'white' : 'black';
    cg.set({ fen, turnColor: color, lastMove: last, check: chess.inCheck(), movable: { color: allow ? color : undefined, dests } });
    cg.setAutoShapes(shapes);
  }
  return {
    cg, set,
    orient(o) { cg.set({ orientation: o }); },
    gate(fn) { canMove = fn; },
    shapes(s) { cg.setAutoShapes(s); },
    destroy() { ro.disconnect(); cg.destroy(); },
  };
}

// uci → Pfeil
export const arrow = (uci, brush = 'green') => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
