// Repertoire-Werkstatt, Kernlogik: eigenes Eröffnungsrepertoire als Stellungsgraph,
// PGN-Import und -Export, Abgleich mit den eigenen Partien („hier bist du abgewichen“),
// Verbesserungsvorschläge und Wiederholungskarten. Reine Logik ohne DOM und Netz,
// damit alles in Node getestet werden kann.
//
// Aufbau: rep = { v, upd, w: Seite, b: Seite }
//   Seite = { pos: { [key]: { [san]: { uci, to, at } } }, notes: { [key]: Text } }
//   key   = die ersten vier FEN-Felder (Stellung, Zugrecht, Rochaden, en passant).
// Weil Stellungen und nicht Zugfolgen gespeichert werden, sind Zugumstellungen
// automatisch dasselbe. Der erste Eintrag einer Stellung ist der Hauptzug.
import { Chess } from 'chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const posKey = fen => String(fen).split(' ').slice(0, 4).join(' ');
export const keyFen = key => key + ' 0 1';
export const START = posKey(START_FEN);
export const turnOf = key => key.split(' ')[1];
export const sideOf = c => (c === 'white' || c === 'w' ? 'w' : 'b');
export const otherSide = s => (s === 'w' ? 'b' : 'w');

export function emptyRep() {
  return { v: 1, upd: 0, w: { pos: {}, notes: {} }, b: { pos: {}, notes: {} } };
}

// Gespeicherte Daten prüfen und auffüllen (alte oder kaputte Stände dürfen nichts sprengen)
export function normalizeRep(r) {
  const out = emptyRep();
  if (!r || typeof r !== 'object') return out;
  out.upd = r.upd || 0;
  for (const s of ['w', 'b']) {
    const src = r[s] || {};
    for (const [k, mv] of Object.entries(src.pos || {})) if (mv && typeof mv === 'object') out[s].pos[k] = { ...mv };
    for (const [k, t] of Object.entries(src.notes || {})) if (typeof t === 'string' && t) out[s].notes[k] = t;
  }
  return out;
}

// Einen Zug von `key` aus ausführen. Liefert { san, uci, to } oder null.
export function step(key, move) {
  const c = new Chess(keyFen(key));
  let m;
  try { m = typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move) ? c.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }) : c.move(move); } catch { return null; }
  if (!m) return null;
  return { san: m.san, uci: m.from + m.to + (m.promotion || ''), to: posKey(c.fen()) };
}

export const movesAt = (rep, side, key) => rep[side].pos[key] || null;
export const moveList = (rep, side, key) => Object.entries(rep[side].pos[key] || {}).map(([san, m]) => ({ san, ...m }));
export const mainMove = (rep, side, key) => moveList(rep, side, key)[0] || null;
export const isMyTurn = (side, key) => turnOf(key) === side;

// Einen Zug ins Repertoire aufnehmen. Liefert den neuen Schlüssel (oder null bei illegalem Zug).
export function addMove(rep, side, key, move, { main = false, now = Date.now() } = {}) {
  const st = step(key, move);
  if (!st) return null;
  const pos = rep[side].pos;
  const cur = pos[key] || {};
  if (!cur[st.san]) {
    const entry = { uci: st.uci, to: st.to, at: now };
    pos[key] = main ? { [st.san]: entry, ...cur } : { ...cur, [st.san]: entry };
    rep.upd = now;
  } else if (main) setMain(rep, side, key, st.san, now);
  return st.to;
}

// Eine Zugfolge (SAN) ab `startKey` aufnehmen. Liefert die Zahl neuer Züge.
export function addLine(rep, side, sans, { startKey = START, now = Date.now(), mainForMe = false } = {}) {
  let key = startKey, added = 0;
  for (const san of sans) {
    const before = Object.keys(rep[side].pos[key] || {}).length;
    const next = addMove(rep, side, key, san, { now, main: mainForMe && isMyTurn(side, key) && !before });
    if (!next) break;
    if (Object.keys(rep[side].pos[key] || {}).length > before) added++;
    key = next;
  }
  return added;
}

