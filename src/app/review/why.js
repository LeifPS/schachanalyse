// „Warum?“ ohne KI: regelbasierte Erklärungen wie bei DecodeChess.
// Liest nur Stellungen (chess.js) und die Engine-Linien, die schon in der Analyse
// stehen: Was macht ein Zug, was droht, welche Figur hängt oder ist gefesselt,
// welche Idee steckt hinter der Engine-Variante, welche Rolle hat jede Figur.
// Reine Logik ohne DOM, damit sie getestet werden kann.
import { Chess } from 'chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME = { p: 'Bauer', n: 'Springer', b: 'Läufer', r: 'Turm', q: 'Dame', k: 'König' };
const AKK = { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' };
const NOM = { p: 'der Bauer', n: 'der Springer', b: 'der Läufer', r: 'der Turm', q: 'die Dame', k: 'der König' };
const SIDE = { w: 'Weiß', b: 'Schwarz' };
const other = c => (c === 'w' ? 'b' : 'w');
const FILES = 'abcdefgh';

export const pieceName = t => NAME[t];
export const akk = (t, sq) => `${AKK[t]}${sq ? ' auf ' + sq : ''}`;
export const nom = (t, sq) => `${NOM[t]}${sq ? ' auf ' + sq : ''}`;
export const sideName = c => SIDE[c];

// ---------- Grundbausteine ----------
const parseUci = u => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
export function play(fen, uci) {
  const c = new Chess(fen);
  try { const m = c.move(parseUci(uci)); return { c, m }; } catch { return null; }
}
export function sanOf(fen, uci) { return play(fen, uci)?.m.san || uci; }

// Stellung mit der anderen Seite am Zug (Nullzug). null, wenn das nicht legal wäre
// (die Seite, die eigentlich am Zug ist, steht im Schach).
export function nullMove(fen) {
  const c = new Chess(fen);
  if (c.inCheck()) return null;
  const p = fen.split(' ');
  p[1] = other(p[1]); p[3] = '-';
  try { return new Chess(p.join(' ')); } catch { return null; }
}
// Stellung, in der `color` am Zug ist (wenn nötig per Nullzug)
function withTurn(fen, color) {
  const c = new Chess(fen);
  if (c.turn() === color) return c;
  return nullMove(fen);
}

function pieces(c, color) {
  const out = [];
  for (const row of c.board()) for (const p of row) if (p && (!color || p.color === color)) out.push(p);
  return out;
}

// Statischer Abtausch (SEE) auf einem Feld: Was gewinnt `color` netto, wenn es auf
// `sq` schlägt und beide Seiten immer mit der billigsten Figur zurückschlagen und
// jederzeit aufhören dürfen? Nur echte, legale Schlagzüge zählen (Fesselungen auch).
export function see(fen, sq, color) {
  const c = withTurn(fen, color);
  if (!c) return 0;
  const target = c.get(sq);
  if (!target || target.color === color) return 0;
  const gains = [];
  let onSq = VAL[target.type];
  let depth = 0;
  for (; depth < 32; depth++) {
    const caps = c.moves({ verbose: true }).filter(m => m.to === sq && m.captured);
    if (!caps.length) break;
    caps.sort((a, b) => VAL[a.piece] - VAL[b.piece]);
    const m = caps[0];
    gains.push(onSq);
    onSq = m.promotion ? VAL[m.promotion] : VAL[m.piece];
    c.move(m);
    if (m.captured === 'k') break;
  }
  // Rückwärts: Jede Seite schlägt nur, wenn es sich lohnt
  let v = 0;
  for (let i = gains.length - 1; i >= 0; i--) v = Math.max(0, gains[i] - v);
  return v;
}

// Welche Figuren von `color` hängen, also kann der Gegner sie mit Gewinn schlagen?
export function hanging(fen, color) {
  const c = new Chess(fen);
  const out = [];
  for (const p of pieces(c, color)) {
    if (p.type === 'k') continue;
    if (!c.isAttacked(p.square, other(color))) continue;
    const g = see(fen, p.square, other(color));
    if (g >= 1) out.push({ sq: p.square, type: p.type, gain: g, defended: c.isAttacked(p.square, color) });
  }
  return out.sort((a, b) => b.gain - a.gain);
}

// Fesselungen und Spieße: Eine Linienfigur von `by` zielt durch eine gegnerische
// Figur auf eine wertvollere dahinter (oder den König).
const DIRS = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
DIRS.q = [...DIRS.r, ...DIRS.b];
const sq = (f, r) => FILES[f] + (r + 1);
const coords = s => [s.charCodeAt(0) - 97, +s[1] - 1];
export function pins(fen, by) {
  const c = new Chess(fen);
  const out = [];
  for (const p of pieces(c, by)) {
    if (!DIRS[p.type]) continue;
    const [f0, r0] = coords(p.square);
    for (const [df, dr] of DIRS[p.type]) {
      let f = f0 + df, r = r0 + dr, first = null;
      while (f >= 0 && f < 8 && r >= 0 && r < 8) {
        const q = c.get(sq(f, r));
        if (q) {
          if (q.color === by) break;
          if (!first) first = { ...q, square: sq(f, r) };
          else {
            // zweite gegnerische Figur dahinter
            if (q.type === 'k' || VAL[q.type] > VAL[first.type]) {
              out.push({ kind: 'fessel', by: p.square, byType: p.type, pinned: first.square, pinnedType: first.type, behind: sq(f, r), behindType: q.type, absolute: q.type === 'k' });
            } else if (first.type === 'k' || VAL[first.type] > VAL[q.type] && VAL[first.type] > VAL[p.type]) {
              out.push({ kind: 'spiess', by: p.square, byType: p.type, pinned: first.square, pinnedType: first.type, behind: sq(f, r), behindType: q.type, absolute: false });
            }
            break;
          }
        }
        f += df; r += dr;
      }
    }
  }
  return out;
}

// Was greift die Figur auf `from` an? Nur lohnende Ziele (König, höherwertig, ungedeckt/gewinnbar).
export function attacksFrom(fen, from) {
  const c = new Chess(fen);
  const me = c.get(from);
  if (!me) return [];
  const foe = other(me.color);
  const out = [];
  for (const p of pieces(c, foe)) {
    if (!c.attackers(p.square, me.color).includes(from)) continue;
    let gain = 0;
    if (p.type !== 'k') {
      const defended = c.isAttacked(p.square, foe);
      gain = defended ? Math.max(0, VAL[p.type] - VAL[me.type]) : VAL[p.type];
    }
    if (p.type === 'k' || gain >= 1) out.push({ sq: p.square, type: p.type, gain });
  }
  return out;
}

// ---------- Drohungen ----------
// Was droht `color` in dieser Stellung, wenn es (noch einmal) ziehen dürfte?
// Liefert die stärksten Drohungen: Matt, Materialgewinn, Gabel.
export function threats(fen, color) {
  const c = withTurn(fen, color);
  if (!c) return [];
  const base = c.fen();
  const out = [];
  for (const m of c.moves({ verbose: true })) {
    const a = new Chess(base);
    a.move(m);
    if (a.isCheckmate()) { out.push({ kind: 'matt', uci: m.lan, san: m.san, from: m.from, to: m.to, value: 1000 }); continue; }
    if (m.captured) {
      const g = see(base, m.to, color);
      if (g >= 1 && m.piece !== 'k' || (m.piece === 'k' && !a.isAttacked(m.to, other(color)) && VAL[m.captured] >= 1)) {
        out.push({ kind: 'schlag', uci: m.lan, san: m.san, from: m.from, to: m.to, target: m.captured, value: Math.max(g, m.piece === 'k' ? VAL[m.captured] : 0) });
        continue;
      }
    }
    // Gabel: Nach dem Zug greift die Figur zwei lohnende Ziele an und steht selbst sicher genug
    const targets = attacksFrom(a.fen(), m.to).filter(t => t.type === 'k' || t.gain >= 2);
    if (targets.length >= 2 && see(a.fen(), m.to, other(color)) < 1) {
      const sorted = targets.slice().sort((x, y) => (y.type === 'k' ? 99 : y.gain) - (x.type === 'k' ? 99 : x.gain));
      out.push({ kind: 'gabel', uci: m.lan, san: m.san, from: m.from, to: m.to, targets: sorted.slice(0, 2), value: Math.min(...sorted.slice(0, 2).map(t => (t.type === 'k' ? 9 : t.gain))) });
    }
  }
  return out.sort((a, b) => b.value - a.value).filter((t, i, arr) => arr.findIndex(x => x.uci === t.uci) === i).slice(0, 3);
}

// Als Ergänzung zu „droht …“ formuliert
export function threatText(t) {
  if (t.kind === 'matt') return `Matt (${t.san})`;
  if (t.kind === 'schlag') return `${t.value >= 3 ? akk(t.target, t.to) : 'Material'} zu gewinnen (${t.san})`;
  if (t.kind === 'gabel') return `eine Gabel gegen ${t.targets.map(x => akk(x.type, x.type === 'k' ? null : x.sq)).join(' und ')} (${t.san})`;
  return t.san;
}

// ---------- Was macht ein Zug? ----------
// Liefert kurze Sätze (Deutsch), sortiert nach Wichtigkeit.
export function describeMove(fen, uci) {
  const r = play(fen, uci);
  if (!r) return [];
  const { c, m } = r;
  const me = m.color, foe = other(me);
  const fa = c.fen();
  const out = [];
  if (c.isCheckmate()) return [`${m.san} setzt matt.`];
  if (m.flags.includes('k') || m.flags.includes('q')) out.push('bringt den König mit der Rochade in Sicherheit und holt den Turm ins Spiel');
  if (m.captured) {
    const g = see(fen, m.to, me);
    const val = VAL[m.captured];
    if (g >= val && val >= 1 && !c.isAttacked(m.to, foe)) out.push(`schlägt ${akk(m.captured, m.to)}, der ungedeckt war`);
    else if (g >= 1) out.push(`schlägt ${akk(m.captured, m.to)} und gewinnt Material`);
    else if (VAL[m.piece] > val && c.isAttacked(m.to, foe)) out.push(`schlägt ${akk(m.captured, m.to)}, gibt dafür aber ${akk(m.piece)} her`);
    else out.push(`tauscht auf ${m.to}`);
  }
  if (m.promotion) out.push(`wandelt in ${m.promotion === 'q' ? 'eine Dame' : 'einen ' + NAME[m.promotion]} um`);
  if (c.inCheck()) out.push('gibt Schach');
  // Neue Angriffe der gezogenen Figur
  const all = attacksFrom(fa, m.to).filter(t => t.type === 'k' || t.gain >= 2);
  const targets = attacksFrom(fa, m.to).filter(t => t.type !== 'k');
  const safe = see(fa, m.to, foe) < 1 || c.inCheck();
  if (all.length >= 2 && safe && all.some(t => t.type !== 'k')) {
    const t2 = all.slice().sort((a, b) => (b.type === 'k' ? 99 : b.gain) - (a.type === 'k' ? 99 : a.gain)).slice(0, 2);
    out.push(`greift ${t2.map(t => akk(t.type, t.type === 'k' ? null : t.sq)).join(' und ')} gleichzeitig an (Gabel)`);
  } else if (targets.length === 1 && safe && targets[0].gain >= 1) out.push(`greift ${akk(targets[0].type, targets[0].sq)} an`);
  // Neue Fesselungen
  const before = new Set(pins(fen, me).map(p => p.pinned + p.behind));
  for (const p of pins(fa, me)) {
    if (before.has(p.pinned + p.behind)) continue;
    if (p.kind === 'fessel') out.push(`fesselt ${akk(p.pinnedType, p.pinned)}${p.absolute ? ' an den König' : ' an ' + akk(p.behindType)}`);
    else out.push(`spießt ${akk(p.pinnedType, p.pinned)} auf, dahinter steht ${nom(p.behindType)}`);
    break;
  }
  // Rettet eine hängende Figur?
  const hBefore = hanging(fen, me);
  const hAfter = hanging(fa, me);
  const saved = hBefore.filter(h => !hAfter.some(x => x.sq === h.sq) && h.sq !== m.from);
  if (hBefore.some(h => h.sq === m.from) && !hAfter.some(h => h.sq === m.to)) out.push(`bringt ${akk(m.piece)} in Sicherheit`);
  else if (saved.length && !c.inCheck()) out.push(`deckt ${akk(saved[0].type, saved[0].sq)}`);
  // Lässt etwas hängen?
  const newHang = hAfter.filter(h => !hBefore.some(x => x.sq === h.sq) || h.sq === m.to);
  if (newHang.length && !c.inCheck()) {
    const h = newHang[0];
    out.push(h.sq === m.to ? `stellt ${akk(h.type, h.sq)} ungeschützt hin` : `lässt ${akk(h.type, h.sq)} ungeschützt`);
  }
  // Ruhige Züge: Entwicklung, Zentrum, Freibauer, offene Linie
  if (!m.captured && !out.length) {
    const back = me === 'w' ? '1' : '8';
    if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === back) out.push(`entwickelt ${akk(m.piece)}`);
    else if (m.piece === 'p' && ['d4', 'e4', 'd5', 'e5', 'c4', 'c5', 'f4', 'f5'].includes(m.to)) out.push('besetzt das Zentrum');
    else if (m.piece === 'r' && openFile(fa, m.to[0])) out.push(`stellt den Turm auf die offene ${m.to[0]}-Linie`);
    else if (m.piece === 'p' && isPassed(fa, m.to, me)) out.push(`schiebt den Freibauern auf ${m.to}`);
    else if (m.piece === 'k' && pieces(c).filter(p => p.type !== 'p' && p.type !== 'k').length <= 4) out.push('aktiviert den König fürs Endspiel');
    else {
      const mob0 = mobility(fen, m.from), mob1 = mobility(fa, m.to);
      if (mob1 >= mob0 + 3) out.push(`macht ${akk(m.piece)} aktiver (${mob1} statt ${mob0} Felder)`);
    }
  }
  // Was droht danach?
  const th = threats(fa, me).filter(t => t.kind !== 'schlag' || t.value >= 2);
  if (th.length && !c.inCheck()) out.push(`droht ${threatText(th[0])}`);
  return dedupe(out);
}
const dedupe = a => a.filter((x, i) => a.indexOf(x) === i);

