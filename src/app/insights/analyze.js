// Insights-Bericht aus den Datensätzen der eigenen Partien (ohne DOM).
import { emptyCounts, addCounts, compare, peerGroup, toLichess, CATS, CAT_ORDER, METRICS, metricsOf } from './metrics.js';

export const LIMIT = 100;       // die letzten so vielen Partien je Zeitklasse
export const MIN_GAMES = 5;     // darunter kein Bericht
export const TC_LABEL = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Schnellschach', daily: 'Täglich' };

const byDate = (a, b) => String(a.date || '').localeCompare(String(b.date || '')) || (a.ts || 0) - (b.ts || 0);

// Zeitklassen mit Partien, häufigste zuerst (Tagespartien haben keine Vergleichswerte)
export function timeClasses(records) {
  const n = {};
  for (const r of records) if (r.tc !== 'daily') n[r.tc] = (n[r.tc] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([tc, games]) => ({ tc, games }));
}

// Uhr-Kennzahlen aus allen (auch nicht analysierten) Profil-Partien – größere Stichprobe
export function clockCounts(profileRecords, tc) {
  const c = { clockGames: 0, troubleGames: 0, timeouts: 0 };
  for (const r of profileRecords || []) {
    if (r.tc !== tc || !r.clock) continue;
    c.clockGames++;
    if (r.clock.low) c.troubleGames++;
    if (r.res === 'loss' && r.how === 'zeit') c.timeouts++;
  }
  return c;
}

/**
 * @param records  Datensätze aus record.js (alle Zeitklassen)
 * @param bench    benchmarks.json
 * @param opts     { tc, offset: Wertungsaufschlag für die Vergleichsgruppe, profileRecords, rating }
 */
export function insightReport(records, bench, { tc, offset = 0, profileRecords = null, rating = null } = {}) {
  const all = records.filter(r => r.tc === tc).sort(byDate);
  const R = all.slice(-LIMIT);
  if (R.length < MIN_GAMES) return { tc, games: R.length, enough: false };
  const counts = R.reduce((a, r) => addCounts(a, r.counts), emptyCounts());
  // Zeitnot und Zeitverluste: wenn das Profil mehr Partien mit Uhr kennt, diese nehmen
  const cc = clockCounts(profileRecords, tc);
  if (cc.clockGames > counts.clockGames) Object.assign(counts, cc);

  const last = [...R].reverse().find(r => r.rating);
  const myRating = rating ?? last?.rating ?? null;
  const site = last?.site || 'chess.com';
  const li = toLichess(myRating, tc, site);
  const group = peerGroup(bench, tc, li == null ? null : li + offset);
  const cmp = compare(counts, group);

  // Ziel: die nächste Stufe (+200)
  const next = peerGroup(bench, tc, li == null ? null : li + offset + 200);
  for (const [k, m] of Object.entries(cmp.metrics)) m.target = next?.[k] ? next[k][Math.floor(next[k].length / 2)] : null;

  // Trend: ältere gegen neuere Hälfte
  let trend = null;
  if (R.length >= 20) {
    const half = Math.floor(R.length / 2);
    const part = list => compare(list.reduce((a, r) => addCounts(a, r.counts), emptyCounts()), group);
    const old = part(R.slice(0, half)), neu = part(R.slice(half));
    trend = {};
    for (const id of CAT_ORDER) {
      const a = old.cats[id].score, b = neu.cats[id].score;
      trend[id] = a != null && b != null ? b - a : null;
    }
  }

  const scored = CAT_ORDER.filter(id => cmp.cats[id].score != null);
  const ranked = [...scored].sort((a, b) => cmp.cats[a].score - cmp.cats[b].score);
  const overall = scored.length ? scored.reduce((s, id) => s + cmp.cats[id].score, 0) / scored.length : null;

  return {
    tc, enough: true, games: R.length, totalGames: all.length, counts,
    rating: myRating, site, liRating: li, offset,
    group: group ? { band: group.band, games: group.games, pooled: group.pooled || 0 } : null,
    metrics: cmp.metrics, cats: cmp.cats, trend, ranked, overall,
    weakest: ranked[0] || null, strongest: ranked[ranked.length - 1] || null,
    examples: examplesOf(R),
    from: R[0]?.date || null, to: R[R.length - 1]?.date || null,
  };
}

// Beispiele je Kategorie aus den markanten Momenten (schlimmste zuerst)
export function examplesOf(R) {
  const ex = { open: [], tac: [], end: [], conv: [], def: [], time: [] };
  for (const r of R) {
    const ref = { id: r.id, opp: r.opp, date: r.date, score: r.score, opening: r.opening, side: r.side };
    const mom = r.moments || [];
    for (const m of mom) {
      if (m.k === 'blunder') ex.tac.push({ ...ref, i: m.i, san: m.san, w: m.loss, what: 'Patzer' });
      if (m.k === 'unpunished') ex.tac.push({ ...ref, i: m.i, san: m.san, w: m.loss * 0.9, what: 'Gegnerpatzer nicht bestraft' });
      if (m.k === 'endErr') ex.end.push({ ...ref, i: m.i, san: m.san, w: m.loss, what: 'Fehler im Endspiel' });
      if (m.k === 'rushErr') ex.time.push({ ...ref, i: m.i, san: m.san, w: m.loss, what: 'Fehler in Zeitnot' });
      if (m.k === 'edge' && m.w < 0.4) ex.open.push({ ...ref, i: m.i, w: 0.5 - m.w, what: `Nach Zug 12 nur ${Math.round(m.w * 100)} % Gewinnchance` });
    }
    const peak = mom.find(m => m.k === 'peak'), low = mom.find(m => m.k === 'low');
    if (peak && peak.w >= 0.8 && r.score < 1) {
      const err = mom.filter(m => m.k === 'convErr').sort((a, b) => b.loss - a.loss)[0];
      ex.conv.push({ ...ref, i: err ? err.i : peak.i, san: err?.san, w: peak.w - r.score / 2, what: `Gewinnstellung (${Math.round(peak.w * 100)} %) nicht gewonnen` });
    }
    if (low && low.w <= 0.2) {
      ex.def.push({ ...ref, i: low.i, w: r.score > 0 ? 1 + r.score : 1 - low.w, good: r.score > 0, what: r.score > 0 ? `Gerettet aus ${Math.round(low.w * 100)} %` : `Verlorene Stellung (${Math.round(low.w * 100)} %)` });
    }
  }
  // Schlimmste zuerst, je Partie nur ein Beispiel, damit verschiedene Partien zu sehen sind
  for (const k in ex) {
    const seen = new Set();
    ex[k] = ex[k].sort((a, b) => b.w - a.w).filter(e => !seen.has(e.id) && seen.add(e.id)).slice(0, 8);
  }
  return ex;
}

// Kurzfassung für andere Bereiche (Tagesplan, Trainer): schwächste Kategorien zuerst
export function focusOf(report) {
  if (!report?.enough) return null;
  return {
    tc: report.tc, games: report.games, overall: report.overall,
    cats: Object.fromEntries(CAT_ORDER.map(id => [id, report.cats[id].score == null ? null : Math.round(report.cats[id].score)])),
    ranked: report.ranked,
  };
}

// Für Texte: „1,8 Patzer je 40 Züge (Gruppe: 2,3)“
export function metricLine(k, m) {
  const def = METRICS[k];
  return { name: def.name, you: m.v == null ? '–' : def.fmt(m.v), peer: m.peer == null ? '–' : def.fmt(m.peer), target: m.target == null ? null : def.fmt(m.target) };
}

export { CATS, CAT_ORDER, METRICS, metricsOf };
