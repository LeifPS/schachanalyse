// Spielerprofil, Teil 2: aus den Partie-Datensätzen ein Profil rechnen.
// Reine Logik: buildProfile(records, { stats, tags, now }) → Profil-Objekt.
// trainingFocus(profile) liefert eine sortierte Liste, woran der Spieler arbeiten sollte.

const DAY = 864e5;
const TCS = ['bullet', 'blitz', 'rapid', 'daily'];
export const TC_NAMES = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Schnellschach', daily: 'Täglich' };
export const PHASE_NAMES = { open: 'Eröffnung', mid: 'Mittelspiel', end: 'Endspiel' };
export const HOW_NAMES = {
  matt: 'Matt', aufgabe: 'Aufgabe', zeit: 'Zeit', abbruch: 'Abbruch', einigung: 'Einigung', wiederholung: 'Wiederholung',
  patt: 'Patt', material: 'Zu wenig Material', '50zuege': '50 Züge', zeit_material: 'Zeit / zu wenig Material', sonst: 'Sonstiges',
};
// Fehlermotive (gleiche Schlüssel wie tags.js, hier dupliziert, damit das Modul ohne Browser läuft)
export const MOTIF_NAMES = {
  matt_verpasst: 'Matt verpasst', matt_erlaubt: 'Mattdrohung übersehen', grundreihe: 'Grundreihenmatt',
  haengend: 'Hängende Figur', figur_verpasst: 'Figurengewinn verpasst', gabel_erlaubt: 'Gabel erlaubt',
  gabel_verpasst: 'Gabel verpasst', fesselung_verpasst: 'Fesselung verpasst', gegnerfehler: 'Gegnerfehler nicht genutzt',
  sonst: 'Stellungsfehler',
};

const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pts = r => (r.res === 'win' ? 1 : r.res === 'draw' ? 0.5 : 0);
const round = (v, d = 3) => (v == null ? null : +v.toFixed(d));

export function tally(list) {
  const t = { games: list.length, w: 0, d: 0, l: 0, score: null };
  for (const r of list) r.res === 'win' ? t.w++ : r.res === 'draw' ? t.d++ : t.l++;
  if (list.length) t.score = round((t.w + t.d / 2) / list.length);
  return t;
}

// Turnierleistung: Ø Gegner + Elo-Differenz, die zum erzielten Ergebnis passt
export function performance(list) {
  const opp = avg(list.map(r => r.oppRating).filter(v => v != null));
  if (opp == null || !list.length) return null;
  const s = Math.min(0.97, Math.max(0.03, list.reduce((a, r) => a + pts(r), 0) / list.length));
  return Math.round(opp - 400 * Math.log10(1 / s - 1));
}