function openFile(fen, file) {
  const c = new Chess(fen);
  for (let r = 1; r <= 8; r++) { const p = c.get(file + r); if (p?.type === 'p') return false; }
  return true;
}
export function isPassed(fen, square, color) {
  const c = new Chess(fen);
  const [f, r] = coords(square);
  const dir = color === 'w' ? 1 : -1;
  for (let ff = f - 1; ff <= f + 1; ff++) {
    if (ff < 0 || ff > 7) continue;
    for (let rr = r + dir; rr >= 0 && rr < 8; rr += dir) {
      const p = c.get(sq(ff, rr));
      if (p?.type === 'p' && p.color !== color) return false;
    }
  }
  return true;
}
// Anzahl Felder, auf die die Figur auf `square` ziehen könnte (als wäre ihre Seite am Zug)
export function mobility(fen, square) {
  const c0 = new Chess(fen);
  const p = c0.get(square);
  if (!p) return 0;
  const c = withTurn(fen, p.color);
  if (!c) return 0;
  return c.moves({ square, verbose: true }).length;
}

// ---------- Varianten in Worten ----------
function materialOf(c) {
  let w = 0, b = 0;
  for (const p of pieces(c)) if (p.type !== 'k') (p.color === 'w' ? (w += VAL[p.type]) : (b += VAL[p.type]));
  return w - b;
}
// Spielt eine Engine-Variante und fasst sie zusammen: Züge in SAN, Materialbilanz,
// Matt, Umwandlung. `pov` = Seite, aus deren Sicht die Bilanz zählt.
export function lineSummary(fen, pv, pov, max = 8) {
  const c = new Chess(fen);
  const m0 = materialOf(c);
  const sans = [];
  let mate = false, promo = null, checks = 0;
  let settled = m0, sett = 0;
  for (const u of (pv || []).slice(0, max)) {
    let m;
    try { m = c.move(parseUci(u)); } catch { break; }
    sans.push(m.san);
    if (m.promotion) promo = m.color;
    if (c.inCheck()) checks++;
    if (c.isCheckmate()) { mate = true; break; }
    // Bilanz erst zählen, wenn nach einem Zug nicht gleich zurückgeschlagen werden kann
    const hot = c.moves({ verbose: true }).some(x => x.captured && x.to === m.to);
    if (!hot) { settled = materialOf(c); sett = sans.length; }
  }
  const sign = pov === 'w' ? 1 : -1;
  return { sans, gain: (settled - m0) * sign, mate, mateBy: mate ? (sans.length % 2 === 1 ? c0turn(fen) : other(c0turn(fen))) : null, promo, checks, upTo: sett };
}
const c0turn = fen => fen.split(' ')[1];

