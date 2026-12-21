// Insights: Daten aus dem Browser-Speicher holen. Für jede analysierte Partie (Eintrag
// `tags|<id>`) wird einmal ein Datensatz berechnet und unter `ins|<id>` zwischengespeichert.
import { idbList, idbGet, idbSet, findAnalysis } from '../store.js';
import { gameFromPgn, review } from '../game.js';
import { recordFromReview } from './record.js';
import { profileGames, profileUser } from '../profile/index.js';
import { extraProfileRecords } from '../sources/index.js';

const V = 1; // bei Änderungen an record.js/metrics.js erhöhen
let BENCH = null;

export async function benchmarks() {
  if (BENCH) return BENCH;
  const r = await fetch('/insights/benchmarks.json');
  if (!r.ok) throw new Error('Vergleichswerte nicht gefunden');
  return (BENCH = await r.json());
}

/**
 * Alle Datensätze der eigenen analysierten Partien.
 * @returns {Promise<{ records: object[], games: Map<string, {pgn, meta}> }>}
 */
export async function collectRecords({ openings = null, onProgress } = {}) {
  const tags = (await idbList('tags|')).map(([, v]) => v).filter(t => t?.pgn && t.side);
  const records = [], games = new Map();
  let k = 0;
  for (const t of tags) {
    k++;
    games.set(t.id, { pgn: t.pgn, meta: t.meta || { id: t.id, user: t.user } });
    const cached = await idbGet(`ins|${t.id}`);
    if (cached?.v === V && cached.ts === t.ts) { if (cached.rec) records.push(cached.rec); continue; }
    let rec = null;
    try {
      const an = await findAnalysis(t.id);
      if (an?.evals?.length) {
        const game = gameFromPgn(t.pgn, t.meta || { id: t.id });
        game.id = t.id;
        rec = recordFromReview(game, review(game, an.evals, openings), t.side);
        if (rec) rec.ts = t.ts;
      }
    } catch { rec = null; }
    await idbSet(`ins|${t.id}`, { v: V, ts: t.ts, rec });
    if (rec) records.push(rec);
    if (k % 10 === 0) onProgress?.(k, tags.length);
  }
  return { records, games };
}

// Profil-Partien (auch ohne Analyse) für Uhr-Kennzahlen; ohne Profil leer
export async function clockRecords() {
  const [a, b] = await Promise.all([
    profileGames().catch(() => []),
    extraProfileRecords(profileUser()).catch(() => []),
  ]);
  return [...(a || []), ...(b || [])];
}
