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