const groupBy = (list, key) => {
  const m = new Map();
  for (const r of list) { const k = key(r); if (k == null) continue; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
};

// Zeitreihe auf höchstens n Punkte ausdünnen (letzter Punkt bleibt immer)
function thin(points, n = 200) {
  if (points.length <= n) return points;
  const step = points.length / n, out = [];
  for (let i = 0; i < n; i++) out.push(points[Math.floor(i * step)]);
  out[out.length - 1] = points[points.length - 1];
  return out;
}

function ratingAt(series, t) {
  let v = null;
  for (const [ts, r] of series) { if (ts * 1000 > t) break; v = r; }
  return v;
}

function ratings(records, stats, now) {
  const out = {};
  for (const tc of TCS) {
    const s = stats?.['chess_' + tc];
    const list = records.filter(r => r.tc === tc && r.rated && r.rating != null);
    if (!s && !list.length) continue;
    const series = list.map(r => [r.end, r.rating]);
    const cur = s?.last?.rating ?? series.at(-1)?.[1] ?? null;
    const was = d => { const v = ratingAt(series, now - d * DAY); return v == null || cur == null ? null : cur - v; };
    const peak = series.reduce((m, p) => (m == null || p[1] > m[1] ? p : m), null);
    out[tc] = {
      current: cur, best: s?.best?.rating ?? peak?.[1] ?? null, bestDate: s?.best?.date ?? peak?.[0] ?? null,
      rd: s?.last?.rd ?? null,
      record: s?.record ? { w: s.record.win, l: s.record.loss, d: s.record.draw } : null,
      games: list.length, change30: was(30), change90: was(90),
      history: thin(series),
    };
  }
  return out;
}

// Eröffnungen je Farbe: Familie → Varianten, mit Bilanz und Leistung
function openings(records) {
  const out = {};
  for (const color of ['white', 'black']) {
    const mine = records.filter(r => r.color === color);
    const fams = [...groupBy(mine, r => r.opening.family)].map(([family, list]) => ({
      family, ...tally(list), perf: performance(list), avgOpp: round(avg(list.map(r => r.oppRating).filter(Boolean)), 0),
      acc: round(avg(list.map(r => r.acc).filter(v => v != null)), 1), last: Math.max(...list.map(r => r.end)),
      line: commonLine(list),
      variations: [...groupBy(list, r => r.opening.name)].map(([name, l]) => ({ name, ...tally(l), perf: performance(l) }))
        .sort((a, b) => b.games - a.games).slice(0, 8),
    }));
    out[color] = fams.sort((a, b) => b.games - a.games);
  }
  return out;
}

// Die häufigste gemeinsame Zugfolge einer Gruppe (so weit mindestens die Hälfte gleich spielt)
function commonLine(list) {
  const line = [];
  for (let i = 0; i < 12; i++) {
    const c = groupBy(list.filter(r => line.every((s, k) => r.line[k] === s)), r => r.line[i]);
    let best = null;
    for (const [san, l] of c) if (!best || l.length > best[1]) best = [san, l.length];
    if (!best || best[1] < list.length / 2) break;
    line.push(best[0]);
  }
  return line;
}

// Repertoire-Baum der ersten Züge: { san, games, score, children }
export function repertoireTree(records, color, depth = 8, minGames = 2) {
  const root = { san: null, games: 0, score: null, children: [] };
  const mine = records.filter(r => r.color === color);
  const build = (node, list, ply) => {
    node.games = list.length;
    node.score = tally(list).score;
    if (ply >= depth) return;
    for (const [san, l] of groupBy(list, r => r.line[ply])) {
      if (l.length < minGames) continue;
      const child = { san, games: 0, score: null, children: [] };
      build(child, l, ply + 1);
      node.children.push(child);
    }
    node.children.sort((a, b) => b.games - a.games);
  };
  build(root, mine, 0);
  return root;
}

function terminations(records) {
  const out = { win: {}, loss: {}, draw: {} };
  for (const r of records) out[r.res][r.how] = (out[r.res][r.how] || 0) + 1;
  return out;
}

function timeUse(records) {
  const withClock = records.filter(r => r.clock);
  const losses = records.filter(r => r.res === 'loss');
  const byTc = {};
  for (const [tc, l] of groupBy(withClock, r => r.tc)) {
    byTc[tc] = { avgPerMove: round(avg(l.map(r => r.clock.avg)), 1), lowRate: round(l.filter(r => r.clock.low).length / l.length) };
  }
  const low = withClock.filter(r => r.clock.low);
  return {
    games: withClock.length,
    lowRate: withClock.length ? round(low.length / withClock.length) : null,
    lowScore: tally(low).score,
    lostOnTime: losses.filter(r => r.how === 'zeit').length,
    lostOnTimeShare: losses.length ? round(losses.filter(r => r.how === 'zeit').length / losses.length) : null,
    wonOnTime: records.filter(r => r.res === 'win' && r.how === 'zeit').length,
    byTc,
  };
}

function opponents(records) {
  const band = r => (r.rating == null || r.oppRating == null ? null : r.oppRating - r.rating > 100 ? 'stronger' : r.rating - r.oppRating > 100 ? 'weaker' : 'similar');
  const g = groupBy(records, band);
  return { stronger: tally(g.get('stronger') || []), similar: tally(g.get('similar') || []), weaker: tally(g.get('weaker') || []) };
}

// Wann spielt der Spieler gut? Tageszeit (lokal), Wochentag und Verhalten nach Niederlagen
function schedule(records, tzOffsetMin) {
  const local = r => new Date(r.end * 1000 - tzOffsetMin * 60000);
  const byHour = Array.from({ length: 24 }, () => []), byDay = Array.from({ length: 7 }, () => []);
  for (const r of records) { const d = local(r); byHour[d.getUTCHours()].push(r); byDay[(d.getUTCDay() + 6) % 7].push(r); }
  const blocks = [['Nacht', 0, 6], ['Morgen', 6, 12], ['Nachmittag', 12, 18], ['Abend', 18, 24]].map(([name, a, b]) => ({ name, ...tally(byHour.slice(a, b).flat()) }));
  // Tilt: Ergebnis der nächsten Partie, wenn sie innerhalb von 20 Minuten nach einer Niederlage beginnt
  const sorted = [...records].sort((a, b) => a.end - b.end);
  const afterLoss = [], afterWin = [];
  for (let i = 1; i < sorted.length; i++) {
    const p = sorted[i - 1], r = sorted[i];
    if (r.tc === 'daily' || r.end - p.end > 20 * 60 + 1800) continue;
    if (p.res === 'loss') afterLoss.push(r); else if (p.res === 'win') afterWin.push(r);
  }
  // Sitzungen: Partien mit weniger als 30 Minuten Pause; wie läuft es ab der 6. Partie?
  const late = [], early = [];
  let k = 0;
  for (let i = 0; i < sorted.length; i++) {
    if (i && sorted[i].end - sorted[i - 1].end > 1800 + 1800) k = 0;
    (k >= 5 ? late : early).push(sorted[i]); k++;
  }
  return {
    byHour: byHour.map(l => ({ games: l.length, score: tally(l).score })),
    byWeekday: byDay.map(l => ({ games: l.length, score: tally(l).score })),
    blocks, afterLoss: tally(afterLoss), afterWin: tally(afterWin), longSession: tally(late), shortSession: tally(early),
  };
}

function lengthStats(records) {
  const moves = r => Math.ceil(r.plies / 2);
  const g = groupBy(records, r => (moves(r) <= 25 ? 'short' : moves(r) <= 50 ? 'medium' : 'long'));
  return {
    avgMoves: round(avg(records.map(moves)), 1),
    short: tally(g.get('short') || []), medium: tally(g.get('medium') || []), long: tally(g.get('long') || []),
    quickLosses: records.filter(r => r.res === 'loss' && moves(r) <= 25 && ['matt', 'aufgabe'].includes(r.how)).length,
  };
}

// Fehler aus den eigenen Stockfish-Analysen (tags|…-Einträge aus tags.js)
function mistakes(tagRecs, ids, user) {
  const u = String(user || '').toLowerCase();
  const recs = (tagRecs || []).filter(t => t?.side && Array.isArray(t.tags) && (ids.has(t.id) || (u && String(t.user || '').toLowerCase() === u)));
  if (!recs.length) return { games: 0 };
  const motifs = {}, motifLoss = {}, phases = { open: 0, mid: 0, end: 0 }, flags = {}, cls = {};
  let n = 0, timed = 0;
  for (const r of recs) for (const t of r.tags) {
    n++;
    if (t.spent != null) timed++;
    motifs[t.motif] = (motifs[t.motif] || 0) + 1;
    motifLoss[t.motif] = (motifLoss[t.motif] || 0) + (t.loss || 0);
    if (t.phase in phases) phases[t.phase]++;
    for (const f of t.flags || []) flags[f] = (flags[f] || 0) + 1;
    cls[t.cls] = (cls[t.cls] || 0) + 1;
  }
  const sorted = recs.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.ts - b.ts);
  const half = Math.floor(sorted.length / 2);
  const rate = l => (l.length ? l.reduce((s, r) => s + r.tags.length, 0) / l.length : null);
  return {
    games: recs.length, total: n, timed, perGame: round(n / recs.length, 2),
    motifs: Object.entries(motifs).map(([key, count]) => ({ key, name: MOTIF_NAMES[key] || key, count, loss: round(motifLoss[key]), perGame: round(count / recs.length, 2) }))
      .sort((a, b) => b.count - a.count),
    phases, flags, cls,
    blundersPerGame: round(((cls.F || 0) + (cls.V || 0)) / recs.length, 2),
    acc: round(avg(recs.map(r => r.sum?.acc).filter(v => v != null)), 1),
    est: round(avg(recs.map(r => r.sum?.est).filter(v => v != null)), 0),
    openLoss: openLossByFamily(recs),
    trend: sorted.length >= 6 ? { before: round(rate(sorted.slice(0, half)), 2), after: round(rate(sorted.slice(half)), 2) } : null,
  };
}