export function setMain(rep, side, key, san, now = Date.now()) {
  const cur = rep[side].pos[key];
  if (!cur?.[san]) return false;
  const { [san]: m, ...rest } = cur;
  rep[side].pos[key] = { [san]: m, ...rest };
  rep.upd = now;
  return true;
}

// Zug entfernen und alles, was danach nicht mehr erreichbar ist, mit aufräumen
export function removeMove(rep, side, key, san, now = Date.now()) {
  const cur = rep[side].pos[key];
  if (!cur?.[san]) return false;
  delete cur[san];
  if (!Object.keys(cur).length) delete rep[side].pos[key];
  prune(rep, side);
  rep.upd = now;
  return true;
}

// Stellungen, die vom Start aus nicht mehr erreichbar sind, löschen
export function prune(rep, side) {
  const pos = rep[side].pos;
  const seen = new Set(), stack = [START];
  while (stack.length) {
    const k = stack.pop();
    if (seen.has(k)) continue;
    seen.add(k);
    for (const m of Object.values(pos[k] || {})) stack.push(m.to);
  }
  for (const k of Object.keys(pos)) if (!seen.has(k)) delete pos[k];
  for (const k of Object.keys(rep[side].notes)) if (!seen.has(k) && !pos[k]) delete rep[side].notes[k];
}

export function setNote(rep, side, key, text, now = Date.now()) {
  const t = String(text || '').trim();
  if (t) rep[side].notes[key] = t.slice(0, 2000); else delete rep[side].notes[key];
  rep.upd = now;
}

// ---------- Linien ----------

// Alle Linien vom Start bis zu einem Blatt. Zugumstellungen und Kreise werden pro
// Linie abgefangen. Jede Linie: { sans: [...], keys: [Schlüssel vor jedem Zug] }.
export function lines(rep, side, { maxPly = 40, max = 3000, from = START, prefix = [] } = {}) {
  const pos = rep[side].pos, out = [];
  const walk = (key, sans, keys, seen) => {
    if (out.length >= max) return;
    const mv = Object.entries(pos[key] || {});
    if (!mv.length || sans.length >= maxPly || seen.has(key)) { if (sans.length > prefix.length) out.push({ sans, keys }); return; }
    const s2 = new Set(seen); s2.add(key);
    for (const [san, m] of mv) walk(m.to, [...sans, san], [...keys, key], s2);
  };
  walk(from, prefix, [], new Set());
  return out;
}

// Kürzester Weg (SAN) vom Start zu einer Stellung im Repertoire, oder null
export function pathTo(rep, side, target) {
  if (target === START) return [];
  const pos = rep[side].pos, prev = new Map([[START, null]]), q = [START];
  while (q.length) {
    const k = q.shift();
    for (const [san, m] of Object.entries(pos[k] || {})) {
      if (prev.has(m.to)) continue;
      prev.set(m.to, [k, san]);
      if (m.to === target) {
        const out = []; let c = target;
        while (prev.get(c)) { const [p, s] = prev.get(c); out.unshift(s); c = p; }
        return out;
      }
      q.push(m.to);
    }
  }
  return null;
}

export function stats(rep, side) {
  const pos = rep[side].pos;
  let mine = 0, theirs = 0, alt = 0;
  for (const [k, mv] of Object.entries(pos)) {
    const n = Object.keys(mv).length;
    if (isMyTurn(side, k)) { mine++; if (n > 1) alt++; } else theirs += n;
  }
  const ls = lines(rep, side, { max: 5000 });
  const depth = ls.reduce((a, l) => Math.max(a, l.sans.length), 0);
  return { positions: Object.keys(pos).length, myPositions: mine, replies: theirs, alternatives: alt, lines: ls.length, depth };
}

// ---------- PGN ----------

