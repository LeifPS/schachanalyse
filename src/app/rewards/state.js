// Gespeicherter Stand der Motivation (localStorage „rewards“, wird über Geräte abgeglichen).
// Der Zähler-Schnappschuss („rewardsSnap“) bleibt je Gerät, damit Daten aus dem
// Abgleich keine doppelten XP geben.
import { lsGet, lsSet } from '../store.js';

const KEY = 'rewards';
export const fresh = () => ({
  v: 1,
  xp: 0,
  skills: {},          // { tactics: xp, … }
  days: {},            // { 'YYYY-MM-DD': { xp, sk: { skill: xp } } }
  goal: 60,            // Tagesziel in XP
  streak: 0, best: 0, last: '', freeze: 0, frozen: [],
  badges: {},          // { id: { t: stufe, ts } }
  specials: {},        // { id: ts }
  log: [],             // [{ ts, label, xp, n }] die letzten 60
  seeded: false,
  lastActive: '',
  push: { on: false, hour: 19, games: true },
});

let S = null;
export function get() {
  if (!S) { const x = lsGet(KEY, null); S = { ...fresh(), ...(x || {}) }; }
  return S;
}
export function save() { lsSet(KEY, S); }
/** Nach einem Abgleich neu einlesen */
export function reload() { S = null; return get(); }

export const getSnap = () => lsGet('rewardsSnap', null);
export const setSnap = c => lsSet('rewardsSnap', c, true);

export function trimDays(s, keep = 420) {
  const keys = Object.keys(s.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - keep))) delete s.days[k];
}
