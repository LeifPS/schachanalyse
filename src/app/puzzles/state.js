// Gespeicherter Stand der Puzzle-Modi (localStorage „puz“, wird über Geräte abgeglichen).
import { lsGet, lsSet } from '../store.js';
import { START, dayKey } from './logic.js';

const KEY = 'puz';
const fresh = () => ({
  v: 1,
  rating: null,           // { r, rd, n } Aufgaben-Wertung, null = noch nicht gestartet
  hist: [],               // [[tag, r], …] Wertungsverlauf (letzter Wert je Tag)
  themes: {},             // { thema: { n, ok } } alle gewerteten Versuche
  seen: [],               // zuletzt gesehene Aufgaben-IDs (gegen Wiederholungen)
  rush: {},               // { modus: { best, runs, last:[score…] } }
  daily: {},              // { 'YYYY-MM-DD': { solved, marks:['ok'|'bad'|'hint'], ts } }
  cards: {},              // { mattbild: gelöst }
  coords: {},             // { find|name: best }
  blind: { best: 0, level: 1 },
  vis: { best: 0, level: 1 },
  solved: 0, tries: 0,
  xp: 0, days: {},        // { tag: gelöste Aufgaben } für die Aktivität
});

let S = null;
export function get() {
  if (!S) S = { ...fresh(), ...lsGet(KEY, {}) };
  return S;
}
export function save() { lsSet(KEY, S); }
export function reset() { S = fresh(); save(); }

export const seenSet = () => new Set(get().seen);
export function markSeen(id) {
  const s = get();
  s.seen.push(id);
  if (s.seen.length > 4000) s.seen.splice(0, s.seen.length - 4000);
}

/** Versuch verbuchen (alle Modi): Themen-Statistik und Aktivität */
export function recordAttempt(p, ok) {
  const s = get();
  s.tries++; if (ok) s.solved++;
  for (const t of p.themes) { const x = (s.themes[t] ||= { n: 0, ok: 0 }); x.n++; if (ok) x.ok++; }
  const d = dayKey();
  s.days[d] = (s.days[d] || 0) + (ok ? 1 : 0);
  const keys = Object.keys(s.days);
  if (keys.length > 400) for (const k of keys.sort().slice(0, keys.length - 400)) delete s.days[k];
  markSeen(p.id);
}

export function ratingOf() { return get().rating || { ...START }; }
export function setRating(r) {
  const s = get();
  s.rating = { r: r.r, rd: r.rd, n: r.n };
  const d = dayKey();
  if (s.hist.at(-1)?.[0] === d) s.hist.at(-1)[1] = r.r; else s.hist.push([d, r.r]);
  if (s.hist.length > 365) s.hist.splice(0, s.hist.length - 365);
}
