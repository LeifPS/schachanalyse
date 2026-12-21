// Eine Partie gegen einen Bot: Züge, Uhr, Ergebnis, PGN. Ohne DOM.
import { Chess } from 'chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const TIME_CONTROLS = [
  { id: 'none', name: 'Ohne Uhr', base: 0, inc: 0 },
  { id: '3+2', name: '3 + 2', base: 180, inc: 2 },
  { id: '5+3', name: '5 + 3', base: 300, inc: 3 },
  { id: '10+0', name: '10 Min', base: 600, inc: 0 },
  { id: '15+10', name: '15 + 10', base: 900, inc: 10 },
  { id: '30+0', name: '30 Min', base: 1800, inc: 0 },
];

const REASONS = {
  checkmate: 'Schachmatt', stalemate: 'Patt', repetition: 'Stellungswiederholung',
  material: 'zu wenig Material', fifty: '50-Züge-Regel', time: 'Zeit abgelaufen',
  resign: 'Aufgabe', agreed: 'Remis vereinbart', aborted: 'abgebrochen',
};
export const reasonName = r => REASONS[r] || r;

/** Prüft eine FEN; gibt die normalisierte FEN oder null zurück. */
export function validFen(fen) {
  try { const c = new Chess(String(fen || '').trim()); return c.fen(); } catch { return null; }
}

export class Match {
  /**
   * startFen: Ausgangsstellung; pre: SAN-Züge, die zur Ausgangsstellung geführt haben
   * (nur für die Geschichte, die Maia sieht, und für das Eröffnungsbuch);
   * user: 'w' | 'b'; tc: { base, inc } in Sekunden (base 0 = ohne Uhr)
   */
  constructor({ startFen = START_FEN, pre = [], user = 'w', tc = null, now = Date.now } = {}) {
    this.now = now;
    this.user = user;
    this.prehist = [];
    this.preSans = [];
    // Vorgeschichte nachspielen, wenn sie zur Stellung passt
    if (pre.length) {
      const c = new Chess();
      try {
        for (const s of pre) { this.prehist.push(c.fen()); c.move(s); this.preSans.push(s); }
        if (c.fen().split(' ').slice(0, 4).join(' ') !== new Chess(startFen).fen().split(' ').slice(0, 4).join(' ')) { this.prehist = []; this.preSans = []; }
      } catch { this.prehist = []; this.preSans = []; }
    }
    this.c = new Chess(startFen);
    this.startFen = this.c.fen();
    this.plies = []; // { san, uci, fen (vorher), fenAfter, color, ms }
    this.result = null; // { result: '1-0'|'0-1'|'1/2-1/2', reason, winner: 'w'|'b'|null }
    this.tc = tc && tc.base > 0 ? { base: tc.base, inc: tc.inc || 0 } : null;
    this.clock = this.tc ? { w: this.tc.base * 1000, b: this.tc.base * 1000 } : null;
    this.turnStart = null;
  }

  get fen() { return this.c.fen(); }
  get turn() { return this.c.turn(); }
  get userToMove() { return !this.result && this.c.turn() === this.user; }
  get bot() { return this.user === 'w' ? 'b' : 'w'; }
  /** Alle Stellungen ab Grundstellung bzw. Vorgeschichte, inkl. der aktuellen. */
  history() { return [...this.prehist, this.startFen, ...this.plies.map(p => p.fenAfter)]; }
  /** SAN-Züge ab Grundstellung, falls bekannt (sonst nur ab Startstellung). */
  sans() { return [...this.preSans, ...this.plies.map(p => p.san)]; }
  fromStart() { return this.startFen === START_FEN || this.prehist[0] === START_FEN; }

  /** Uhr starten (beim ersten Zug oder nach dem Laden). */
  startClock() { if (this.clock && this.turnStart == null && !this.result) this.turnStart = this.now(); }

  /** Restzeit in ms (läuft für die Seite am Zug mit). */
  timeLeft(color) {
    if (!this.clock) return null;
    let t = this.clock[color];
    if (color === this.c.turn() && this.turnStart != null && !this.result) t -= this.now() - this.turnStart;
    return Math.max(0, t);
  }

  /** Prüft, ob die Zeit abgelaufen ist; setzt dann das Ergebnis. */
  checkFlag() {
    if (!this.clock || this.result) return false;
    const side = this.c.turn();
    if (this.timeLeft(side) > 0) return false;
    this.clock[side] = 0;
    // Wer keine Mattfiguren mehr hat, kann auf Zeit nicht gewinnen
    const other = side === 'w' ? 'b' : 'w';
    const draw = !canMate(this.c, other);
    this.finish(draw ? '1/2-1/2' : other === 'w' ? '1-0' : '0-1', 'time');
    return true;
  }