const RESULT = /^(1-0|0-1|1\/2-1\/2|\*)$/;

/**
 * PGN mit Varianten lesen. Mehrere Partien, Kommentare, NAGs und Varianten (beliebig
 * verschachtelt) werden verstanden. Liefert { lines: [{ sans, comments }], games, skipped, errors }.
 * comments: { [Index des Zuges]: Text } (Kommentar nach dem Zug).
 */
export function parsePgn(text) {
  const out = { lines: [], games: 0, skipped: 0, errors: 0 };
  const src = String(text || '').replace(/\r/g, '');
  // In Partien teilen: neuer Kopf nach Zugtext beginnt eine neue Partie
  const games = [];
  let cur = { headers: {}, body: '' }, inBody = false;
  for (const ln of src.split('\n')) {
    const h = /^\s*\[(\w+)\s+"([^"]*)"\]\s*$/.exec(ln);
    if (h) {
      if (inBody) { games.push(cur); cur = { headers: {}, body: '' }; inBody = false; }
      cur.headers[h[1]] = h[2];
    } else if (ln.trim()) { inBody = true; cur.body += ln + '\n'; }
  }
  if (cur.body.trim() || Object.keys(cur.headers).length) games.push(cur);

  for (const g of games) {
    const startFen = g.headers.FEN && g.headers.SetUp !== '0' ? g.headers.FEN : null;
    if (startFen && posKey(startFen) !== START) { out.skipped++; continue; }
    out.games++;
    const tokens = [];
    const re = /\{([^}]*)\}|;([^\n]*)|(\()|(\))|(\$\d+)|([^\s(){};]+)/g;
    let m;
    while ((m = re.exec(g.body))) {
      if (m[1] != null || m[2] != null) tokens.push({ t: 'c', v: (m[1] ?? m[2]).trim() });
      else if (m[3]) tokens.push({ t: '(' });
      else if (m[4]) tokens.push({ t: ')' });
      else if (m[5]) continue;
      else tokens.push({ t: 'm', v: m[6] });
    }
    // Zustand: Zugfolge bis hier und Kommentare; Stapel für Varianten
    let st = { sans: [], comments: {}, chess: new Chess(), last: null };
    const stack = [];
    let ended = false;
    const emit = s => { if (s.sans.length) out.lines.push({ sans: s.sans.slice(), comments: { ...s.comments } }); };
    for (const tk of tokens) {
      if (tk.t === 'c') {
        // Uhr- und Engine-Marken von Servern sind keine Notizen
        const v = tk.v.replace(/\[%[^\]]*\]/g, '').trim();
        if (v && st.sans.length) st.comments[st.sans.length - 1] = st.comments[st.sans.length - 1] ? st.comments[st.sans.length - 1] + ' ' + v : v;
        continue;
      }
      if (tk.t === '(') {
        stack.push(st);
        // Die Variante ersetzt den letzten Zug
        const base = st.sans.slice(0, -1);
        const c = new Chess();
        for (const s of base) c.move(s);
        const comments = {};
        for (const [i, v] of Object.entries(st.comments)) if (+i < base.length) comments[i] = v;
        st = { sans: base, comments, chess: c, branch: true };
        continue;
      }
      if (tk.t === ')') {
        if (!stack.length) continue;
        emit(st);
        st = stack.pop();
        continue;
      }
      let san = tk.v.replace(/^\d+\.+/, '');
      if (!san || /^\d+\.*$/.test(tk.v)) continue;
      if (RESULT.test(san)) { ended = true; continue; }
      san = san.replace(/[!?]+$/, '').replace(/[+#]$/, '').replace(/0-0-0/, 'O-O-O').replace(/0-0/, 'O-O');
      let mv = null;
      try { mv = st.chess.move(san); } catch { mv = null; }
      if (!mv) { out.errors++; st.dead = true; continue; }
      if (st.dead) continue;
      st.sans.push(mv.san);
    }
    while (stack.length) { emit(st); st = stack.pop(); }
    emit(st);
    void ended;
  }
  return out;
}

