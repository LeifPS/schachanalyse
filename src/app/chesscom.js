// chess.com Published-Data API (über den eigenen Worker-Proxy)
const base = '/api/cc/';

async function get(path) {
  const r = await fetch(base + path);
  if (r.status === 404) throw new Error('Nicht gefunden');
  if (r.status === 429) throw new Error('chess.com bremst gerade (zu viele Anfragen). Kurz warten.');
  if (!r.ok) throw new Error('chess.com antwortet nicht (' + r.status + ')');
  return r.json();
}

export async function profile(user) { return get(`player/${user.toLowerCase()}`); }
export async function playerStats(user) { return get(`player/${user.toLowerCase()}/stats`); }

// Letzte Partien (neueste zuerst), lädt so viele Monatsarchive wie nötig
export async function recentGames(user, want = 30, onMonth) {
  const u = user.toLowerCase();
  const { archives } = await get(`player/${u}/games/archives`);
  if (!archives?.length) return [];
  const out = [];
  for (let k = archives.length - 1; k >= 0 && out.length < want; k--) {
    const path = archives[k].split('/pub/')[1];
    const { games } = await get(path);
    onMonth?.(path);
    const list = (games || []).filter(g => g.pgn && g.rules === 'chess').reverse();
    out.push(...list);
    if (archives.length - k > 24) break;
  }
  return out.slice(0, want);
}

const TIME = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Schnellschach', daily: 'Täglich' };
export const timeClass = t => TIME[t] || t;

export function resultFor(g, user) {
  const u = user.toLowerCase();
  const me = g.white.username.toLowerCase() === u ? g.white : g.black;
  const r = me.result;
  if (r === 'win') return 'win';
  if (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(r)) return 'draw';
  return 'loss';
}

// Profile zwischenspeichern (für Flaggen usw.)
const profCache = new Map();
export function profileCached(user) {
  const u = String(user || '').toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(u)) return Promise.resolve(null);
  if (!profCache.has(u)) profCache.set(u, profile(u).catch(() => null));
  return profCache.get(u);
}
// chess.com-Ländercode (aus https://api.chess.com/pub/country/DE) → Datei in /flags
const SPECIAL = { XE: 'gb-eng', XS: 'gb-sct', XW: 'gb-wls', XI: 'gb-nir', XK: 'xk', XC: 'es-ct', XG: 'es-ga', XB: 'es-pv' };
export function countryOf(prof) {
  const code = (prof?.country || '').split('/').pop().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX') return null;
  let name = code;
  try { name = new Intl.DisplayNames(['de'], { type: 'region' }).of(code) || code; } catch {}
  const names = { XE: 'England', XS: 'Schottland', XW: 'Wales', XI: 'Nordirland', XK: 'Kosovo', XC: 'Katalonien', XG: 'Galicien', XB: 'Baskenland' };
  return { file: SPECIAL[code] || code.toLowerCase(), name: names[code] || name };
}