export function numbered(fen, sans) {
  let no = +fen.split(' ')[5] || 1;
  let white = fen.split(' ')[1] === 'w';
  const out = [];
  sans.forEach((s, i) => {
    if (white) out.push(`${no}.${s}`);
    else { out.push(i === 0 ? `${no}…${s}` : s); no++; }
    white = !white;
  });
  return out.join(' ');
}

function gainText(g) {
  if (g >= 8) return 'die Dame';
  if (g >= 5) return 'einen Turm';
  if (g >= 4) return 'eine Qualität und mehr';
  if (g >= 3) return 'eine Leichtfigur';
  if (g >= 2) return 'eine Qualität oder zwei Bauern';
  if (g >= 1) return 'einen Bauern';
  return '';
}

// Die Idee hinter einer Variante in einem Satz
export function ideaOf(fen, pv, pov) {
  const s = lineSummary(fen, pv, pov, 8);
  if (!s.sans.length) return '';
  const line = numbered(fen, s.sans.slice(0, Math.max(2, Math.min(6, s.mate ? s.sans.length : s.upTo || 4))));
  if (s.mate) return s.mateBy === pov ? `Nach ${line} ist der Gegner matt.` : `Nach ${line} wird ${SIDE[pov]} matt gesetzt.`;
  if (s.gain >= 1) return `Nach ${line} gewinnt ${SIDE[pov]} ${gainText(s.gain)}.`;
  if (s.gain <= -1) return `Nach ${line} verliert ${SIDE[pov]} ${gainText(-s.gain)}.`;
  if (s.promo === pov) return `Nach ${line} bekommt ${SIDE[pov]} eine neue Dame.`;
  if (s.checks >= 2) return `Die Idee ist ein Angriff auf den König: ${line}.`;
  return s.sans.length >= 2 ? `Die Idee: ${line}.` : '';
}