// PGN-Zeilen ins Repertoire übernehmen. Kommentare landen als Notiz an der Stellung nach dem Zug.
export function importPgn(rep, side, text, { now = Date.now() } = {}) {
  const p = parsePgn(text);
  let added = 0;
  for (const l of p.lines) {
    added += addLine(rep, side, l.sans, { now });
    let key = START;
    l.sans.forEach((san, i) => {
      const st = step(key, san); if (!st) return;
      key = st.to;
      if (l.comments[i] && !rep[side].notes[key]) rep[side].notes[key] = l.comments[i].slice(0, 2000);
    });
  }
  return { added, lines: p.lines.length, games: p.games, skipped: p.skipped, errors: p.errors };
}

// Repertoire als PGN mit Varianten (Hauptzug zuerst). Notizen als Kommentare.
export function exportPgn(rep, side, { title } = {}) {
  const pos = rep[side].pos, notes = rep[side].notes;
  const num = (ply, force) => (ply % 2 === 0 ? `${ply / 2 + 1}. ` : force ? `${(ply - 1) / 2 + 1}... ` : '');
  const note = k => (notes[k] ? ` {${notes[k].replace(/[{}]/g, '')}}` : '');
  // Schreibt die Fortsetzung ab `key` (Halbzug `ply`), Varianten in Klammern
  const write = (key, ply, seen, force) => {
    const mv = Object.entries(pos[key] || {});
    if (!mv.length || seen.has(key)) return '';
    const s2 = new Set(seen); s2.add(key);
    const [[san0, m0], ...alts] = mv;
    let s = num(ply, force) + san0 + note(m0.to);
    for (const [san, m] of alts) {
      const cont = write(m.to, ply + 1, s2, true);
      s += ` (${num(ply, true)}${san}${note(m.to)}${cont ? ' ' + cont : ''})`;
    }
    const rest = write(m0.to, ply + 1, s2, alts.length > 0 || !!notes[m0.to]);
    return rest ? s + ' ' + rest : s;
  };
  const body = write(START, 0, new Set(), false);
  const head = [
    `[Event "${(title || `Repertoire ${side === 'w' ? 'Weiß' : 'Schwarz'}`).replace(/"/g, "'")}"]`,
    '[Site "Afterchess"]',
    `[White "${side === 'w' ? 'Ich' : '?'}"]`,
    `[Black "${side === 'b' ? 'Ich' : '?'}"]`,
    '[Result "*"]',
  ].join('\n');
  return `${head}\n\n${body ? body + ' ' : ''}*\n`;
}

// ---------- Aus eigenen Partien ----------

/**
 * Repertoire-Vorschlag aus eigenen Partien: an eigenen Stellungen der meistgespielte Zug,
 * bei Gegnerzügen alle Antworten mit genug Partien.
 * games: [{ color: 'white'|'black', sans: [...], res: 'win'|'draw'|'loss' }]
 */
export function suggestFromGames(games, side, { maxPly = 16, minGames = 2, minShare = 0.08 } = {}) {
  const tree = positionStats(games, side, maxPly);
  const rep = emptyRep();
  const q = [[START, 0]], seen = new Set();
  while (q.length) {
    const [key, ply] = q.shift();
    if (seen.has(key) || ply >= maxPly) continue;
    seen.add(key);
    const node = tree.get(key);
    if (!node) continue;
    const moves = [...node.moves.entries()].sort((a, b) => b[1].n - a[1].n);
    if (isMyTurn(side, key)) {
      const [san, s] = moves[0] || [];
      if (!san || s.n < minGames) continue;
      const to = addMove(rep, side, key, san, { now: 0 });
      if (to) q.push([to, ply + 1]);
    } else {
      for (const [san, s] of moves) {
        if (s.n < minGames || s.n / node.n < minShare) continue;
        const to = addMove(rep, side, key, san, { now: 0 });
        if (to) q.push([to, ply + 1]);
      }
    }
  }
  return rep;
}

