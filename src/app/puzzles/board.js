// Aufgaben-Brett für alle Puzzle-Modi: spielt den Gegnerzug vor, prüft deine
// Züge, zeigt Lösung und Tipps. Für Blind-Taktik und Visualisierung gibt es
// den Tipp-Modus: Züge werden durch Antippen von zwei Feldern eingegeben,
// auch wenn auf dem Brett keine (oder andere) Figuren stehen.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { moveMatches } from './logic.js';

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
const colorName = c => c === 'w' ? 'white' : 'black';

export function dests(chess) {
  const m = new Map();
  for (const mv of chess.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); }
  return m;
}
export const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

/** UCI-Züge ab `fen` in SAN umwandeln */
export function toSan(fen, ucis) {
  const c = new Chess(fen);
  return ucis.map(u => uciMove(c, u).san);
}

/** Züge als lesbare Zugfolge: „12… Sxe4 13. Dxe4“ */
export function lineText(fen, ucis) {
  const c = new Chess(fen);
  let n = +fen.split(' ')[5] || 1;
  const out = [];
  ucis.forEach((u, i) => {
    const w = c.turn() === 'w';
    const san = uciMove(c, u).san;
    out.push(w ? `${n}. ${san}` : i === 0 ? `${n}… ${san}` : san);
    if (!w) n++;
  });
  return out.join(' ');
}