// Ø Verlust je Eröffnungszug pro Familie und Farbe (aus den eigenen Analysen)
function openLossByFamily(recs) {
  const m = {};
  for (const r of recs) {
    if (!r.opening || !r.sum?.openMoves) continue;
    const k = `${r.side}|${String(r.opening).split(':')[0].trim()}`;
    const e = m[k] || (m[k] = [0, 0]);
    e[0] += r.sum.openLoss || 0; e[1] += r.sum.openMoves;
  }
  return Object.fromEntries(Object.entries(m).map(([k, [l, n]]) => [k, round(l / n, 4)]));
}

function monthly(records) {
  return [...groupBy(records, r => new Date(r.end * 1000).toISOString().slice(0, 7))].sort((a, b) => a[0].localeCompare(b[0])).map(([month, l]) => ({
    month, ...tally(l), acc: round(avg(l.map(r => r.acc).filter(v => v != null)), 1),
    rating: Object.fromEntries(TCS.map(tc => [tc, l.filter(r => r.tc === tc && r.rated).at(-1)?.rating ?? null]).filter(([, v]) => v != null)),
  }));
}

function streaks(records) {
  const s = [...records].sort((a, b) => a.end - b.end);
  let best = 0, run = 0;
  for (const r of s) { run = r.res === 'win' ? run + 1 : 0; best = Math.max(best, run); }
  let cur = 0; const last = s.at(-1)?.res;
  for (let i = s.length - 1; i >= 0 && s[i].res === last; i--) cur++;
  return { current: last ? { type: last, len: cur } : null, longestWin: best };
}