// Je Stellung: wie oft erreicht, welche Züge mit welchem Ergebnis (aus Sicht von `side`)
export function positionStats(games, side, maxPly = 20) {
  const tree = new Map();
  const pts = r => (r === 'win' ? 1 : r === 'draw' ? 0.5 : 0);
  for (const g of games) {
    if (sideOf(g.color) !== side || !g.sans?.length) continue;
    const c = new Chess();
    for (let i = 0; i < Math.min(maxPly, g.sans.length); i++) {
      const key = posKey(c.fen());
      let mv;
      try { mv = c.move(g.sans[i]); } catch { break; }
      const node = tree.get(key) || { n: 0, moves: new Map(), path: g.sans.slice(0, i) };
      node.n++;
      const s = node.moves.get(mv.san) || { n: 0, pts: 0, uci: mv.from + mv.to + (mv.promotion || ''), games: [] };
      s.n++; s.pts += pts(g.res);
      if (s.games.length < 12) s.games.push(g.id);
      node.moves.set(mv.san, s);
      tree.set(key, node);
    }
  }
  return tree;
}

// ---------- Abgleich mit Partien ----------

/**
 * Wo verlässt eine Partie das Repertoire?
 *  { status: 'deviated', ply, key, played, expected }  du hast einen anderen Zug gespielt
 *  { status: 'novelty',  ply, key, played }            der Gegner spielte etwas, worauf du keine Antwort hast
 *  { status: 'end', ply, key }                         Repertoire zu Ende, Partie lief darin
 *  { status: 'none' }                                  Repertoire für diese Seite ist leer
 */
export function checkGame(rep, side, sans, { maxPly = 40 } = {}) {
  const pos = rep[side].pos;
  if (!pos[START]) return { status: 'none', ply: 0 };
  let key = START;
  const c = new Chess();
  for (let i = 0; i < Math.min(sans.length, maxPly); i++) {
    const mv = pos[key];
    if (!mv) return { status: 'end', ply: i, key };
    let m;
    try { m = c.move(sans[i]); } catch { return { status: 'end', ply: i, key }; }
    if (!mv[m.san]) {
      const mine = isMyTurn(side, key);
      return mine
        ? { status: 'deviated', ply: i, key, played: m.san, expected: Object.keys(mv)[0], after: posKey(c.fen()) }
        : { status: 'novelty', ply: i, key, played: m.san, after: posKey(c.fen()) };
    }
    key = posKey(c.fen());
  }
  return { status: 'end', ply: Math.min(sans.length, maxPly), key, full: true };
}

const moveLabel = ply => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'}`;
export { moveLabel };

/**
 * Abweichungen über alle eigenen Partien einer Seite sammeln.
 * games: [{ id, color, sans, res, end, url, oppName, oppRating }]
 * Liefert { games, inRep, avgDepth, deviated: [...], novelty: [...] }, Gruppen absteigend nach Häufigkeit.
 */
