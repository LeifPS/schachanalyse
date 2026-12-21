// Lichess als zweite Partie-Quelle. Reine Logik plus dünne Netz-Funktionen, denen
// fetch übergeben werden kann (Tests). Die Lichess-API erlaubt Aufrufe direkt aus dem
// Browser (CORS), ein Umweg über den Worker ist nicht nötig.
//
//   fetchUser(name)                     → Konto mit Wertungen
//   streamGames(name, opts, onGame)     → Partien als NDJSON-Strom, eine nach der anderen
//   fetchGame(id)                       → eine einzelne Partie (für Links)
//   normalizeLichess(json, name)        → Datensatz wie profile/parse.js#normalizeGame
import { parseMoves, openingFromMoves } from '../profile/parse.js';
import { lichessToChesscom } from './rating.js';

export const API = 'https://lichess.org';
export const DATA_VERSION = 1;

// Lichess-Geschwindigkeit → Afterchess-Zeitklasse (wie chess.com)
const SPEED = { ultraBullet: 'bullet', bullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'rapid', correspondence: 'daily' };
export const speedToTc = s => SPEED[s] || 'unknown';
export const SPEED_NAMES = { ultraBullet: 'UltraBullet', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Schnellschach', classical: 'Klassisch', correspondence: 'Fernschach' };

export const validUser = u => /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,29}$/.test(String(u || ''));

// Wie endete die Partie? Gleiche Schlüssel wie profile/parse.js (HOW_NAMES)
const HOW = {
  mate: 'matt', resign: 'aufgabe', outoftime: 'zeit', timeout: 'abbruch', stalemate: 'patt',
  draw: 'einigung', insufficientMaterialClaim: 'material', cheat: 'sonst', noStart: 'abbruch', variantEnd: 'sonst',
};
export function howOfLichess(g) {
  if (g.status === 'draw') {
    // Lichess unterscheidet Remis nicht genauer; Wiederholung erkennen wir nicht sicher
    return 'einigung';
  }
  if (g.status === 'outoftime' && !g.winner) return 'zeit_material';
  return HOW[g.status] || 'sonst';
}

export function resultOfLichess(g, color) {
  if (!g.winner) return 'draw';
  return g.winner === color ? 'win' : 'loss';
}

// Lichess speichert Uhrzeiten in Hundertstelsekunden, eine je Halbzug
export function clockUse(clocks, clock, color) {
  if (!clock || !Array.isArray(clocks) || !clocks.length) return null;
  const base = clock.initial, inc = clock.increment || 0;
  if (!(base > 0)) return null;
  const start = color === 'white' ? 0 : 1;
  let prev = base, spent = 0, n = 0, minLeft = base;
  for (let i = start; i < clocks.length; i += 2) {
    const c = clocks[i] / 100;
    if (!Number.isFinite(c)) continue;
    spent += Math.max(0, prev - c + inc); n++;
    prev = c; minLeft = Math.min(minLeft, c);
  }
  if (!n) return null;
  return { avg: +(spent / n).toFixed(2), minLeft: +minLeft.toFixed(1), low: minLeft <= Math.max(10, base * 0.1) };
}

const nameOf = p => p?.user?.name || (p?.aiLevel ? `Stockfish Stufe ${p.aiLevel}` : 'Anonym');

// PGN aus den JSON-Feldern bauen, falls die API kein pgn mitgeschickt hat
export function pgnFromJson(g) {
  const d = new Date(g.createdAt || 0);
  const ymd = `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`;
  const res = !g.winner ? (g.status === 'started' ? '*' : '1/2-1/2') : g.winner === 'white' ? '1-0' : '0-1';
  const H = [['Event', `${g.rated ? 'Rated' : 'Casual'} ${g.speed || ''} game`.replace(/\s+/g, ' ').trim()], ['Site', `${API}/${g.id}`], ['Date', ymd],
    ['White', nameOf(g.players?.white)], ['Black', nameOf(g.players?.black)], ['Result', res]];
  if (g.players?.white?.rating) H.push(['WhiteElo', String(g.players.white.rating)]);
  if (g.players?.black?.rating) H.push(['BlackElo', String(g.players.black.rating)]);
  if (g.clock) H.push(['TimeControl', `${g.clock.initial}+${g.clock.increment}`]);
  if (g.opening?.eco) H.push(['ECO', g.opening.eco]);
  if (g.opening?.name) H.push(['Opening', g.opening.name]);
  if (g.initialFen) { H.push(['FEN', g.initialFen]); H.push(['SetUp', '1']); }
  const sans = String(g.moves || '').split(' ').filter(Boolean);
  const clk = cs => { const s = cs / 100, h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = Math.floor(s % 60); return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}`; };
  const parts = [];
  sans.forEach((san, i) => {
    if (i % 2 === 0) parts.push(`${i / 2 + 1}.`);
    parts.push(san);
    if (g.clocks?.[i] != null) parts.push(`{ [%clk ${clk(g.clocks[i])}] }`);
  });
  parts.push(res);
  return H.map(([k, v]) => `[${k} "${String(v).replace(/"/g, "'")}"]`).join('\n') + '\n\n' + parts.join(' ') + '\n';
}

