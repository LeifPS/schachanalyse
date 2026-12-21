// Spielerprofil: öffentliche Schnittstelle für die anderen Teile der App.
//
//   import { loadProfile, cachedProfile, trainingFocus, profileUser } from './profile/index.js';
//   const p = await loadProfile('name');      // lädt/aktualisiert von chess.com, rechnet neu
//   const p = await cachedProfile();          // letztes gespeichertes Profil, ohne Netz
//   trainingFocus(p)                          // sortierte Schwerpunkte fürs Training
//
// Nach jedem Neuberechnen wird das Ereignis "afterchess:profile" (detail: Profil) ausgelöst.
import { syncGames } from './sync.js';
import { buildProfile } from './build.js';
import { idbGet, idbSet, idbList, lsGet, lsSet } from '../store.js';

export { buildProfile, trainingFocus, toTrainingProfile, repertoireTree, strengthsAndWeaknesses, TC_NAMES, HOW_NAMES, MOTIF_NAMES, PHASE_NAMES } from './build.js';
export { normalizeGame } from './parse.js';
export { syncGames } from './sync.js';

const idbCache = { get: k => idbGet(k), set: (k, v) => idbSet(k, v) };

// Wessen Profil? Zuerst das ausdrücklich gewählte, sonst der Name aus der Einrichtung.
export function profileUser() {
  return lsGet('profileUser', '') || lsGet('statsUser', '') || lsGet('ccUser', '');
}

export async function cachedProfile(user = profileUser()) {
  if (!user) return null;
  return (await idbGet(`profile|${user.toLowerCase()}`)) || null;
}

// Weitere Partien (z. B. Lichess-Konten aus sources/), die ins Profil einfließen sollen
let extraRecords = async () => [];
export function setExtraRecords(fn) { extraRecords = fn || (async () => []); }

let running = null;
export async function loadProfile(user = profileUser(), { months = 12, openings = null, onProgress } = {}) {
  if (!user) throw new Error('Kein chess.com-Name');
  const u = user.toLowerCase();
  if (running?.u === u && running.months === months) return running.p;
  const p = (async () => {
    const { records: own, stats, player } = await syncGames(u, { cache: idbCache, months, openings, onProgress });
    const minEnd = Number.isFinite(months) ? Date.now() / 1000 - months * 31 * 86400 : 0;
    const extra = (await extraRecords(u).catch(() => [])).filter(r => r && (r.end || 0) >= minEnd);
    const ids = new Set(own.map(r => r.id));
    const records = own.concat(extra.filter(r => !ids.has(r.id)));
    const tags = (await idbList('tags|')).map(([, v]) => v);
    const account = player ? {
      username: player.username, name: player.name || null, title: player.title || null, country: player.country || null,
      avatar: player.avatar || null, joined: player.joined || null, lastOnline: player.last_online || null, url: player.url || null,
    } : null;
    const prof = buildProfile(records, { user: player?.username || user, stats, tags, account });
    prof.months = months;
    // PGNs gehören nicht ins gespeicherte Profil; sie liegen schon in den Monats-Einträgen
    await idbSet(`profile|${u}`, prof);
    lsSet('profileUser', user);
    document.dispatchEvent(new CustomEvent('afterchess:profile', { detail: prof }));
    return prof;
  })();
  running = { u, months, p };
  try { return await p; } finally { running = null; }
}

// Alle Partie-Datensätze (aus dem Zwischenspeicher), z. B. um eine Eröffnung als Liste zu zeigen
export async function profileGames(user = profileUser()) {
  if (!user) return [];
  const u = user.toLowerCase();
  return (await idbList(`prof|${u}|`)).flatMap(([, v]) => v || []);
}