export function deviationReport(rep, side, games) {
  const pts = r => (r === 'win' ? 1 : r === 'draw' ? 0.5 : 0);
  const groups = new Map();
  let n = 0, depthSum = 0, followed = 0;
  for (const g of games) {
    if (sideOf(g.color) !== side || !g.sans?.length) continue;
    const r = checkGame(rep, side, g.sans);
    if (r.status === 'none') return { games: 0, empty: true, deviated: [], novelty: [], inRep: 0, avgDepth: 0 };
    n++; depthSum += r.ply;
    if (r.status === 'end') { followed++; continue; }
    const gk = `${r.status}|${r.key}|${r.played}`;
    const e = groups.get(gk) || { status: r.status, key: r.key, ply: r.ply, played: r.played, expected: r.expected || null, after: r.after, n: 0, pts: 0, games: [], last: 0 };
    e.n++; e.pts += pts(g.res); e.last = Math.max(e.last, g.end || 0);
    e.ply = Math.min(e.ply, r.ply);
    e.games.push({ id: g.id, url: g.url || null, res: g.res, end: g.end || 0, opp: g.oppName || null, oppRating: g.oppRating ?? null, ply: r.ply });
    groups.set(gk, e);
  }
  const all = [...groups.values()].map(e => ({ ...e, score: e.n ? e.pts / e.n : null, label: moveLabel(e.ply) }));
  // Wichtig zuerst: häufig, früh, schlechtes Ergebnis
  const weight = e => e.n * (1.5 - (e.score ?? 0.5)) * (1 + 6 / (6 + e.ply));
  all.sort((a, b) => weight(b) - weight(a));
  return {
    games: n, inRep: n ? followed / n : 0, avgDepth: n ? depthSum / n : 0,
    deviated: all.filter(e => e.status === 'deviated'),
    novelty: all.filter(e => e.status === 'novelty'),
  };
}

// ---------- Verbesserer (Opening Improver) ----------

/**
 * Stellungen aus eigenen Partien, an denen ein anderer Zug besser wäre.
 * tree: positionStats(…), book(key): Explorer-Daten { total, moves:[{san, games, white, draws, black}] } oder null.
 * Vergleich: Erwartetes Ergebnis laut Explorer (Spieler deiner Stärke) und deine eigenen Ergebnisse.
 */
export function improverCandidates(tree, side, book, { minMine = 2, minBook = 30, minGap = 0.03 } = {}) {
  const out = [];
  const exp = m => {
    const t = (m.white || 0) + (m.draws || 0) + (m.black || 0);
    if (!t) return null;
    const w = side === 'w' ? m.white : m.black;
    return (w + m.draws / 2) / t;
  };
  for (const [key, node] of tree) {
    if (!isMyTurn(side, key)) continue;
    const b = book(key);
    for (const [san, s] of node.moves) {
      if (s.n < minMine) continue;
      const myScore = s.pts / s.n;
      let bookMine = null, best = null;
      if (b?.moves?.length) {
        const bm = b.moves.find(m => m.san === san);
        bookMine = bm && bm.games >= minBook ? exp(bm) : null;
        for (const m of b.moves) {
          if (m.san === san || m.games < Math.max(minBook, b.total * 0.03)) continue;
          const e = exp(m);
          if (e != null && (!best || e > best.exp)) best = { san: m.san, uci: m.uci, exp: e, games: m.games };
        }
      }
      const gap = best && bookMine != null ? best.exp - bookMine : null;
      const ownBad = s.n >= 3 && myScore <= 0.35;
      if ((gap != null && gap >= minGap) || ownBad) {
        out.push({
          key, played: s.san || san, n: s.n, myScore, bookMine, best, gap,
          reason: gap != null && gap >= minGap ? 'book' : 'results',
          impact: s.n * Math.max(gap ?? 0, ownBad ? 0.5 - myScore : 0),
          games: s.games,
        });
      }
    }
  }
  out.sort((a, b) => b.impact - a.impact);
  return out;
}

// ---------- Wiederholung (MoveTrainer) ----------

