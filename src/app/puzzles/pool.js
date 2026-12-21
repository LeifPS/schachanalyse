// Lädt den Aufgaben-Pool in Häppchen (public/puzzles/, erzeugt von
// scripts/gen-puzzle-pool.mjs) und hält geladene Dateien im Speicher.
import { bandFor, pick, plies } from './logic.js';

const BASE = '/puzzles/';
const cache = new Map();

function load(name) {
  if (!cache.has(name)) cache.set(name, fetch(BASE + name).then(r => { if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`); return r.json(); }).catch(e => { cache.delete(name); throw e; }));
  return cache.get(name);
}

export const index = () => load('index.json');
export const daily = () => load('daily.json');
export const themeList = t => load(`t-${t}.json`);
export const band = lo => load(`r${lo}.json`);

// Aufgabe als Objekt: { id, fen, moves:[uci…], rating, themes:[name…] }
export async function decode(p) {
  const ix = await index();
  return { id: p[0], fen: p[1], moves: p[2].split(' '), rating: p[3], themes: p[4].map(i => ix.themes[i]).filter(Boolean) };
}

/**
 * Nächste Aufgabe holen.
 * opts: { target, theme (Name), seen:Set, minPlies, maxPlies, spread }
 */
export async function next(opts = {}) {
  const ix = await index();
  const ti = opts.theme ? ix.themes.indexOf(opts.theme) : -1;
  let list;
  if (ti >= 0) list = await themeList(opts.theme);
  else {
    const lo = bandFor(opts.target ?? 1200, ix.bands);
    list = await band(lo);
    // Für lange Aufgaben (Visualisierung) reicht ein Band manchmal nicht: Nachbarn dazu
    if (opts.minPlies && list.filter(p => plies(p) >= opts.minPlies).length < 20) {
      const near = ix.bands.filter(b => Math.abs(b[0] - lo) <= 200 && b[0] !== lo).map(b => b[0]);
      list = list.concat(...await Promise.all(near.map(band)));
    }
  }
  const p = pick(list, { ...opts, theme: ti >= 0 ? ti : null });
  return p ? decode(p) : null;
}

/** Vorladen (z. B. die nächsten Rush-Bänder), Fehler egal */
export function prefetch(targets) {
  index().then(ix => { for (const t of targets) band(bandFor(t, ix.bands)).catch(() => {}); }).catch(() => {});
}