// ---------- Figurenrollen und Stellungsbild ----------
const MAXMOB = { n: 8, b: 13, r: 14, q: 27, k: 8, p: 2 };
export function pieceRoles(fen, color) {
  const c = new Chess(fen);
  const hang = new Map(hanging(fen, color).map(h => [h.sq, h]));
  const pinnedBy = new Map(pins(fen, other(color)).filter(p => p.kind === 'fessel').map(p => [p.pinned, p]));
  const roles = [];
  for (const p of pieces(c, color)) {
    if (p.type === 'p' || p.type === 'k') continue;
    const mob = mobility(fen, p.square);
    const rel = mob / MAXMOB[p.type];
    const notes = [];
    const home = (color === 'w' ? '1' : '8') === p.square[1] && (p.type === 'n' || p.type === 'b');
    const early = (+fen.split(' ')[5] || 1) <= 15;
    if (home && early) notes.push('ist noch nicht entwickelt');
    if (hang.has(p.square)) notes.push('hängt');
    if (pinnedBy.has(p.square)) notes.push(pinnedBy.get(p.square).absolute ? 'ist an den König gefesselt' : 'ist gefesselt');
    // Einziger Verteidiger einer angegriffenen Figur = überlastet
    const guards = guardDuty(c, p, color);
    if (guards.length) notes.push(`deckt als Einziger ${guards.map(g => akk(g.type, g.square)).join(' und ')}`);
    roles.push({ sq: p.square, type: p.type, mob, rel, notes, undeveloped: home && early });
  }
  roles.sort((a, b) => b.rel - a.rel);
  return roles;
}
function guardDuty(c, piece, color) {
  const out = [];
  for (const q of pieces(c, color)) {
    if (q.square === piece.square || q.type === 'k') continue;
    if (!c.isAttacked(q.square, other(color))) continue;
    const defs = c.attackers(q.square, color);
    if (defs.length === 1 && defs[0] === piece.square && VAL[q.type] >= 3) out.push(q);
  }
  return out;
}