export class PuzzleBoard {
  constructor(el, { coordinates = true } = {}) {
    this.el = el;
    this.cb = {};
    this.cg = Chessground(el, {
      coordinates, animation: { enabled: true, duration: 200 }, highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => this.onUserMove(o, d) } },
      premovable: { enabled: false }, draggable: { showGhost: true },
      drawable: {
        enabled: true, visible: true,
        brushes: {
          good: { key: 'good', color: '#34c38f', opacity: 0.9, lineWidth: 11 },
          bad: { key: 'bad', color: '#f0604d', opacity: 0.9, lineWidth: 11 },
          hint: { key: 'hint', color: '#f2b53a', opacity: 0.9, lineWidth: 11 },
          blue: { key: 'blue', color: '#6f9be8', opacity: 0.9, lineWidth: 11 },
        },
      },
      events: { select: k => this.onSelect(k) },
    });
    this.ro = new ResizeObserver(() => this.cg.redrawAll());
    this.ro.observe(el);
  }

  destroy() { this.ro.disconnect(); this.cg.destroy(); clearTimeout(this.t); }

  /**
   * Aufgabe laden. p = { fen, moves[] }.
   * opts: { delay, blind:{ showMs }, onSolved, onWrong, onStep, keepOrientation }
   */
  load(p, opts = {}) {
    clearTimeout(this.t);
    this.p = p; this.opts = opts; this.cb = opts;
    this.chess = new Chess(p.fen);
    this.ply = 0; this.busy = true; this.done = false; this.tap = null; this.hidden = false;
    this.player = this.chess.turn() === 'w' ? 'b' : 'w';
    this.cg.set({
      fen: p.fen, orientation: colorName(this.player), turnColor: colorName(this.chess.turn()), lastMove: undefined,
      check: false, movable: { color: undefined, dests: new Map() }, drawable: { shapes: [] }, viewOnly: false,
    });
    this.el.classList.remove('pz-hidden');
    this.t = setTimeout(() => {
      this.playOpp();
      this.busy = false;
      if (opts.blind) {
        // Blind: Stellung kurz zeigen, dann verschwinden die Figuren
        this.setTurn(false);
        this.t = setTimeout(() => this.hide(), opts.blind.showMs);
        opts.onShow?.();
      } else this.setTurn();
      this.cb.onTurn?.();
    }, opts.delay ?? 550);
  }

  get toMove() { return this.chess.turn(); }
  get remaining() { return this.p.moves.length - this.ply; }
  get lastSan() { return this.lastMoveSan; }

  playOpp() {
    const m = uciMove(this.chess, this.p.moves[this.ply]); this.ply++;
    this.lastMoveSan = m.san;
    if (!this.hidden) {
      this.cg.move(m.from, m.to);
      if (m.promotion || m.flags.includes('e') || m.flags.includes('k') || m.flags.includes('q')) this.cg.set({ fen: this.chess.fen() });
    }
    this.cb.onStep?.({ by: 'opp', san: m.san });
  }

  setTurn(movable = true) {
    const turn = colorName(this.chess.turn());
    this.cg.set({
      fen: this.hidden ? EMPTY : this.chess.fen(), turnColor: turn, check: !this.hidden && this.chess.inCheck() ? turn : false,
      movable: movable && !this.hidden ? { color: turn, dests: dests(this.chess) } : { color: undefined, dests: new Map() },
    });
    if (this.hidden) this.tapInput(uci => this.tryMove(uci));
  }

  hide() {
    this.hidden = true;
    this.el.classList.add('pz-hidden');
    this.cg.set({ fen: EMPTY, lastMove: undefined, check: false, movable: { color: undefined, dests: new Map() } });
    this.tapInput(uci => this.tryMove(uci));
    this.cb.onHide?.();
  }
  reveal() {
    this.hidden = false; this.tap = null;
    this.el.classList.remove('pz-hidden');
    this.cg.set({ fen: this.chess.fen(), drawable: { shapes: [] } });
  }

  // Tipp-Eingabe: erstes Feld = von, zweites = nach
  tapInput(fn) { this.tap = { fn, from: null }; this.cg.set({ drawable: { shapes: [] } }); }
  onSelect(k) {
    if (!this.tap || this.busy || this.done) return;
    if (!this.tap.from) { this.tap.from = k; this.cg.set({ drawable: { shapes: [{ orig: k, brush: 'blue' }] } }); return; }
    if (k === this.tap.from) { this.tap.from = null; this.cg.set({ drawable: { shapes: [] } }); return; }
    const from = this.tap.from; this.tap.from = null;
    this.cg.set({ drawable: { shapes: [{ orig: from, dest: k, brush: 'blue' }] } });
    // Bauer auf die letzte Reihe: Dame
    const pc = this.tap.chess ? this.tap.chess.get(from) : this.chess.get(from);
    const promo = pc?.type === 'p' && (k[1] === '8' || k[1] === '1') ? 'q' : '';
    this.tap.fn(from + k + promo);
  }

  onUserMove(from, to) {
    const pc = this.chess.get(from);
    const promo = pc?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : '';
    this.tryMove(from + to + promo);
  }

  tryMove(uci) {
    if (this.busy || this.done) return;
    const want = this.p.moves[this.ply];
    let mate = false, legal = true;
    try { const t = new Chess(this.chess.fen()); uciMove(t, uci); mate = t.isCheckmate(); } catch { legal = false; }
    if (legal && moveMatches(uci, want, mate)) {
      const m = uciMove(this.chess, mate ? uci : want); this.ply++;
      this.lastMoveSan = m.san;
      this.cb.onStep?.({ by: 'me', san: m.san });
      if (!this.hidden) this.cg.set({ fen: this.chess.fen(), lastMove: [m.from, m.to], movable: { color: undefined, dests: new Map() }, check: this.chess.inCheck() ? colorName(this.chess.turn()) : false });
      if (mate || this.ply >= this.p.moves.length) { this.done = true; if (this.hidden) this.reveal(); this.cg.set({ movable: { color: undefined } }); return this.cb.onSolved?.(); }
      this.busy = true;
      this.t = setTimeout(() => { this.playOpp(); this.busy = false; this.setTurn(); this.cb.onTurn?.(); }, this.opts.replyDelay ?? 380);
      return;
    }
    // Falsch: Zug zurücknehmen und melden
    const san = legal ? (() => { const t = new Chess(this.chess.fen()); return uciMove(t, uci).san; })() : null;
    this.t = setTimeout(() => { if (!this.done) this.setTurn(); }, 250);
    this.cb.onWrong?.({ uci, san, legal });
  }

  /** Aufgabe als gescheitert beenden und den richtigen Zug als Pfeil zeigen */
  fail(wrongUci) {
    this.done = true; clearTimeout(this.t);
    if (this.hidden) this.reveal();
    const want = this.p.moves[this.ply];
    const shapes = [{ orig: want.slice(0, 2), dest: want.slice(2, 4), brush: 'good' }];
    if (wrongUci && wrongUci !== want) shapes.push({ orig: wrongUci.slice(0, 2), dest: wrongUci.slice(2, 4), brush: 'bad' });
    this.cg.set({ fen: this.chess.fen(), movable: { color: undefined, dests: new Map() }, drawable: { shapes } });
  }

  /** Restliche Lösung Zug für Zug vorspielen */
  playSolution(step = 650) {
    this.done = true; clearTimeout(this.t);
    if (this.hidden) this.reveal();
    this.cg.set({ movable: { color: undefined }, drawable: { shapes: [] } });
    const go = () => {
      if (this.ply >= this.p.moves.length) return this.cb.onSolutionEnd?.();
      const m = uciMove(this.chess, this.p.moves[this.ply]); this.ply++;
      this.cg.move(m.from, m.to);
      this.cg.set({ fen: this.chess.fen(), check: this.chess.inCheck() ? colorName(this.chess.turn()) : false });
      this.t = setTimeout(go, step);
    };
    go();
  }

  /** Tipp: Figur markieren, die ziehen muss (zweiter Tipp: Pfeil) */
  hint(strong = false) {
    const want = this.p.moves[this.ply];
    if (!want) return;
    this.cg.set({ drawable: { shapes: strong ? [{ orig: want.slice(0, 2), dest: want.slice(2, 4), brush: 'hint' }] : [{ orig: want.slice(0, 2), brush: 'hint' }] } });
  }

  /** Nur Stellung zeigen (Visualisierung, Mattbilder-Vorschau) */
  showFen(fen, { orientation, lastMove } = {}) {
    clearTimeout(this.t);
    this.done = false; this.busy = false; this.hidden = false; this.el.classList.remove('pz-hidden');
    this.cg.set({ fen, orientation: orientation || this.cg.state.orientation, lastMove, check: false, movable: { color: undefined, dests: new Map() }, drawable: { shapes: [] } });
  }
  shapes(s) { this.cg.set({ drawable: { shapes: s } }); }
}
