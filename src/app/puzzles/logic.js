// Reine Logik der Puzzle-Modi, ohne DOM: Wertung, Perzentil, Auswahl, Rush,
// Tagesrätsel, Mattbilder-Stufen, Koordinaten. Wird in test/puzzles.test.js geprüft.

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- Aufgaben-Wertung (Glicko-artig) ----------
// Wie bei Lichess/chess.com startet die Wertung unsicher (rd hoch) und bewegt sich
// am Anfang schnell, später ruhiger. Falsch gelöst = 0, mit Hilfe/2. Versuch = 0,5.
export const START = { r: 1200, rd: 350, n: 0 };
const Q = Math.log(10) / 400;
const g = rd => 1 / Math.sqrt(1 + 3 * Q * Q * rd * rd / (Math.PI * Math.PI));

export function rate(player, puzzleRating, score, puzzleRd = 80) {
  const p = { ...START, ...player };
  const gr = g(puzzleRd);
  const e = 1 / (1 + 10 ** (-gr * (p.r - puzzleRating) / 400));
  const d2 = 1 / (Q * Q * gr * gr * e * (1 - e));
  const rd2 = 1 / (1 / (p.rd * p.rd) + 1 / d2);
  const delta = Q * rd2 * gr * (score - e);
  // Begrenzen, damit ein einzelner Ausreißer nicht zu viel ändert
  const change = clamp(delta, -Math.max(12, p.rd / 3), Math.max(12, p.rd / 3));
  return {
    r: Math.round(clamp(p.r + change, 400, 3200)),
    rd: Math.round(clamp(Math.sqrt(rd2), 45, 350)),
    n: (p.n || 0) + 1,
    change: Math.round(change),
  };
}

/** Startwert aus der chess.com-Wertung (Aufgaben-Wertung bevorzugt) */
export function startRating(ratings = {}) {
  if (ratings.puzzle) return { ...START, r: clamp(Math.round(ratings.puzzle * 0.85 + 150), 600, 2600), rd: 200 };
  const m = ratings.rapid ?? ratings.blitz ?? ratings.bullet ?? ratings.daily;
  if (m) return { ...START, r: clamp(Math.round(m * 0.9 + 200), 600, 2400), rd: 250 };
  return { ...START };
}

/** Perzentil (0..100) aus der Verteilung im Pool-Index: Anteil der Löser mit niedrigerer Wertung */
export function percentile(rating, cdf) {
  if (!cdf?.p?.length) return null;
  const x = (rating - cdf.from) / cdf.step;
  if (x <= 0) return 0;
  if (x >= cdf.p.length - 1) return 99.9;
  const i = Math.floor(x), f = x - i;
  const v = cdf.p[i] + (cdf.p[i + 1] - cdf.p[i]) * f;
  return Math.round(v * 1000) / 10;
}

// ---------- Auswahl ----------
/** Zufallszahlen mit Startwert (für reproduzierbare Tests und Tagesrätsel) */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/** Wertungsband-Datei für eine Zielwertung */
export function bandFor(target, bands) {
  if (!bands?.length) return null;
  let best = bands[0];
  for (const b of bands) if (Math.abs(b[0] + 50 - target) < Math.abs(best[0] + 50 - target)) best = b;
  return best[0];
}

/**
 * Eine Aufgabe aus `list` wählen: nah an `target`, nicht in `seen`, optional mit Thema.
 * list: [[id, fen, moves, rating, themeIdx[]], …]
 */
export function pick(list, { target, spread = 120, seen = new Set(), theme = null, minPlies = 0, maxPlies = 99, rand = Math.random } = {}) {
  const ok = p => !seen.has(p[0]) && (theme == null || p[4].includes(theme)) && plies(p) >= minPlies && plies(p) <= maxPlies;
  for (const s of [spread, spread * 2, spread * 4, 5000]) {
    const c = list.filter(p => ok(p) && (target == null || Math.abs(p[3] - target) <= s));
    if (c.length) return c[Math.floor(rand() * c.length)];
  }
  // Alles schon gesehen: dann eben doppelt, aber nicht dieselbe wie zuletzt
  const c = list.filter(p => (theme == null || p[4].includes(theme)) && plies(p) >= minPlies && plies(p) <= maxPlies);
  return c.length ? c[Math.floor(rand() * c.length)] : null;
}
export const plies = p => p[2].split(' ').length;

// Themen-Gewichtung für „Für dich“: eigene Schwächen (training/plan.js rankThemes) zuerst
export function weightedTheme(ranking, rand = Math.random) {
  const r = (ranking || []).filter(x => x.score > 0);
  if (!r.length) return null;
  const tot = r.reduce((a, x) => a + x.score, 0);
  let u = rand() * tot;
  for (const x of r) { u -= x.score; if (u <= 0) return x.id; }
  return r.at(-1).id;
}