export function buildProfile(records, { user = '', stats = null, tags = [], now = Date.now(), tzOffsetMin = new Date().getTimezoneOffset(), account = null } = {}) {
  const R = [...records].filter(Boolean).sort((a, b) => a.end - b.end);
  const recent = R.filter(r => r.end * 1000 >= now - 30 * DAY), before = R.filter(r => r.end * 1000 < now - 30 * DAY && r.end * 1000 >= now - 120 * DAY);
  const accs = R.filter(r => r.acc != null);
  const byTc = Object.fromEntries([...groupBy(R, r => r.tc)].map(([k, l]) => [k, { ...tally(l), perf: performance(l), acc: round(avg(l.filter(r => r.acc != null).map(r => r.acc)), 1) }]));
  const mainTc = Object.entries(byTc).sort((a, b) => b[1].games - a[1].games)[0]?.[0] || null;
  const p = {
    v: 1, user, account, generatedAt: now,
    range: { from: R[0]?.end ?? null, to: R.at(-1)?.end ?? null, games: R.length },
    mainTc,
    overall: { ...tally(R), perf: performance(R) },
    byTc,
    byColor: { white: tally(R.filter(r => r.color === 'white')), black: tally(R.filter(r => r.color === 'black')) },
    ratings: ratings(R, stats, now),
    puzzles: stats?.tactics ? { highest: stats.tactics.highest?.rating ?? null, lowest: stats.tactics.lowest?.rating ?? null } : null,
    puzzleRush: stats?.puzzle_rush?.best?.score ?? null,
    openings: openings(R),
    repertoire: { white: repertoireTree(R, 'white'), black: repertoireTree(R, 'black') },
    terminations: terminations(R),
    time: timeUse(R),
    opponents: opponents(R),
    schedule: schedule(R, tzOffsetMin),
    length: lengthStats(R),
    accuracy: { games: accs.length, avg: round(avg(accs.map(r => r.acc)), 1), opp: round(avg(accs.filter(r => r.oppAcc != null).map(r => r.oppAcc)), 1),
      recent: round(avg(accs.filter(r => r.end * 1000 >= now - 30 * DAY).map(r => r.acc)), 1) },
    mistakes: mistakes(tags, new Set(R.map(r => r.id)), user),
    trends: { monthly: monthly(R), last30: tally(recent), before: tally(before), streaks: streaks(R) },
  };
  const sw = strengthsAndWeaknesses(p);
  p.strengths = sw.strengths;
  p.weaknesses = sw.weaknesses;
  return p;
}

