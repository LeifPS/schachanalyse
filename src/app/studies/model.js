// Eigene Studien: Kapitel mit Zugbaum (Varianten), Kommentaren, Zeichen und Pfeilen.
// Reine Logik (testbar). Knoten: { fen, san, uci, comment, nag, shapes, children: [] }.
// Ein Pfad ist eine Liste von Kind-Indizes ab der Wurzel; [] = Startstellung.
import { Chess } from 'chess.js';

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const NAGS = [
  { id: 1, s: '!', name: 'Guter Zug' }, { id: 2, s: '?', name: 'Fehler' }, { id: 3, s: '!!', name: 'Brillant' },
  { id: 4, s: '??', name: 'Patzer' }, { id: 5, s: '!?', name: 'Interessant' }, { id: 6, s: '?!', name: 'Zweifelhaft' },
];
const NAG_S = Object.fromEntries(NAGS.map(n => [n.id, n.s]));
const uid = () => Math.random().toString(36).slice(2, 10);

export const node = (fen, extra = {}) => ({ fen, children: [], ...extra });
export function newStudy(name = 'Neue Studie') {
  const now = Date.now();
  return { id: uid(), name, created: now, updated: now, chapters: [newChapter('Kapitel 1')] };
}
export function newChapter(name = 'Kapitel', fen = START, orient = 'white') {
  new Chess(fen); // wirft bei ungültiger FEN
  return { id: uid(), name, orient, root: node(fen) };
}

export function nodeAt(root, path) {
  let n = root;
  for (const i of path) { n = n?.children[i]; if (!n) return null; }
  return n;
}
/** Alle Knoten entlang eines Pfades (inkl. Wurzel) */
export function line(root, path) {
  const out = [root];
  let n = root;
  for (const i of path) { n = n.children[i]; if (!n) break; out.push(n); }
  return out;
}
/** Hauptlinie ab einem Pfad bis zum Ende (immer erstes Kind) */
export function mainlineEnd(root, path) {
  const p = [...path];
  let n = nodeAt(root, p);
  while (n?.children.length) { p.push(0); n = n.children[0]; }
  return p;
}

/** Zug (UCI) an Knoten anhängen; vorhandene Fortsetzung wird wiederverwendet. Gibt den neuen Pfad zurück. */
export function play(root, path, uci) {
  const n = nodeAt(root, path);
  if (!n) return null;
  const k = n.children.findIndex(c => c.uci === uci);
  if (k >= 0) return [...path, k];
  const c = new Chess(n.fen);
  let mv;
  try { mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch { return null; }
  if (!mv) return null;
  n.children.push(node(c.fen(), { san: mv.san, uci: mv.lan }));
  return [...path, n.children.length - 1];
}

/** Variante ab Pfad löschen; gibt den Pfad des Vaters zurück */
export function remove(root, path) {
  if (!path.length) return path;
  const parent = nodeAt(root, path.slice(0, -1));
  parent.children.splice(path.at(-1), 1);
  return path.slice(0, -1);
}
/** Variante zur Hauptlinie machen (an der Abzweigung nach vorn) */
export function promote(root, path) {
  const out = [...path];
  for (let d = path.length - 1; d >= 0; d--) {
    if (path[d] === 0) continue;
    const parent = nodeAt(root, path.slice(0, d));
    const [c] = parent.children.splice(path[d], 1);
    parent.children.unshift(c);
    out[d] = 0;
    return out;
  }
  return out;
}

// ---------- PGN ----------
const moveNo = fen => +fen.split(' ')[5];
const white = fen => fen.split(' ')[1] === 'w';
const clean = s => String(s || '').replace(/[{}]/g, '');

function shapesTag(shapes) {
  if (!shapes?.length) return '';
  const col = b => ({ green: 'G', red: 'R', blue: 'B', yellow: 'Y' }[b] || 'G');
  const arrows = shapes.filter(s => s.dest).map(s => `${col(s.brush)}${s.orig}${s.dest}`);
  const circles = shapes.filter(s => !s.dest).map(s => `${col(s.brush)}${s.orig}`);
  return [arrows.length ? `[%cal ${arrows.join(',')}]` : '', circles.length ? `[%csl ${circles.join(',')}]` : ''].filter(Boolean).join(' ');
}
function parseShapes(comment) {
  const out = [];
  const brush = { G: 'green', R: 'red', B: 'blue', Y: 'yellow' };
  for (const m of String(comment).matchAll(/\[%(cal|csl)\s+([^\]]+)\]/g)) {
    for (const t of m[2].split(',')) {
      const x = /^([GRBY])([a-h][1-8])([a-h][1-8])?$/.exec(t.trim());
      if (x) out.push(x[3] ? { orig: x[2], dest: x[3], brush: brush[x[1]] } : { orig: x[2], brush: brush[x[1]] });
    }
  }
  return out;
}
const stripTags = c => String(c || '').replace(/\[%[^\]]*\]/g, '').replace(/\s+/g, ' ').trim();
function commentOf(n) {
  const t = [shapesTag(n.shapes), clean(n.comment)].filter(Boolean).join(' ');
  return t ? ` { ${t} }` : '';
}