  /** Zug ausführen (SAN, UCI oder {from,to,promotion}); gibt den chess.js-Zug oder null zurück. */
  move(m) {
    if (this.result) return null;
    if (this.checkFlag()) return null;
    const before = this.c.fen();
    let mv;
    try {
      if (typeof m === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) mv = this.c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      else mv = this.c.move(m);
    } catch { return null; }
    if (!mv) return null;
    let ms = null;
    if (this.clock) {
      const side = mv.color;
      if (this.turnStart != null) { ms = this.now() - this.turnStart; this.clock[side] = Math.max(0, this.clock[side] - ms) + this.tc.inc * 1000; }
      this.turnStart = this.now();
    }
    this.plies.push({ san: mv.san, uci: mv.from + mv.to + (mv.promotion || ''), fen: before, fenAfter: this.c.fen(), color: mv.color, from: mv.from, to: mv.to, captured: mv.captured, ms });
    this.detectEnd();
    return mv;
  }

  detectEnd() {
    const c = this.c;
    if (c.isCheckmate()) return this.finish(c.turn() === 'w' ? '0-1' : '1-0', 'checkmate');
    if (c.isStalemate()) return this.finish('1/2-1/2', 'stalemate');
    if (c.isInsufficientMaterial()) return this.finish('1/2-1/2', 'material');
    if (this.repetitions() >= 3) return this.finish('1/2-1/2', 'repetition');
    if (+c.fen().split(' ')[4] >= 100) return this.finish('1/2-1/2', 'fifty');
    return null;
  }

  repetitions() {
    const key = f => f.split(' ').slice(0, 4).join(' ');
    const cur = key(this.c.fen());
    return [this.startFen, ...this.plies.map(p => p.fenAfter)].filter(f => key(f) === cur).length;
  }

  finish(result, reason) {
    if (this.result) return this.result;
    if (this.clock && this.turnStart != null) { const s = this.c.turn(); this.clock[s] = this.timeLeft(s); }
    this.turnStart = null;
    this.result = { result, reason, winner: result === '1-0' ? 'w' : result === '0-1' ? 'b' : null };
    return this.result;
  }

  resign(color = this.user) { return this.finish(color === 'w' ? '0-1' : '1-0', 'resign'); }
  draw() { return this.finish('1/2-1/2', 'agreed'); }
  abort() { return this.finish('*', 'aborted'); }

  /** Nimmt Züge zurück (Standard: bis der Mensch wieder am Zug ist). */
  undo(n) {
    if (n == null) n = this.c.turn() === this.user ? 2 : 1;
    n = Math.min(n, this.plies.length);
    for (let i = 0; i < n; i++) { this.c.undo(); this.plies.pop(); }
    this.result = null;
    if (this.clock) this.turnStart = this.plies.length ? this.now() : null;
    return n;
  }

  /** Punkte für den Menschen: 1, 0.5, 0 oder null (abgebrochen/läuft). */
  userScore() {
    if (!this.result || this.result.result === '*') return null;
    if (!this.result.winner) return 0.5;
    return this.result.winner === this.user ? 1 : 0;
  }

  pgn(headers = {}) {
    const h = { Event: 'Afterchess gegen Bot', Site: 'Afterchess', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), Round: '-', White: '?', Black: '?', Result: this.result?.result || '*', ...headers };
    if (this.startFen !== START_FEN) { h.SetUp = '1'; h.FEN = this.startFen; }
    if (this.tc) h.TimeControl = `${this.tc.base}+${this.tc.inc}`;
    if (this.result?.reason) h.Termination = reasonName(this.result.reason);
    const head = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join('\n');
    let n = +this.startFen.split(' ')[5] || 1;
    const out = [];
    this.plies.forEach((p, i) => {
      if (p.color === 'w') out.push(`${n}.`);
      else if (i === 0) out.push(`${n}...`);
      out.push(p.san);
      if (p.color === 'b') n++;
    });
    out.push(h.Result);
    return `${head}\n\n${out.join(' ')}\n`;
  }

  /** Zum Speichern (localStorage) und Wiederherstellen nach Neuladen. */
  toJSON() {
    return { startFen: this.startFen, pre: this.preSans, user: this.user, tc: this.tc, moves: this.plies.map(p => p.uci), clock: this.clock, result: this.result };
  }
  static fromJSON(o, now = Date.now) {
    const m = new Match({ startFen: o.startFen, pre: o.pre || [], user: o.user, tc: o.tc, now });
    for (const u of o.moves || []) m.move(u);
    if (o.clock && m.clock) m.clock = { ...o.clock };
    if (m.plies.length) for (const p of m.plies) p.ms = null;
    if (o.result) m.result = o.result;
    m.turnStart = null;
    return m;
  }
}

// Kann `color` theoretisch noch mattsetzen? (für Zeitüberschreitung)
function canMate(c, color) {
  const pcs = [];
  for (const row of c.board()) for (const p of row) if (p && p.color === color && p.type !== 'k') pcs.push(p.type);
  if (!pcs.length) return false;
  if (pcs.some(t => t === 'p' || t === 'q' || t === 'r')) return true;
  return pcs.length >= 2;
}