// ---------- Stärken und Schwächen ----------
const pct = v => Math.round(v * 100) + ' %';

export function strengthsAndWeaknesses(p) {
  const S = [], W = [];
  const base = p.overall.score ?? 0.5;
  const add = (list, key, title, text, weight, extra = {}) => list.push({ key, title, text, weight: round(weight, 3), ...extra });

  // Eröffnungen mit genug Partien, deutlich über/unter dem eigenen Schnitt
  for (const color of ['white', 'black']) {
    for (const o of p.openings[color] || []) {
      if (o.games < 5 || o.family === 'Unbekannt') continue;
      const d = o.score - base;
      const label = `${o.family} mit ${color === 'white' ? 'Weiß' : 'Schwarz'}`;
      const w = Math.abs(d) * Math.sqrt(o.games);
      if (d >= 0.12) add(S, `opening:${color}:${o.family}`, label, `${pct(o.score)} Punkte in ${o.games} Partien, dein Schnitt liegt bei ${pct(base)}.`, w, { kind: 'opening', color, family: o.family });
      if (d <= -0.12) add(W, `opening:${color}:${o.family}`, label, `Nur ${pct(o.score)} Punkte in ${o.games} Partien, dein Schnitt liegt bei ${pct(base)}.`, w, { kind: 'opening', color, family: o.family, line: o.line });
    }
  }
  // Farben
  const { white, black } = p.byColor;
  if (white.games >= 10 && black.games >= 10) {
    const d = white.score - black.score;
    if (Math.abs(d) >= 0.1) {
      const good = d > 0 ? 'Weiß' : 'Schwarz', bad = d > 0 ? 'Schwarz' : 'Weiß';
      add(W, `color:${d > 0 ? 'black' : 'white'}`, `Partien mit ${bad}`, `Mit ${good} holst du ${pct(Math.max(white.score, black.score))}, mit ${bad} nur ${pct(Math.min(white.score, black.score))}.`, Math.abs(d) * 2, { kind: 'color', color: d > 0 ? 'black' : 'white' });
    }
  }
  // Zeit
  const t = p.time;
  if (t.lostOnTimeShare != null && p.overall.l >= 8 && t.lostOnTimeShare >= 0.25) add(W, 'time:flag', 'Verluste auf Zeit', `${pct(t.lostOnTimeShare)} deiner Niederlagen kommen durch Zeitüberschreitung.`, t.lostOnTimeShare * 2, { kind: 'time' });
  if (t.lowRate != null && t.games >= 15 && t.lowRate >= 0.3) add(W, 'time:low', 'Oft in Zeitnot', `In ${pct(t.lowRate)} der Partien fällt deine Uhr unter 10 % der Bedenkzeit.`, t.lowRate * 1.5, { kind: 'time' });
  if (t.wonOnTime >= 5 && p.overall.w && t.wonOnTime / p.overall.w >= 0.2) add(S, 'time:flagwins', 'Stark am Ende der Uhr', `${t.wonOnTime} Siege durch Zeitüberschreitung des Gegners.`, t.wonOnTime / p.overall.w, { kind: 'time' });
  // Gegnerstärke
  const o = p.opponents;
  if (o.stronger.games >= 8 && o.stronger.score >= 0.42) add(S, 'opp:stronger', 'Gegen Stärkere', `${pct(o.stronger.score)} Punkte gegen Gegner mit über 100 Punkten mehr Wertung.`, (o.stronger.score - 0.3) * 2, { kind: 'opponents' });
  if (o.weaker.games >= 8 && o.weaker.score < 0.6) add(W, 'opp:weaker', 'Gegen Schwächere', `Nur ${pct(o.weaker.score)} Punkte gegen Gegner mit über 100 Punkten weniger Wertung.`, (0.7 - o.weaker.score) * 2, { kind: 'opponents' });
  // Wie Partien verloren gehen
  const L = p.overall.l;
  const mated = p.terminations.loss.matt || 0;
  if (L >= 10 && mated / L >= 0.3) add(W, 'end:mated', 'Königssicherheit', `${pct(mated / L)} deiner Niederlagen enden mit Matt.`, mated / L, { kind: 'motif', motif: 'matt_erlaubt' });
  if (p.length.quickLosses >= 5 && L && p.length.quickLosses / L >= 0.25) add(W, 'len:quick', 'Schnelle Niederlagen', `${p.length.quickLosses} Partien verloren in höchstens 25 Zügen.`, p.length.quickLosses / L, { kind: 'phase', phase: 'open' });
  const lg = p.length.long, sh = p.length.short;
  if (lg.games >= 8 && lg.score - base >= 0.08) add(S, 'len:long', 'Lange Partien und Endspiele', `${pct(lg.score)} Punkte in Partien über 50 Zügen.`, lg.score - base, { kind: 'phase', phase: 'end' });
  if (lg.games >= 8 && base - lg.score >= 0.08) add(W, 'len:long', 'Lange Partien und Endspiele', `Nur ${pct(lg.score)} Punkte in Partien über 50 Zügen.`, base - lg.score, { kind: 'phase', phase: 'end' });
  if (sh.games >= 8 && sh.score - base >= 0.1) add(S, 'len:short', 'Schnelle Entscheidungen', `${pct(sh.score)} Punkte in Partien bis 25 Zügen.`, sh.score - base, { kind: 'phase', phase: 'open' });
  // Tilt und lange Sitzungen
  const s = p.schedule;
  if (s.afterLoss.games >= 10 && base - s.afterLoss.score >= 0.08) add(W, 'tilt', 'Nach Niederlagen', `Direkt nach einer Niederlage holst du nur ${pct(s.afterLoss.score)} Punkte. Eine kurze Pause hilft.`, (base - s.afterLoss.score) * 2, { kind: 'habit' });
  if (s.longSession.games >= 10 && base - s.longSession.score >= 0.08) add(W, 'session', 'Lange Sitzungen', `Ab der 6. Partie am Stück sinkt dein Ergebnis auf ${pct(s.longSession.score)}.`, base - s.longSession.score, { kind: 'habit' });
  const blocks = s.blocks.filter(b => b.games >= 10);
  if (blocks.length >= 2) {
    const best = blocks.reduce((a, b) => (b.score > a.score ? b : a)), worst = blocks.reduce((a, b) => (b.score < a.score ? b : a));
    if (best.score - worst.score >= 0.12) {
      add(S, 'time-of-day', `Am ${best.name}`, `${pct(best.score)} Punkte, am ${worst.name} nur ${pct(worst.score)}.`, best.score - worst.score, { kind: 'habit' });
    }
  }
  // Fehler aus den Analysen
  const m = p.mistakes;
  if (m.games >= 3 && m.motifs?.length) {
    for (const x of m.motifs.slice(0, 3)) {
      if (x.key === 'sonst' || x.perGame < 0.3) continue;
      add(W, `motif:${x.key}`, x.name, `${x.count}× in ${m.games} analysierten Partien (${x.perGame.toLocaleString('de-DE')} je Partie).`, x.perGame, { kind: 'motif', motif: x.key });
    }
    const ph = Object.entries(m.phases).sort((a, b) => b[1] - a[1]);
    if (m.total >= 10 && ph[0][1] / m.total >= 0.5) add(W, `phase:${ph[0][0]}`, `Fehler im ${PHASE_NAMES[ph[0][0]]}`, `${pct(ph[0][1] / m.total)} deiner Fehler passieren im ${PHASE_NAMES[ph[0][0]]}.`, ph[0][1] / m.total, { kind: 'phase', phase: ph[0][0] });
    if (m.trend && m.trend.before - m.trend.after >= 0.3) add(S, 'mistakes:trend', 'Weniger Fehler', `Von ${m.trend.before.toLocaleString('de-DE')} auf ${m.trend.after.toLocaleString('de-DE')} Fehler je Partie.`, (m.trend.before - m.trend.after) / Math.max(1, m.trend.before), { kind: 'trend' });
    if ((m.flags.hastig || 0) >= 5 && m.flags.hastig / m.total >= 0.3) add(W, 'hasty', 'Zu schnell gezogen', `${pct(m.flags.hastig / m.total)} deiner Fehler kamen mit höchstens 2 Sekunden Bedenkzeit.`, m.flags.hastig / m.total, { kind: 'habit' });
  }
  // Wertungstrend
  const main = p.ratings[p.mainTc];
  if (main?.change90 != null && main.change90 >= 50) add(S, 'trend:up', `${TC_NAMES[p.mainTc]}-Wertung steigt`, `+${main.change90} in den letzten 90 Tagen.`, main.change90 / 200, { kind: 'trend' });
  if (main?.change90 != null && main.change90 <= -50) add(W, 'trend:down', `${TC_NAMES[p.mainTc]}-Wertung fällt`, `${main.change90} in den letzten 90 Tagen.`, -main.change90 / 200, { kind: 'trend' });

  S.sort((a, b) => b.weight - a.weight); W.sort((a, b) => b.weight - a.weight);
  return { strengths: S.slice(0, 6), weaknesses: W.slice(0, 8) };
}