// Königssicherheit: Bauernschild und offene Linien vor dem König
export function kingSafety(fen, color) {
  const c = new Chess(fen);
  const k = pieces(c, color).find(p => p.type === 'k');
  if (!k) return null;
  const [f, r] = coords(k.square);
  const dir = color === 'w' ? 1 : -1;
  let shield = 0, open = 0;
  for (let ff = f - 1; ff <= f + 1; ff++) {
    if (ff < 0 || ff > 7) continue;
    let own = false;
    for (let rr = r + dir; rr >= 0 && rr < 8 && Math.abs(rr - r) <= 2; rr += dir) {
      const p = c.get(sq(ff, rr));
      if (p?.type === 'p' && p.color === color) { own = true; break; }
    }
    if (own) shield++;
    if (openFile(fen, FILES[ff])) open++;
  }
  const attackers = new Set();
  for (let ff = f - 1; ff <= f + 1; ff++) for (let rr = r - 1; rr <= r + 1; rr++) {
    if (ff < 0 || ff > 7 || rr < 0 || rr > 7) continue;
    for (const a of c.attackers(sq(ff, rr), other(color))) attackers.add(a);
  }
  const center = f >= 2 && f <= 5 && (color === 'w' ? r === 0 : r === 7);
  const queens = pieces(c).some(p => p.type === 'q' && p.color !== color);
  const score = shield * 2 - open * 2 - attackers.size - (center && queens ? 2 : 0);
  return { sq: k.square, shield, open, attackers: attackers.size, center, score };
}

