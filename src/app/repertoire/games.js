// Eigene Partien für die Repertoire-Werkstatt: chess.com-Archiv aus dem Spielerprofil und weitere Konten,
// mit vollständiger Zugfolge (das Profil speichert nur die ersten 12 Halbzüge separat).
import { profileGames, cachedProfile, toTrainingProfile, profileUser } from '../profile/index.js';
import { extraProfileRecords } from '../sources/index.js';
import { parseMoves } from '../profile/parse.js';

let cache = null;
export function resetGames() { cache = null; }

export async function myGames() {
  if (cache) return cache;
  cache = (async () => {
    // chess.com-Hauptkonto und weitere Konten (z. B. Lichess)
    const recs = [...await profileGames().catch(() => []), ...await extraProfileRecords(profileUser()).catch(() => [])];
    const out = [], seen = new Set();
    for (const r of recs) {
      if (!r?.color || seen.has(r.id)) continue;
      seen.add(r.id);
      const sans = r.pgn ? parseMoves(r.pgn).sans : r.line || [];
      if (!sans.length) continue;
      out.push({ id: r.id, url: r.url, color: r.color, res: r.res, end: r.end, oppName: r.oppName, oppRating: r.oppRating, tc: r.tc, sans, pgn: r.pgn });
    }
    out.sort((a, b) => (b.end || 0) - (a.end || 0));
    return out;
  })();
  return cache;
}

export async function myRating() {
  try { return toTrainingProfile(await cachedProfile())?.rating ?? null; } catch { return null; }
}