// ---------- Schnittstelle fürs Training ----------
// Liefert sortierte Schwerpunkte. Jeder Eintrag sagt, was zu üben ist:
//   { kind: 'motif', motif }              → Taktik-/Fehleraufgaben mit diesem Motiv
//   { kind: 'opening', color, family, line } → diese Eröffnung wiederholen
//   { kind: 'phase', phase }              → Aufgaben aus dieser Partiephase
//   { kind: 'time' | 'habit' | 'color' | 'opponents' } → Hinweis, keine Aufgaben
export function trainingFocus(p, n = 5) {
  const items = p.weaknesses.map(w => ({ ...w }));
  // Häufigste Motive auch dann aufnehmen, wenn sie knapp unter der Schwelle lagen
  for (const x of p.mistakes?.motifs || []) {
    if (x.key === 'sonst' || items.some(i => i.motif === x.key)) continue;
    items.push({ key: `motif:${x.key}`, kind: 'motif', motif: x.key, title: x.name, text: `${x.count}× in deinen analysierten Partien.`, weight: x.perGame * 0.5 });
  }
  const trainable = { motif: 1.2, opening: 1.1, phase: 1, time: 0.8, habit: 0.6, color: 0.7, opponents: 0.5, trend: 0.3 };
  return items.map(i => ({ ...i, weight: round(i.weight * (trainable[i.kind] ?? 0.5), 3) }))
    .sort((a, b) => b.weight - a.weight).slice(0, n);
}

