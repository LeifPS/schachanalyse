// Spielerprofil, Teil 1: chess.com-Partien in kompakte Datensätze verwandeln.
// Reine Logik, ohne Netz und ohne DOM, damit sie auch in Node getestet werden kann.
import { Chess } from 'chess.js';

const DRAWS = new Set(['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient']);
export const DATA_VERSION = 1;

export function resultOf(code) {
  if (code === 'win') return 'win';
  return DRAWS.has(code) ? 'draw' : 'loss';
}

// Wie endete die Partie? Aus Sicht des Verlierers bzw. bei Remis aus dem Remisgrund.
const HOW = {
  checkmated: 'matt', resigned: 'aufgabe', timeout: 'zeit', abandoned: 'abbruch',
  agreed: 'einigung', repetition: 'wiederholung', stalemate: 'patt', insufficient: 'material',
  '50move': '50zuege', timevsinsufficient: 'zeit_material', lose: 'sonst',
};
export function howOf(me, opp) {
  const code = me.result === 'win' ? opp.result : me.result;
  return HOW[code] || 'sonst';
}

export function parseHeaders(pgn) {
  const h = {};
  for (const m of String(pgn || '').matchAll(/^\[(\w+) "([^"]*)"\]/gm)) h[m[1]] = m[2];
  return h;
}

// Zugtext ohne Kommentare, Varianten und Zugnummern, dazu die Uhrzeiten
export function parseMoves(pgn) {
  const text = String(pgn || '').replace(/^\[.*\]\s*$/gm, '');
  const clocks = [];
  // Uhrzeit gehört zum Zug direkt davor; Kommentare kommen bei chess.com nach jedem Zug
  const tokens = [];
  const re = /\{([^}]*)\}|\(|\)|;[^\n]*|([^\s(){}]+)/g;
  let depth = 0, m;
  while ((m = re.exec(text))) {
    const t = m[0];
    if (t === '(') { depth++; continue; }
    if (t === ')') { depth--; continue; }
    if (depth > 0) continue;
    if (m[1] != null) {
      const c = /%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(m[1]);
      if (c && tokens.length) clocks[tokens.length - 1] = +c[1] * 3600 + +c[2] * 60 + +c[3];
      continue;
    }
    if (t[0] === ';' || t[0] === '$') continue;
    const san = t.replace(/^\d+\.(\.\.)?/, '');
    if (!san || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(san)) continue;
    tokens.push(san.replace(/[!?]+$/, ''));
  }
  return { sans: tokens, clocks };
}

export function parseTimeControl(tc) {
  if (!tc || tc.includes('/')) return null; // Täglich: "1/86400"
  const [b, i] = tc.split('+');
  const base = +b, inc = +(i || 0);
  return Number.isFinite(base) && base > 0 ? { base, inc } : null;
}

// Eröffnungsname aus dem ECOUrl/eco-Link von chess.com
// "…/openings/Sicilian-Defense-Najdorf-Variation-6.Be3-e5" → "Sicilian Defense: Najdorf Variation"
const FAMILY_END = /^(Defense|Defence|Opening|Game|Attack|Gambit|System|Countergambit|Indian)$/;
export function openingFromUrl(url) {
  const slug = decodeURIComponent(String(url || '').split('/openings/')[1] || '').split(/[?#]/)[0];
  if (!slug) return null;
  const words = [];
  for (const w of slug.split('-')) { if (/^\d+\./.test(w) || /^\d+$/.test(w)) break; words.push(w); }
  if (!words.length) return null;
  let cut = words.findIndex(w => FAMILY_END.test(w));
  if (cut < 0) cut = Math.min(1, words.length - 1);
  const family = words.slice(0, cut + 1).join(' ');
  const rest = words.slice(cut + 1).join(' ');
  return { family, name: rest ? `${family}: ${rest}` : family };
}

// Mit der lichess-Eröffnungsliste (Schlüssel: die ersten drei FEN-Felder) den genauesten Namen finden
export function openingFromMoves(sans, openings, maxPlies = 24) {
  if (!openings) return null;
  const c = new Chess();
  let hit = null, ply = 0;
  for (const san of sans.slice(0, maxPlies)) {
    try { c.move(san); } catch { break; }
    ply++;
    const o = openings[c.fen().split(' ').slice(0, 3).join(' ')];
    if (o) hit = { eco: o[0], name: o[1], family: o[1].split(':')[0], ply };
  }
  return hit;
}

// Eine chess.com-Partie (JSON aus dem Monatsarchiv) aus Sicht von `user`
export function normalizeGame(g, user, { openings = null, keepPgn = true } = {}) {
  if (!g || g.rules !== 'chess' || !g.pgn || !g.white || !g.black) return null;
  const u = String(user).toLowerCase();
  const color = g.white.username?.toLowerCase() === u ? 'white' : g.black.username?.toLowerCase() === u ? 'black' : null;
  if (!color) return null;
  const me = color === 'white' ? g.white : g.black;
  const opp = color === 'white' ? g.black : g.white;
  const h = parseHeaders(g.pgn);
  const { sans, clocks } = parseMoves(g.pgn);
  const tc = parseTimeControl(g.time_control || h.TimeControl);
  const op = openingFromMoves(sans, openings) || openingFromUrl(g.eco || h.ECOUrl) || { family: 'Unbekannt', name: 'Unbekannt' };
  if (!op.eco && h.ECO) op.eco = h.ECO;

  // Bedenkzeit: eigene Züge sind gerade (Weiß) bzw. ungerade (Schwarz) Halbzüge
  let clock = null;
  if (tc && clocks.length) {
    const start = color === 'white' ? 0 : 1;
    let prev = tc.base, spent = 0, n = 0, minLeft = tc.base;
    for (let i = start; i < sans.length; i += 2) {
      const c = clocks[i];
      if (c == null) continue;
      spent += Math.max(0, prev - c + tc.inc); n++;
      prev = c; minLeft = Math.min(minLeft, c);
    }
    if (n) clock = { avg: +(spent / n).toFixed(2), minLeft: +minLeft.toFixed(1), low: minLeft <= Math.max(10, tc.base * 0.1) };
  }

  const id = 'cc-' + String(g.url || g.uuid || '').split('/').pop();
  return {
    v: DATA_VERSION,
    id, url: g.url || null, end: g.end_time || 0,
    tc: g.time_class || 'unknown', timeControl: g.time_control || null, rated: g.rated !== false,
    color, rating: me.rating ?? null, oppName: opp.username, oppRating: opp.rating ?? null,
    res: resultOf(me.result), how: howOf(me, opp),
    acc: g.accuracies?.[color] ?? null, oppAcc: g.accuracies?.[color === 'white' ? 'black' : 'white'] ?? null,
    opening: { family: op.family, name: op.name, eco: op.eco || null },
    line: sans.slice(0, 12), plies: sans.length,
    clock,
    pgn: keepPgn ? g.pgn : undefined,
  };
}
