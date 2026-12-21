// Spielerprofil für das personalisierte Training.
//
// Das Training braucht nur diese kleine Schnittstelle. Das eigentliche Profil-Modul
// (chess.com-Spielerprofil) kann sie liefern, indem es `setProfileSource(fn)` aufruft.
// Bis dahin baut `buildLocalProfile` das Profil aus den lokal analysierten Partien
// (IndexedDB `tags|…`) und den chess.com-Wertungen.
//
// @typedef {Object} TrainingProfile
// @property {string|null} username        chess.com-Name
// @property {number|null} rating          Hauptwertung (Schnellschach, sonst Blitz, sonst Bullet, sonst Täglich)
// @property {Object<string, number>} ratings  { rapid, blitz, bullet, daily, puzzle } soweit bekannt
// @property {number} games                Anzahl analysierter eigener Partien
// @property {Object<string, {n:number, loss:number}>} motifs  eigene Fehler je Motiv (siehe tags.js MOTIVES)
// @property {{open:number, mid:number, end:number}} phases     Anteil der Fehler je Phase (0..1)
// @property {number|null} hasty            Anteil Fehler mit ≤ 2 s Bedenkzeit (null = zu wenig Daten)
// @property {number|null} timeTrouble      Anteil Fehler in Zeitnot
// @property {Array<{fam:string, side:'w'|'b', n:number, score:number, openLoss:number}>} repertoire
//           eigene Eröffnungsfamilien, `score` = Punkte pro Partie (0..1), `openLoss` = Ø Verlust pro Eröffnungszug

const MIN_LOSS = 0.1;
const famOf = n => String(n || '').split(':')[0].trim();

/** Leeres Profil (z. B. vor dem ersten Analyse-Lauf). */
export const emptyProfile = () => ({
  username: null, rating: null, ratings: {}, games: 0, motifs: {},
  phases: { open: 0, mid: 0, end: 0 }, hasty: null, timeTrouble: null, repertoire: [],
});

/** chess.com /stats-Antwort → { rapid, blitz, bullet, daily, puzzle } */
export function ratingsFromStats(stats) {
  const out = {};
  if (!stats) return out;
  const map = { rapid: 'chess_rapid', blitz: 'chess_blitz', bullet: 'chess_bullet', daily: 'chess_daily' };
  for (const [k, src] of Object.entries(map)) { const r = stats[src]?.last?.rating; if (r) out[k] = r; }
  const pz = stats.tactics?.highest?.rating;
  if (pz) out.puzzle = pz;
  return out;
}

export const mainRating = r => r.rapid ?? r.blitz ?? r.bullet ?? r.daily ?? null;

/**
 * Profil aus gespeicherten Partie-Datensätzen bauen.
 * @param {Array<Object>} records  Werte der IndexedDB-Einträge `tags|…` (siehe tags.js saveGameTags)
 * @param {{username?:string, ratings?:Object}} [extra]
 * @returns {TrainingProfile}
 */
export function buildLocalProfile(records, extra = {}) {
  const p = emptyProfile();
  p.username = extra.username || records.find(r => r?.user)?.user || null;
  p.ratings = { ...(extra.ratings || {}) };
  const mine = records.filter(r => r?.side && r.tags);
  p.games = mine.length;
  let errs = 0, timed = 0, hasty = 0, trouble = 0;
  const ph = { open: 0, mid: 0, end: 0 };
  const rep = new Map();
  const elos = [];
  for (const r of mine) {
    const col = r.side === 'white' ? 'w' : 'b';
    for (const t of r.tags) {
      if (t.color && t.color !== r.side && t.color !== col) continue;
      if (!(t.loss >= MIN_LOSS)) continue;
      errs++;
      const m = p.motifs[t.motif] ||= { n: 0, loss: 0 };
      m.n++; m.loss += t.loss;
      if (ph[t.phase] != null) ph[t.phase]++;
      if (t.spent != null) { timed++; if (t.flags?.includes('hastig')) hasty++; }
      if (t.flags?.includes('zeitnot')) trouble++;
    }
    if (r.opening) {
      const k = famOf(r.opening) + '|' + col;
      const e = rep.get(k) || { fam: famOf(r.opening), side: col, n: 0, score: 0, openLoss: 0, _loss: 0, _moves: 0 };
      e.n++; e.score += r.sum?.score ?? 0.5; e._loss += r.sum?.openLoss || 0; e._moves += r.sum?.openMoves || 0;
      rep.set(k, e);
    }
    if (r.sum?.elo) elos.push(r.sum.elo);
  }
  for (const k of Object.keys(p.motifs)) p.motifs[k].loss = +p.motifs[k].loss.toFixed(3);
  if (errs) for (const k of Object.keys(ph)) p.phases[k] = +(ph[k] / errs).toFixed(3);
  p.hasty = timed >= 8 ? +(hasty / timed).toFixed(3) : null;
  p.timeTrouble = errs >= 8 ? +(trouble / errs).toFixed(3) : null;
  p.repertoire = [...rep.values()].map(e => ({
    fam: e.fam, side: e.side, n: e.n, score: +(e.score / e.n).toFixed(3),
    openLoss: e._moves ? +(e._loss / e._moves).toFixed(4) : 0,
  })).sort((a, b) => b.n - a.n);
  p.rating = mainRating(p.ratings);
  if (p.rating == null && elos.length) p.rating = Math.round(elos.slice(-10).reduce((a, b) => a + b, 0) / Math.min(10, elos.length));
  return p;
}

// ---------- Quelle (austauschbar) ----------
let source = null;
/** Das Profil-Modul kann hier seine eigene Ladefunktion eintragen: () => Promise<TrainingProfile>. */
export function setProfileSource(fn) { source = fn; }

/** Profil laden: erst die eingetragene Quelle, sonst lokal. */
export async function loadProfile() {
  if (source) { try { const p = await source(); if (p) return { ...emptyProfile(), ...p }; } catch {} }
  const { idbList, lsGet, lsSet } = await import('../store.js');
  const recs = (await idbList('tags|')).map(([, r]) => r);
  const username = lsGet('statsUser', lsGet('ccUser', '')) || recs.find(r => r?.user)?.user || null;
  let ratings = {};
  if (username) {
    const cached = lsGet('ccRatings', null);
    if (cached && cached.user === username && Date.now() - cached.ts < 6 * 3600e3) ratings = cached.ratings;
    else {
      try {
        const { playerStats } = await import('../chesscom.js');
        ratings = ratingsFromStats(await playerStats(username));
        lsSet('ccRatings', { user: username, ts: Date.now(), ratings });
      } catch { ratings = cached?.ratings || {}; }
    }
  }
  return buildLocalProfile(recs, { username, ratings });
}