/**
 * Eine Lichess-Partie (JSON aus /api/games/user) aus Sicht von `user`.
 * Gleiche Felder wie der chess.com-Datensatz aus profile/parse.js, zusätzlich
 * `site: 'lichess'`, `speed` und die Originalwertungen (`ratingLi`, `oppRatingLi`).
 * `rating`/`oppRating` sind auf die chess.com-Skala umgerechnet, damit das Profil
 * beide Quellen mischen kann.
 */
export function normalizeLichess(g, user, { openings = null, keepPgn = true } = {}) {
  if (!g || !g.id || !g.players) return null;
  if (g.variant && g.variant !== 'standard') return null;
  if (['aborted', 'noStart', 'created', 'started', 'unknownFinish'].includes(g.status)) return null;
  const u = String(user).toLowerCase();
  const wid = g.players.white?.user?.id || g.players.white?.user?.name?.toLowerCase();
  const bid = g.players.black?.user?.id || g.players.black?.user?.name?.toLowerCase();
  const color = wid === u ? 'white' : bid === u ? 'black' : null;
  if (!color) return null;
  const oc = color === 'white' ? 'black' : 'white';
  const me = g.players[color], opp = g.players[oc];
  const pgn = g.pgn || pgnFromJson(g);
  const sans = g.moves ? String(g.moves).split(' ').filter(Boolean) : parseMoves(pgn).sans;
  if (!sans.length) return null;
  const tc = speedToTc(g.speed);
  const fromList = g.initialFen ? null : openingFromMoves(sans, openings);
  const op = fromList || (g.opening ? { family: g.opening.name.split(':')[0], name: g.opening.name, eco: g.opening.eco } : { family: 'Unbekannt', name: 'Unbekannt' });
  if (!op.eco && g.opening?.eco) op.eco = g.opening.eco;
  return {
    v: DATA_VERSION, site: 'lichess',
    id: 'li-' + g.id, url: `${API}/${g.id}${color === 'black' ? '/black' : ''}`,
    end: Math.round((g.lastMoveAt || g.createdAt || 0) / 1000),
    tc, speed: g.speed || null, timeControl: g.clock ? `${g.clock.initial}+${g.clock.increment}` : g.daysPerTurn ? `1/${g.daysPerTurn * 86400}` : null,
    rated: !!g.rated,
    color,
    rating: lichessToChesscom(me.rating, tc), oppName: nameOf(opp), oppRating: lichessToChesscom(opp.rating, tc),
    ratingLi: me.rating ?? null, oppRatingLi: opp.rating ?? null, ratingDiff: me.ratingDiff ?? null,
    bot: !!opp.aiLevel,
    res: resultOfLichess(g, color), how: howOfLichess(g),
    // Lichess-Genauigkeit (nur wenn die Partie dort schon analysiert wurde)
    acc: me.analysis?.accuracy ?? null, oppAcc: opp.analysis?.accuracy ?? null,
    opening: { family: op.family, name: op.name, eco: op.eco || null },
    line: sans.slice(0, 12), plies: sans.length,
    clock: clockUse(g.clocks, g.clock, color),
    pgn: keepPgn ? pgn : undefined,
  };
}

// NDJSON-Text in Objekte zerlegen; `rest` ist die unvollständige letzte Zeile
export function splitNdjson(buffer) {
  const lines = buffer.split('\n');
  const rest = lines.pop();
  const items = [];
  for (const l of lines) { const t = l.trim(); if (!t) continue; try { items.push(JSON.parse(t)); } catch {} }
  return { items, rest };
}