// ---------- Adapter für das Training (TrainingProfile aus src/app/training/profile.js) ----------
// Einhängen: setProfileSource(async () => toTrainingProfile(await cachedProfile()))
export function toTrainingProfile(p) {
  if (!p) return null;
  const ratings = {};
  for (const tc of TCS) if (p.ratings?.[tc]?.current != null) ratings[tc] = p.ratings[tc].current;
  if (p.puzzles?.highest) ratings.puzzle = p.puzzles.highest;
  const m = p.mistakes || {};
  const total = m.total || 0;
  const motifs = Object.fromEntries((m.motifs || []).map(x => [x.key, { n: x.count, loss: x.loss ?? 0 }]));
  const phases = { open: 0, mid: 0, end: 0 };
  if (total) for (const k of Object.keys(phases)) phases[k] = round((m.phases?.[k] || 0) / total);
  const repertoire = [];
  for (const color of ['white', 'black']) for (const o of p.openings?.[color] || []) {
    if (o.family === 'Unbekannt') continue;
    repertoire.push({ fam: o.family, side: color[0], n: o.games, score: o.score, openLoss: m.openLoss?.[`${color}|${o.family}`] ?? 0 });
  }
  repertoire.sort((a, b) => b.n - a.n);
  return {
    username: p.account?.username || p.user || null,
    rating: ratings.rapid ?? ratings.blitz ?? ratings.bullet ?? ratings.daily ?? null,
    ratings, games: m.games || 0, motifs, phases,
    hasty: (m.timed || 0) >= 8 ? round((m.flags?.hastig || 0) / m.timed) : null,
    timeTrouble: total >= 8 ? round((m.flags?.zeitnot || 0) / total) : null,
    repertoire,
    // Zusätzlich (nicht Teil der Mindest-Schnittstelle): sortierte Schwerpunkte aus dem ganzen Profil
    focus: trainingFocus(p, 8),
  };
}
