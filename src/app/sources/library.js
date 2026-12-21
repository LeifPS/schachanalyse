// Konten und Partie-Bibliothek: mehrere chess.com- und Lichess-Konten, deren Partien
// lokal gespeichert werden (IndexedDB). chess.com nutzt den Zwischenspeicher des
// Spielerprofils (prof|…), Lichess eigene Einträge (lig|<name>).
import { lsGet, lsSet, idbGet, idbSet, idbList } from '../store.js';
import { getMe } from '../core/me.js';
import { syncGames } from '../profile/sync.js';
import * as li from './lichess.js';

export const SITES = { chesscom: 'chess.com', lichess: 'Lichess' };
const KEY = 'sources';
const idbCache = { get: k => idbGet(k), set: (k, v) => idbSet(k, v) };

const norm = u => String(u || '').trim();
export const accKey = a => `${a.site}:${a.user.toLowerCase()}`;

// Alle Konten. Der chess.com-Name aus der Einrichtung gehört immer dazu.
export function accounts() {
  const me = getMe().toLowerCase();
  const list = lsGet(KEY, []).filter(a => a && SITES[a.site] && a.user)
    .map(a => ({ ...a, main: a.site === 'chesscom' && a.user.toLowerCase() === me }));
  if (me && !list.some(a => a.main)) list.unshift({ site: 'chesscom', user: getMe(), main: true, addedAt: 0 });
  return list;
}

function save(list) {
  lsSet(KEY, list.filter(a => !(a.main && !a.lastSync && !a.addedAt)).map(({ main, ...a }) => a));
  document.dispatchEvent(new CustomEvent('afterchess:sources', { detail: list }));
}

export function updateAccount(site, user, patch) {
  const list = accounts();
  const k = `${site}:${user.toLowerCase()}`;
  const i = list.findIndex(a => accKey(a) === k);
  if (i < 0) list.push({ site, user, addedAt: Date.now(), ...patch });
  else list[i] = { ...list[i], ...patch };
  save(list);
  return list.find(a => accKey(a) === k);
}

export function removeAccount(site, user) {
  const k = `${site}:${user.toLowerCase()}`;
  save(accounts().filter(a => accKey(a) !== k || a.main));
}

// Konto prüfen und anlegen; liefert das Konto mit Kurzinfo
export async function addAccount(site, name) {
  const user = norm(name);
  if (!user) throw new Error('Bitte einen Namen eingeben.');
  if (site === 'lichess') {
    let u;
    try { u = await li.fetchUser(user); }
    catch (e) { throw e.status === 404 ? new Error(`Den Spieler „${user}“ gibt es auf Lichess nicht.`) : e; }
    return updateAccount('lichess', u.username, { info: li.accountSummary(u) });
  }
  if (!/^[a-z0-9_-]{1,40}$/i.test(user)) throw new Error('Ungültiger chess.com-Name');
  const r = await fetch(`/api/cc/player/${user.toLowerCase()}`);
  if (r.status === 404) throw new Error(`Den Spieler „${user}“ gibt es auf chess.com nicht.`);
  const p = r.ok ? await r.json() : null;
  return updateAccount('chesscom', p?.username || user, { info: p ? { username: p.username, title: p.title || null, url: p.url } : null });
}

// ---------- Partien holen ----------

// Lichess: alle gespeicherten Partien eines Kontos
export async function lichessRecords(user) {
  return (await idbGet(`lig|${user.toLowerCase()}`)) || [];
}

/**
 * Lichess-Partien laden: beim ersten Mal bis `max`, danach nur Neues seit der letzten.
 * onProgress(n) meldet die Zahl der bisher empfangenen Partien.
 */
export async function syncLichess(user, { max = 1000, openings = null, onProgress, signal, full = false } = {}) {
  const u = user.toLowerCase();
  const have = full ? [] : await lichessRecords(u);
  const newest = have.reduce((m, r) => Math.max(m, r.end || 0), 0);
  const fresh = [];
  let n = 0;
  await li.streamGames(user, { max: newest ? 1000 : max, since: newest ? newest * 1000 + 1 : null }, g => {
    n++;
    const r = li.normalizeLichess(g, u, { openings });
    if (r) fresh.push(r);
    if (n % 10 === 0) onProgress?.(n);
  }, { signal });
  onProgress?.(n);
  const ids = new Set(fresh.map(r => r.id));
  const all = [...fresh, ...have.filter(r => !ids.has(r.id))].sort((a, b) => b.end - a.end).slice(0, 5000);
  await idbSet(`lig|${u}`, all, true);
  const info = await li.fetchUser(user).then(li.accountSummary).catch(() => null);
  updateAccount('lichess', user, { lastSync: Date.now(), count: all.length, ...(info ? { info } : {}) });
  return { fresh, all };
}

// chess.com: über den Profil-Zwischenspeicher (abgeschlossene Monate werden nicht neu geladen)
export async function syncChesscom(user, { months = 12, openings = null, onProgress } = {}) {
  const before = await chesscomRecords(user);
  const known = new Set(before.map(r => r.id));
  const { records } = await syncGames(user, { cache: idbCache, months, openings, onProgress });
  updateAccount('chesscom', user, { lastSync: Date.now(), count: (await chesscomRecords(user)).length });
  return { fresh: records.filter(r => !known.has(r.id)), all: records };
}

export async function chesscomRecords(user) {
  const u = user.toLowerCase();
  const seen = new Set();
  return (await idbList(`prof|${u}|`)).flatMap(([, v]) => v || []).filter(r => r?.id && !seen.has(r.id) && seen.add(r.id));
}

export function syncAccount(a, opts = {}) {
  return a.site === 'lichess' ? syncLichess(a.user, opts) : syncChesscom(a.user, { ...opts, months: opts.months || a.months || 12 });
}

// Alle Partien aller Konten, mit `owner` (wessen Konto) und `site`
export async function allRecords(list = accounts()) {
  const out = [];
  const seen = new Set();
  for (const a of list) {
    const recs = a.site === 'lichess' ? await lichessRecords(a.user) : await chesscomRecords(a.user);
    for (const r of recs) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({ ...r, site: r.site || a.site, owner: a.user });
    }
  }
  return out;
}

// Für das Spielerprofil: zusätzliche Partien außer denen des chess.com-Hauptkontos
export async function extraProfileRecords(mainUser) {
  const m = String(mainUser || '').toLowerCase();
  const list = accounts().filter(a => !(a.site === 'chesscom' && a.user.toLowerCase() === m) && a.includeInProfile !== false);
  return allRecords(list);
}
