// Spielerprofil, Teil 3: Partien von chess.com laden und zwischenspeichern.
// Abgeschlossene Monatsarchive ändern sich nicht mehr und werden dauerhaft gespeichert;
// nur der laufende Monat wird bei jedem Abgleich neu geholt.
// Netz und Speicher werden übergeben, damit das Modul auch ohne Browser läuft.
import { normalizeGame, DATA_VERSION } from './parse.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Standard: über den eigenen Worker-Proxy (/api/cc/…)
export async function proxyFetch(path) {
  for (let attempt = 0; ; attempt++) {
    const r = await fetch('/api/cc/' + path);
    if (r.status === 429 && attempt < 3) { await sleep(1500 * (attempt + 1)); continue; }
    if (r.status === 404) { const e = new Error('Nicht gefunden'); e.status = 404; throw e; }
    if (!r.ok) throw new Error('chess.com antwortet nicht (' + r.status + ')');
    return r.json();
  }
}

// Monatsarchiv-URL → "2026/12"
const monthOf = url => url.split('/').slice(-2).join('/');

/**
 * Alle Partien eines Spielers holen.
 * @param {string} user chess.com-Name
 * @param {object} o
 *   fetchJson(path)        – liefert JSON zu "player/…" (Standard: Worker-Proxy)
 *   cache                  – { get(key), set(key, value) } (async), z. B. IndexedDB
 *   months                 – wie viele Monate zurück (Standard 12, Infinity = alle)
 *   openings               – lichess-Eröffnungsliste für genaue Namen (optional)
 *   onProgress(done, all)  – Fortschritt
 *   now                    – Zeitpunkt (für Tests)
 * @returns {Promise<{records, stats, player, archives}>}
 */
export async function syncGames(user, { fetchJson = proxyFetch, cache = null, months = 12, openings = null, onProgress, now = Date.now(), concurrency = 2 } = {}) {
  const u = String(user || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(u)) throw new Error('Ungültiger Benutzername');
  const [player, stats, { archives = [] }] = await Promise.all([
    fetchJson(`player/${u}`),
    fetchJson(`player/${u}/stats`).catch(() => null),
    fetchJson(`player/${u}/games/archives`),
  ]);
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - (Number.isFinite(months) ? months - 1 : 1e4), 1);
  const minMonth = cutoff.toISOString().slice(0, 7).replace('-', '/');
  const current = new Date(now).toISOString().slice(0, 7).replace('-', '/');
  const wanted = archives.filter(a => monthOf(a) >= minMonth);

  const opKey = openings ? 'op' : 'url';
  const out = new Array(wanted.length);
  let done = 0, next = 0;
  onProgress?.(0, wanted.length);
  const worker = async () => {
    while (next < wanted.length) {
      const k = next++;
      const m = monthOf(wanted[k]);
      const key = `prof|${u}|${m}|${DATA_VERSION}|${opKey}`;
      let recs = m < current && cache ? await cache.get(key) : null;
      if (!recs) {
        const { games = [] } = await fetchJson(`player/${u}/games/${m}`);
        recs = games.map(g => normalizeGame(g, u, { openings })).filter(Boolean);
        if (cache) await cache.set(key, recs);
      }
      out[k] = recs;
      onProgress?.(++done, wanted.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, wanted.length) }, worker));
  const seen = new Set();
  const records = out.flat().filter(r => r && !seen.has(r.id) && seen.add(r.id));
  return { records, stats, player, archives: wanted.length };
}