export const DAY = 86400000;
export const GAPS = [DAY / 6, DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
export const cardKey = (side, key) => `${side}|${key}`;

// Eine Linie ist fällig, wenn eine ihrer eigenen Stellungen fällig oder neu ist
export function lineCards(side, line) {
  return line.keys.filter(k => isMyTurn(side, k)).map(k => cardKey(side, k));
}

export function planSession(rep, side, cards, { now = Date.now(), newLimit = 5, max = 20 } = {}) {
  const ls = lines(rep, side);
  const due = [], fresh = [];
  for (const l of ls) {
    const ks = lineCards(side, l);
    if (!ks.length) continue;
    const unseen = ks.filter(k => !cards[k]).length;
    const overdue = ks.map(k => cards[k]).filter(c => c && c.due <= now);
    if (overdue.length) due.push({ line: l, when: Math.min(...overdue.map(c => c.due)), cards: ks });
    else if (unseen) fresh.push({ line: l, unseen, cards: ks });
  }
  due.sort((a, b) => a.when - b.when);
  // Neue Linien: zuerst die, die viele neue Stellungen auf einmal bringen, dann kurze
  fresh.sort((a, b) => b.unseen - a.unseen || a.line.sans.length - b.line.sans.length);
  // Doppelte Karten nicht mehrfach als neu zählen
  const taken = new Set(), news = [];
  for (const f of fresh) {
    if (news.length >= newLimit) break;
    if (f.cards.every(k => taken.has(k))) continue;
    f.cards.forEach(k => taken.add(k));
    news.push(f);
  }
  return { due: due.slice(0, max), fresh: news, dueCount: due.length, newCount: fresh.length, totalLines: ls.length };
}

export function grade(cards, k, ok, now = Date.now()) {
  const c = cards[k] || { box: 0, due: 0, hits: 0, seen: 0, miss: 0 };
  c.seen = (c.seen || 0) + 1;
  c.last = now;
  if (ok) { c.box = Math.min(GAPS.length - 1, (c.box || 0) + 1); c.hits = (c.hits || 0) + 1; }
  else { c.box = 0; c.miss = (c.miss || 0) + 1; }
  c.due = now + GAPS[c.box];
  cards[k] = c;
  return c;
}

export function dueCount(rep, cards, now = Date.now()) {
  let n = 0;
  for (const s of ['w', 'b']) for (const k of Object.keys(rep[s].pos)) {
    if (!isMyTurn(s, k)) continue;
    const c = cards[cardKey(s, k)];
    if (c && c.due <= now) n++;
  }
  return n;
}

// Mastery: Anteil der eigenen Stellungen, die mindestens im dritten Fach sind
export function mastery(rep, side, cards) {
  const ks = Object.keys(rep[side].pos).filter(k => isMyTurn(side, k));
  if (!ks.length) return { total: 0, learned: 0, solid: 0 };
  let learned = 0, solid = 0;
  for (const k of ks) { const c = cards[cardKey(side, k)]; if (c) { learned++; if (c.box >= 3) solid++; } }
  return { total: ks.length, learned, solid };
}

// ---------- Gegnerzug wählen ----------

/**
 * Gegnerzug für das Training wählen.
 *  repOnly: nur Züge aus dem Repertoire (gewichtet nach Explorer-Häufigkeit, sonst gleich)
 *  sonst:   wie echte Gegner deiner Stärke (Explorer), auch Züge außerhalb des Repertoires
 * book: { moves:[{san, games}] } oder null. rnd: Zufallszahl 0..1.
 */
export function pickReply(rep, side, key, book, { repOnly = true, rnd = Math.random(), minShare = 0.01 } = {}) {
  const repMoves = Object.keys(rep[side].pos[key] || {});
  const bm = (book?.moves || []).filter(m => m.games > 0);
  let pool;
  if (repOnly) {
    if (!repMoves.length) return null;
    const w = new Map(bm.map(m => [m.san, m.games]));
    const any = repMoves.some(s => w.has(s));
    pool = repMoves.map(s => ({ san: s, w: any ? (w.get(s) || 1) : 1 }));
  } else {
    const total = bm.reduce((a, m) => a + m.games, 0);
    pool = bm.filter(m => m.games / total >= minShare).map(m => ({ san: m.san, w: m.games }));
    if (!pool.length) pool = repMoves.map(s => ({ san: s, w: 1 }));
    if (!pool.length) return null;
  }
  const sum = pool.reduce((a, p) => a + p.w, 0);
  let x = rnd * sum;
  for (const p of pool) { x -= p.w; if (x < 0) return p.san; }
  return pool[pool.length - 1].san;
}