// Kurzes Stellungsbild für eine Seite: Drohungen, hängende Figuren, Rollen, König
export function positionReport(fen, color) {
  const out = [];
  const foe = other(color);
  const th = threats(fen, foe);
  if (th.length) out.push({ kind: 'drohung', text: `${SIDE[foe]} droht ${threatText(th[0])}.`, uci: th[0].uci });
  const h = hanging(fen, color);
  if (h.length) out.push({ kind: 'haengt', text: `${cap(nom(h[0].type, h[0].sq))} hängt.` });
  const pn = pins(fen, foe).filter(p => p.kind === 'fessel');
  if (pn.length) out.push({ kind: 'fessel', text: `${cap(nom(pn[0].pinnedType, pn[0].pinned))} ist ${pn[0].absolute ? 'an den König ' : ''}gefesselt.` });
  const roles = pieceRoles(fen, color);
  const best = roles[0];
  const worst = roles.filter(r => !r.undeveloped).at(-1);
  const undev = roles.filter(r => r.undeveloped);
  if (undev.length >= 2) out.push({ kind: 'entwicklung', text: `Noch nicht entwickelt: ${undev.map(r => akk(r.type, r.sq).replace(/^de[nr] |^die /, '')).join(', ')}.` });
  if (best && roles.length > 1 && best.rel >= 0.45) out.push({ kind: 'aktiv', text: `Aktivste Figur: ${nom(best.type, best.sq)} (${best.mob} Felder).` });
  if (worst && roles.length > 1 && worst.rel <= 0.2) out.push({ kind: 'passiv', text: `Schwächste Figur: ${nom(worst.type, worst.sq)} hat nur ${worst.mob} Feld${worst.mob === 1 ? '' : 'er'}. Sie sucht ein besseres Feld.` });
  const over = roles.find(r => r.notes.some(n => n.startsWith('deckt als Einziger')));
  if (over) out.push({ kind: 'ueberlastet', text: `${cap(nom(over.type, over.sq))} ${over.notes.find(n => n.startsWith('deckt'))}.` });
  const ks = kingSafety(fen, color);
  if (ks && ks.score <= -3) out.push({ kind: 'koenig', text: `Der König auf ${ks.sq} ist luftig (${ks.shield} Schildbauern, ${ks.attackers} angegriffene Nachbarfelder).` });
  return out;
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// ---------- Plan aus der Stellung ----------
// Grobe Pläne wie bei DecodeChess aus Struktur und Engine-Variante.
export function plans(fen, color, bestPv) {
  const c = new Chess(fen);
  const out = [];
  const foe = other(color);
  // Freibauern
  const passed = pieces(c, color).filter(p => p.type === 'p' && isPassed(fen, p.square, color));
  if (passed.length) {
    const adv = passed.sort((a, b) => (color === 'w' ? +b.square[1] - +a.square[1] : +a.square[1] - +b.square[1]))[0];
    out.push(`Den Freibauern auf ${adv.square} vorwärts bringen.`);
  }
  // Offene Linien für Türme
  const rooks = pieces(c, color).filter(p => p.type === 'r');
  for (const f of FILES) {
    if (!openFile(fen, f)) continue;
    if (rooks.some(r => r.square[0] === f)) continue;
    if (rooks.length) { out.push(`Einen Turm auf die offene ${f}-Linie stellen.`); break; }
  }
  // Schwacher gegnerischer König
  const ks = kingSafety(fen, foe);
  if (ks && ks.score <= -3) out.push(`Den offenen König auf ${ks.sq} angreifen.`);
  // Eigener König in Gefahr
  const mine = kingSafety(fen, color);
  if (mine && mine.score <= -4) out.push('Zuerst den eigenen König sichern.');
  // Schlechteste Figur verbessern
  const roles = pieceRoles(fen, color);
  const undev = roles.find(r => r.undeveloped);
  const worst = roles.filter(r => !r.undeveloped).at(-1);
  if (undev) out.push(`${cap(akk(undev.type, undev.sq))} entwickeln.`);
  else if (worst && worst.rel <= 0.2) out.push(`${cap(akk(worst.type, worst.sq))} auf ein besseres Feld bringen.`);
  // Engine-Idee
  if (bestPv?.length) {
    const idea = ideaOf(fen, bestPv, color);
    if (idea) out.unshift(idea);
  }
  return dedupe(out).slice(0, 4);
}

// ---------- Erklärung eines Zuges in der Partie ----------
// ply: { fen, uci, san, fenAfter, color }, c: Klassifizierung (best, cls, loss …),
// bestPv: Engine-Variante vor dem Zug, refut: Engine-Variante nach dem Zug.
export function explainMove(ply, c, bestPv = [], refut = []) {
  const me = ply.color, foe = other(me);
  const good = ['SSS', 'SS', 'S', 'A', 'B', 'book'].includes(c?.cls);
  const played = describeMove(ply.fen, ply.uci);
  const sections = [];
  sections.push({ title: `Was ${ply.san} macht`, points: played.length ? played.map(cap) : ['Ein ruhiger Zug ohne direkte Drohung.'] });
  if (!good && refut.length) {
    const rs = sanOf(ply.fenAfter, refut[0]);
    const pts = describeMove(ply.fenAfter, refut[0]).map(s => `${rs} ${s}`);
    const idea = ideaOf(ply.fenAfter, refut, foe);
    sections.push({ title: 'Das Problem', points: [...pts.slice(0, 2), idea].filter(Boolean) });
  }
  if (c?.best && c.best !== ply.uci && !['book'].includes(c.cls)) {
    const bs = sanOf(ply.fen, c.best);
    const pts = describeMove(ply.fen, c.best).map(cap);
    const idea = bestPv.length ? ideaOf(ply.fen, bestPv, me) : '';
    sections.push({ title: good ? `Auch stark: ${bs}` : `Besser war ${bs}`, points: [...pts.slice(0, 3), idea].filter(Boolean) });
  }
  const pos = positionReport(ply.fenAfter, me).filter(x => x.kind !== 'drohung' || !good);
  const foeThreat = threats(ply.fenAfter, foe)[0];
  if (foeThreat && !sections.some(s => s.title === 'Das Problem')) pos.unshift({ kind: 'drohung', text: `${SIDE[foe]} droht jetzt ${threatText(foeThreat)}.` });
  if (pos.length) sections.push({ title: 'Stellung danach', points: pos.slice(0, 4).map(p => p.text) });
  const pl = plans(ply.fenAfter, me, null).slice(0, 2);
  if (pl.length) sections.push({ title: 'Plan', points: pl });
  return sections;
}