// ---------- Puzzle Rush ----------
export const RUSH_MODES = {
  rush3: { name: '3 Minuten', time: 180, lives: 3, desc: 'So viele Aufgaben wie möglich in 3 Minuten. Drei Fehler und es ist vorbei.' },
  rush5: { name: '5 Minuten', time: 300, lives: 3, desc: 'Fünf Minuten, die Aufgaben werden immer schwerer. Drei Fehler und es ist vorbei.' },
  survival: { name: 'Überleben', time: 0, lives: 3, desc: 'Ohne Uhr. Drei Fehler und es ist vorbei.' },
  streak: { name: 'Serie', time: 0, lives: 1, desc: 'Ohne Uhr, ein einziger Fehler beendet die Serie.' },
};
/** Schwierigkeit der i-ten Aufgabe (0-basiert) im Rush: schnell steigend, dann langsamer */
export function rushTarget(i, start = 600) {
  return Math.round(start + 55 * i + 6 * Math.max(0, i - 10) ** 1.35);
}

// ---------- Tagesrätsel ----------
const EPOCH = Date.UTC(2026, 0, 1);
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Laufende Nummer des Tages (lokales Datum), gleich für alle Spieler */
export function dayNumber(key) {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 864e5);
}
export const dailyIndex = (key, n) => ((dayNumber(key) % n) + n) % n;
export function addDays(key, k) {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + k));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}

/** Serie: wie viele Tage bis heute (oder gestern) am Stück gelöst */
export function dailyStreak(results, today) {
  let k = results[today]?.solved ? today : addDays(today, -1);
  let n = 0;
  while (results[k]?.solved) { n++; k = addDays(k, -1); }
  return n;
}

/** Teilen-Text: reiner Text ohne Emojis, ein Zeichen je eigenem Zug (+ richtig, ? mit Tipp, x falsch) */
export function shareText({ day, marks, solved, streak, url }) {
  const sq = marks.map(m => m === 'ok' ? '+' : m === 'hint' ? '?' : 'x').join(' ');
  const [y, mo, d] = day.split('-');
  return `Afterchess Tagesrätsel ${d}.${mo}.${y}\nZüge: [ ${sq} ] ${solved ? (marks.every(m => m === 'ok') ? 'auf Anhieb gelöst' : 'gelöst') : 'nicht gelöst'}${streak > 1 ? `\nSerie: ${streak} Tage in Folge` : ''}${url ? `\n${url}` : ''}`;
}

// ---------- Mattbilder-Karten ----------
export const CARD_LEVELS = [
  { n: 0, name: 'Neu' }, { n: 3, name: 'Bronze' }, { n: 10, name: 'Silber' }, { n: 25, name: 'Gold' },
];
export function cardLevel(solved) {
  let k = 0;
  for (let i = 0; i < CARD_LEVELS.length; i++) if (solved >= CARD_LEVELS[i].n) k = i;
  const next = CARD_LEVELS[k + 1];
  return { level: k, name: CARD_LEVELS[k].name, next: next ? next.n : null, progress: next ? (solved - CARD_LEVELS[k].n) / (next.n - CARD_LEVELS[k].n) : 1 };
}

// ---------- Themen-Statistik ----------
/** stats: { thema: { n, ok } } → Stärken/Schwächen ab `min` Versuchen */
export function themeStrengths(stats, min = 5) {
  const rows = Object.entries(stats || {}).filter(([, s]) => s.n >= min).map(([id, s]) => ({ id, n: s.n, rate: s.ok / s.n }));
  rows.sort((a, b) => b.rate - a.rate || b.n - a.n);
  return { strong: rows.slice(0, 5), weak: rows.slice().reverse().slice(0, 5) };
}

// ---------- Koordinaten ----------
export const FILES = 'abcdefgh';
export const allSquares = () => [...FILES].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r));
export function randomSquare(rand = Math.random, not) {
  let s; do { s = FILES[Math.floor(rand() * 8)] + (1 + Math.floor(rand() * 8)); } while (s === not);
  return s;
}
/** Vier Antworten für „Wie heißt das Feld?“: das richtige plus drei ähnliche */
export function squareChoices(sq, rand = Math.random) {
  const f = FILES.indexOf(sq[0]), r = +sq[1];
  const near = [];
  for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]) {
    const nf = f + df, nr = r + dr;
    if (nf >= 0 && nf < 8 && nr >= 1 && nr <= 8) near.push(FILES[nf] + nr);
  }
  // Spiegelfeld (häufige Verwechslung bei gedrehtem Brett)
  near.push(FILES[7 - f] + (9 - r));
  const opts = new Set([sq]);
  while (opts.size < 4 && near.length) opts.add(near.splice(Math.floor(rand() * near.length), 1)[0]);
  while (opts.size < 4) opts.add(randomSquare(rand));
  return [...opts].sort(() => rand() - 0.5);
}

// ---------- Zug-Prüfung ----------
/** Ist `uci` als Lösung von `want` richtig? Gleicher Zug, oder jedes Matt (wie bei Lichess) */
export function moveMatches(uci, want, isMate) {
  if (isMate) return true;
  if (uci === want) return true;
  // Umwandlung: ohne Angabe gilt die Dame
  return uci.length === 4 && want.length === 5 && want.startsWith(uci) && want[4] === 'q';
}