function moveText(n, parentFen, forceNo) {
  const no = moveNo(parentFen);
  const prefix = white(parentFen) ? `${no}. ` : forceNo ? `${no}... ` : '';
  return `${prefix}${n.san}${n.nag ? ' $' + n.nag : ''}${commentOf(n)}`;
}
// Linie ab Knoten `n` (dessen Kinder) schreiben: erstes Kind = Fortsetzung, weitere = Varianten in Klammern
function writeLine(n, forceNo) {
  const out = [];
  let cur = n, force = forceNo;
  while (cur.children.length) {
    const [main, ...vars] = cur.children;
    out.push(moveText(main, cur.fen, force));
    force = !!(main.comment || main.shapes?.length);
    for (const v of vars) { out.push(`(${[moveText(v, cur.fen, true), writeLine(v, !!(v.comment || v.shapes?.length))].filter(Boolean).join(' ')})`); force = true; }
    cur = main;
  }
  return out.join(' ');
}

export function chapterPgn(ch, { event, result = '*' } = {}) {
  const h = [`[Event "${clean(event || ch.name)}"]`, `[Site "Afterchess"]`, `[Annotator "Afterchess"]`];
  if (ch.root.fen !== START) h.push('[SetUp "1"]', `[FEN "${ch.root.fen}"]`);
  h.push(`[Result "${result}"]`);
  const pre = ch.root.comment || ch.root.shapes?.length ? `{ ${[shapesTag(ch.root.shapes), clean(ch.root.comment)].filter(Boolean).join(' ')} } ` : '';
  return `${h.join('\n')}\n\n${pre}${writeLine(ch.root, true)} ${result}\n`.replace(/ +\n/g, '\n');
}
export const studyPgn = s => s.chapters.map(ch => chapterPgn(ch, { event: `${s.name}: ${ch.name}` })).join('\n');

// ---------- PGN einlesen (mit Varianten und Kommentaren) ----------
function tokenize(text) {
  const t = [];
  const re = /\{([^}]*)\}|;([^\n]*)|(\()|(\))|(\$\d+)|([!?]{1,2})|(\d+\.(?:\.\.)?)|(1-0|0-1|1\/2-1\/2|\*)|([^\s(){};$]+)/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] != null) t.push({ c: m[1] });
    else if (m[2] != null) t.push({ c: m[2] });
    else if (m[3]) t.push({ open: 1 });
    else if (m[4]) t.push({ close: 1 });
    else if (m[5]) t.push({ nag: +m[5].slice(1) });
    else if (m[6]) t.push({ nag: { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 }[m[6]] });
    else if (m[7] || m[8]) continue;
    else if (m[9]) {
      const x = /^(.*?)([!?]{1,2})?$/.exec(m[9]);
      t.push({ san: x[1] });
      if (x[2]) t.push({ nag: { '!': 1, '?': 2, '!!': 3, '??': 4, '!?': 5, '?!': 6 }[x[2]] });
    }
  }
  return t;
}

/** Ein Spiel aus PGN als Kapitel (Varianten, Kommentare, Pfeile werden übernommen) */
export function chapterFromPgn(pgn, name) {
  const headers = {};
  for (const m of String(pgn).matchAll(/^\s*\[(\w+)\s+"([^"]*)"\]/gm)) headers[m[1]] = m[2];
  const body = String(pgn).replace(/^\s*\[[^\]]*\]\s*$/gm, '');
  const fen = headers.FEN || START;
  const ch = newChapter(name || [headers.White, headers.Black].filter(x => x && x !== '?').join(' – ') || headers.Event || 'Kapitel', fen);
  const stack = [];
  // parent: Knoten, an den der nächste Zug kommt; last: letzter Zug; prev: Vater von last
  let parent = ch.root, last = null, prev = null;
  const addComment = (n, c) => {
    const sh = parseShapes(c);
    if (sh.length) n.shapes = [...(n.shapes || []), ...sh];
    const txt = stripTags(c);
    if (txt) n.comment = n.comment ? `${n.comment} ${txt}` : txt;
  };
  for (const tk of tokenize(body)) {
    if (tk.c != null) { addComment(last || parent, tk.c); continue; }
    if (tk.nag) { if (last && tk.nag <= 6) last.nag = tk.nag; continue; }
    if (tk.open) { stack.push({ parent, last, prev }); if (prev) parent = prev; last = null; prev = null; continue; }
    if (tk.close) { const st = stack.pop(); if (st) ({ parent, last, prev } = st); continue; }
    if (tk.san) {
      const c = new Chess(parent.fen);
      let mv;
      try { mv = c.move(tk.san, { strict: false }); } catch { mv = null; }
      if (!mv) continue;
      let k = parent.children.findIndex(x => x.uci === mv.lan);
      if (k < 0) { parent.children.push(node(c.fen(), { san: mv.san, uci: mv.lan })); k = parent.children.length - 1; }
      prev = parent;
      last = parent.children[k];
      parent = last;
    }
  }
  return ch;
}
/** Mehrere Spiele aus einer PGN-Datei */
export function chaptersFromPgnFile(text) {
  const games = String(text).split(/\n(?=\s*\[Event )/).map(s => s.trim()).filter(Boolean);
  return games.map(g => chapterFromPgn(g, null)).map((ch, i) => (ch.name === 'Kapitel' ? { ...ch, name: `Kapitel ${i + 1}` } : ch));
}

export const nagSymbol = id => NAG_S[id] || '';
export function countMoves(n) { let k = 0; const st = [n]; while (st.length) { const x = st.pop(); k += x.children.length; st.push(...x.children); } return k; }