// Adresse für den Partie-Export eines Spielers
export function gamesUrl(user, { max = 300, since = null, until = null, perfType = null, rated = null } = {}) {
  const q = new URLSearchParams({ max: String(max), pgnInJson: 'true', clocks: 'true', opening: 'true', accuracy: 'true', moves: 'true', tags: 'true', sort: 'dateDesc', finished: 'true' });
  if (since) q.set('since', String(since));
  if (until) q.set('until', String(until));
  if (perfType) q.set('perfType', perfType);
  if (rated != null) q.set('rated', String(rated));
  return `${API}/api/games/user/${encodeURIComponent(user)}?${q}`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, fetchFn, accept = 'application/json') {
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await fetchFn(url, { headers: { Accept: accept } }); }
    catch (e) { if (attempt < 2) { await sleep(1000 * (attempt + 1)); continue; } throw new Error('Lichess ist gerade nicht erreichbar.'); }
    // Lichess verlangt nach 429 eine volle Minute Pause
    if (r.status === 429) { if (attempt < 1) { await sleep(61000); continue; } throw new Error('Lichess bremst gerade (zu viele Anfragen). Bitte in einer Minute nochmal.'); }
    if (r.status === 404) { const e = new Error('Nicht gefunden'); e.status = 404; throw e; }
    if (!r.ok) throw new Error('Lichess antwortet nicht (' + r.status + ')');
    return r;
  }
}

export async function fetchUser(user, fetchFn = fetch) {
  if (!validUser(user)) throw new Error('Ungültiger Lichess-Name');
  const r = await get(`${API}/api/user/${encodeURIComponent(user)}`, fetchFn);
  const u = await r.json();
  if (u.disabled) throw new Error('Dieses Lichess-Konto ist geschlossen.');
  return u;
}

// Kurzfassung des Kontos für die Anzeige
export function accountSummary(u) {
  const perfs = {};
  for (const k of ['bullet', 'blitz', 'rapid', 'classical', 'correspondence']) {
    const p = u.perfs?.[k];
    if (p?.games) perfs[k] = { rating: p.rating, games: p.games, prov: !!p.prov };
  }
  return {
    username: u.username, id: u.id, title: u.title || null, flag: u.profile?.flag || u.profile?.country || null,
    createdAt: u.createdAt || null, seenAt: u.seenAt || null, games: u.count?.all ?? null, rated: u.count?.rated ?? null, perfs,
    puzzle: u.perfs?.puzzle?.rating ?? null, url: u.url || `${API}/@/${u.username}`,
  };
}

/**
 * Partien als Strom laden. onGame(json) wird für jede Partie aufgerufen, sobald sie da ist.
 * Liefert die Zahl der Partien. `signal` bricht ab.
 */
export async function streamGames(user, opts = {}, onGame, { fetchFn = fetch, signal } = {}) {
  if (!validUser(user)) throw new Error('Ungültiger Lichess-Name');
  const r = await get(gamesUrl(user, opts), (u, o) => fetchFn(u, { ...o, signal }), 'application/x-ndjson');
  let n = 0;
  const handle = items => { for (const it of items) { n++; onGame(it); } };
  if (r.body?.getReader) {
    const reader = r.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const { items, rest } = splitNdjson(buf);
      buf = rest;
      handle(items);
    }
    handle(splitNdjson(buf + '\n').items);
  } else {
    handle(splitNdjson((await r.text()) + '\n').items);
  }
  return n;
}

// Partie-ID aus einem Lichess-Link oder einer nackten ID
export function gameIdFromUrl(s) {
  const t = String(s || '').trim();
  const m = /lichess\.org\/(?:game\/export\/)?([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?(?:\/(?:white|black))?(?:[/?#].*)?$/.exec(t) || /^([a-zA-Z0-9]{8})$/.exec(t);
  return m ? m[1] : null;
}

export async function fetchGame(id, fetchFn = fetch) {
  const q = new URLSearchParams({ pgnInJson: 'true', clocks: 'true', opening: 'true', accuracy: 'true' });
  const r = await get(`${API}/game/export/${id}?${q}`, fetchFn);
  return r.json();
}
