// „Deine Partien“: eigener Eröffnungsbaum aus den chess.com-Partien des Spielerprofils.
// Rein (ohne DOM/Netz): build(records) -> tree, lookup(tree, fen, color) -> Züge mit Ergebnis.
import { Chess } from 'chess.js';
import { bookKey } from './key.js';

// records: [{ color: 'white'|'black', res: 'win'|'draw'|'loss', line: [san…], url, end, oppName, oppRating, rating }]
export function buildTree(records, { plies = 12 } = {}) {
  const tree = { white: new Map(), black: new Map() };
  for (const r of records || []) {
    if (!r?.line?.length || !tree[r.color]) continue;
    const c = new Chess();
    for (let i = 0; i < Math.min(plies, r.line.length); i++) {
      const key = bookKey(c.fen());
      let m;
      try { m = c.move(r.line[i]); } catch { break; }
      let pos = tree[r.color].get(key);
      if (!pos) tree[r.color].set(key, (pos = new Map()));
      let e = pos.get(m.lan);
      if (!e) pos.set(m.lan, (e = { uci: m.lan, san: m.san, win: 0, draw: 0, loss: 0, games: 0, last: null }));
      e[r.res] = (e[r.res] || 0) + 1;
      e.games++;
      if (!e.last || (r.end || 0) > (e.last.end || 0)) e.last = { url: r.url || null, end: r.end || 0, opp: r.oppName || '', oppRating: r.oppRating ?? null, res: r.res };
    }
  }
  return tree;
}

// color: aus wessen Sicht (deine Partien mit Weiß / mit Schwarz); null = beide zusammen
export function lookup(tree, fen, color = null) {
  const key = bookKey(fen);
  const maps = color ? [tree[color]] : [tree.white, tree.black];
  const agg = new Map();
  for (const t of maps) {
    const pos = t?.get(key);
    if (!pos) continue;
    for (const e of pos.values()) {
      const a = agg.get(e.uci);
      if (!a) agg.set(e.uci, { ...e });
      else { a.win += e.win; a.draw += e.draw; a.loss += e.loss; a.games += e.games; if ((e.last?.end || 0) > (a.last?.end || 0)) a.last = e.last; }
    }
  }
  const moves = [...agg.values()].sort((a, b) => b.games - a.games);
  const total = moves.reduce((s, m) => s + m.games, 0);
  if (!total) return null;
  for (const m of moves) { m.share = m.games / total; m.score = (m.win + m.draw / 2) / m.games; }
  return { total, moves };
}

// Abweichungen vom Buch: wo du (am Zug) etwas spielst, das Spieler deiner Stärke deutlich besser lösen.
// book: Ergebnis von query() für dieselbe Stellung; mine: lookup() mit deiner Farbe.
export function compareWithBook(mine, book, turn) {
  if (!mine || !book) return null;
  const sc = m => { const s = (m.white + m.draws / 2) / m.games; return turn === 'w' ? s : 1 - s; };
  const bookTop = book.moves.filter(m => m.games >= 20).sort((a, b) => sc(b) - sc(a))[0];
  const mostMine = mine.moves[0];
  if (!bookTop || !mostMine) return null;
  const inBook = book.moves.find(m => m.uci === mostMine.uci);
  return {
    yours: mostMine, yoursInBook: inBook || null, bookBest: bookTop,
    gap: inBook ? sc(bookTop) - sc(inBook) : null,
    rare: !inBook || inBook.share < 0.03,
  };
}
