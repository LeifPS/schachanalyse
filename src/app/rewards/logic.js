// Motivation: reine Logik ohne Browser (testbar mit node --test).
// XP entstehen aus Änderungen an den gespeicherten Ständen der anderen Bereiche
// (Aufgaben, Training, Eröffnungen, Trainer, Lernpfad, Tagesplan, Spielen, Analysen).
// Jeder Bereich zählt nur nach oben; die Differenz zum letzten Schnappschuss gibt XP.

export const DAY = 864e5;

/** Datum als 'YYYY-MM-DD' in lokaler Zeit */
export function dayKey(d = new Date()) {
  const x = d instanceof Date ? d : new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}
export function addDays(key, n) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n));
}
export function daysBetween(a, b) {
  const [y1, m1, d1] = a.split('-').map(Number), [y2, m2, d2] = b.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY);
}

// ---------- Fähigkeiten (Skills) ----------
export const SKILLS = [
  { id: 'tactics', name: 'Taktik', color: '#f2b53a', desc: 'Aufgaben, Puzzle Rush, Tagesrätsel, Lernpfad' },
  { id: 'openings', name: 'Eröffnung', color: '#8b7cff', desc: 'Eröffnungslinien und Repertoire' },
  { id: 'analysis', name: 'Selbstanalyse', color: '#3fb6ff', desc: 'Partien analysieren, eigene Fehler wiederholen' },
  { id: 'strategy', name: 'Strategie', color: '#00cd9c', desc: 'Trainer: Vorteil verwerten, verteidigen, Intuition' },
  { id: 'practice', name: 'Partiepraxis', color: '#ff7a59', desc: 'Partien gegen Bots' },
  { id: 'vision', name: 'Brettsicht', color: '#e05cc4', desc: 'Blind-Taktik, Visualisierung, Koordinaten' },
];
export const SKILL_IDS = SKILLS.map(s => s.id);

// ---------- Zähler aus den gespeicherten Daten ----------
const num = v => (Number.isFinite(v) ? v : 0);
const sum = (arr, f) => arr.reduce((a, x) => a + num(f(x)), 0);
const vals = o => (o && typeof o === 'object' ? Object.values(o) : []);

/**
 * Zähler aus den Rohdaten der anderen Bereiche.
 * data: { puz, train, oplearn, repcards, trainerHist, path, daily, playRecord, playGames, analysed, recent, today }
 */
export function counters(data = {}) {
  const puz = data.puz || {};
  const today = data.today || dayKey();
  const rush = vals(puz.rush);
  const daily = puz.daily || {};
  const dd = data.daily || {};
  const play = vals(data.playRecord);
  const games = Array.isArray(data.playGames) ? data.playGames : [];
  const recent = Array.isArray(data.recent) ? data.recent : [];
  const accs = [];
  for (const r of recent) {
    if (!Array.isArray(r?.acc)) continue;
    const side = r.side || (r.user && r.black && String(r.black).toLowerCase() === String(r.user).toLowerCase() ? 1 : 0);
    const a = r.acc[side];
    if (Number.isFinite(a)) accs.push(a);
  }
  for (const g of games) if (Number.isFinite(g?.acc)) accs.push(g.acc);
  return {
    puzSolved: num(puz.solved),
    puzFailed: Math.max(0, num(puz.tries) - num(puz.solved)),
    puzRating: Math.round(num(puz.rating?.r)),
    rushRuns: sum(rush, r => r?.runs),
    rushBest: Math.max(0, ...rush.map(r => num(r?.best))),
    dailySolved: vals(daily).filter(d => d?.solved).length,
    blindBest: num(puz.blind?.best),
    visBest: num(puz.vis?.best),
    coordsBest: Math.max(0, ...vals(puz.coords).map(num)),
    cardsSolved: vals(puz.cards).filter(Boolean).length,
    trainReviews: sum(vals(data.train), p => p?.seen),
    trainOk: sum(vals(data.train), p => p?.ok),
    openLearned: vals(data.oplearn).length,
    openHits: sum(vals(data.oplearn), p => p?.hits),
    repLearned: vals(data.repcards).length,
    repHits: sum(vals(data.repcards), p => p?.hits),
    trainerSolved: sum(vals(data.trainerHist), h => (Array.isArray(h) ? h.length : 0)),
    pathLessons: sum(vals(data.path?.done), v => v),
    planToday: Object.values(dd.days?.[today]?.done || {}).filter(Boolean).length,
    planStreak: num(dd.streak),
    botGames: sum(play, r => num(r?.w) + num(r?.d) + num(r?.l)),
    botWins: sum(play, r => r?.w),
    botBestElo: Math.max(0, ...games.filter(g => g?.score === 1).map(g => num(g.elo ?? g.bot?.elo))),
    analysed: num(data.analysed),
    bestAcc: accs.length ? Math.max(...accs) : 0,
  };
}

// XP je Einheit und in welche Fähigkeit sie zählt
export const XP_RULES = {
  puzSolved: { xp: 8, skill: 'tactics', label: 'Aufgabe gelöst' },
  puzFailed: { xp: 2, skill: 'tactics', label: 'Aufgabe versucht' },
  rushRuns: { xp: 15, skill: 'tactics', label: 'Puzzle-Rush-Lauf' },
  dailySolved: { xp: 20, skill: 'tactics', label: 'Tagesrätsel gelöst' },
  cardsSolved: { xp: 10, skill: 'tactics', label: 'Mattbild gemeistert' },
  pathLessons: { xp: 20, skill: 'tactics', label: 'Lektion im Lernpfad' },
  trainReviews: { xp: 5, skill: 'analysis', label: 'Eigenen Fehler wiederholt' },
  trainOk: { xp: 3, skill: 'analysis', label: 'Eigenen Fehler korrigiert' },
  analysed: { xp: 15, skill: 'analysis', label: 'Partie analysiert' },
  openLearned: { xp: 10, skill: 'openings', label: 'Neue Eröffnungslinie' },
  openHits: { xp: 8, skill: 'openings', label: 'Eröffnungslinie fehlerfrei' },
  repLearned: { xp: 6, skill: 'openings', label: 'Repertoire-Zug gelernt' },
  repHits: { xp: 4, skill: 'openings', label: 'Repertoire wiederholt' },
  trainerSolved: { xp: 8, skill: 'strategy', label: 'Trainer-Übung' },
  planToday: { xp: 15, skill: null, label: 'Block im Tagesplan' },
  botGames: { xp: 20, skill: 'practice', label: 'Partie gegen Bot' },
  botWins: { xp: 15, skill: 'practice', label: 'Sieg gegen Bot' },
};
// Rekorde: XP für jede neue Bestmarke (Differenz zählt nicht, nur „verbessert“)
export const RECORD_RULES = {
  blindBest: { xp: 15, skill: 'vision', label: 'Neuer Rekord Blind-Taktik' },
  visBest: { xp: 15, skill: 'vision', label: 'Neuer Rekord Visualisierung' },
  coordsBest: { xp: 10, skill: 'vision', label: 'Neuer Rekord Koordinaten' },
  rushBest: { xp: 10, skill: 'tactics', label: 'Neuer Puzzle-Rush-Rekord' },
};
const MAX_UNITS = 60; // gegen Riesensprünge, z. B. nach einem Geräte-Abgleich

/**
 * XP aus dem Unterschied zweier Zähler-Stände.
 * Gibt [{ key, n, xp, skill, label }] zurück. Gesunkene Zähler geben nichts.
 */
export function diffXp(prev, next) {
  const out = [];
  if (!prev) return out;
  for (const [k, r] of Object.entries(XP_RULES)) {
    // Der Tagesplan zählt nur innerhalb desselben Tages
    let d = num(next[k]) - num(prev[k]);
    if (k === 'planToday' && prev.today !== next.today) d = num(next[k]);
    if (d <= 0) continue;
    const n = Math.min(d, MAX_UNITS);
    out.push({ key: k, n, xp: n * r.xp, skill: r.skill, label: r.label });
  }
  for (const [k, r] of Object.entries(RECORD_RULES)) {
    if (num(next[k]) > num(prev[k]) && num(prev[k]) > 0) out.push({ key: k, n: 1, xp: r.xp, skill: r.skill, label: r.label });
  }
  return out;
}

/** Startguthaben: alles, was schon vor den Abzeichen geübt wurde, zählt einmal (ohne Tageswertung) */
export function seedXp(c) {
  return Object.entries(XP_RULES).filter(([k]) => k !== 'planToday' && num(c[k]) > 0)
    .map(([k, r]) => ({ key: k, n: num(c[k]), xp: num(c[k]) * r.xp, skill: r.skill, label: r.label }));
}

// ---------- Level ----------
// Level n beginnt bei 50·n·(n−1) XP: 1 → 0, 2 → 100, 3 → 300, 10 → 4500, 30 → 43 500
export const levelStart = n => 50 * n * (n - 1);
export function levelOf(xp) {
  const x = Math.max(0, num(xp));
  let n = Math.max(1, Math.floor((1 + Math.sqrt(1 + 0.08 * x)) / 2));
  while (levelStart(n + 1) <= x) n++;
  while (n > 1 && levelStart(n) > x) n--;
  const from = levelStart(n), to = levelStart(n + 1);
  return { level: n, from, to, into: x - from, need: to - from, pct: (x - from) / (to - from) };
}
// Ränge mit Figur (Buchstabe für das Figuren-Bild, null = gezeichnetes Symbol)
const TITLES = [[1, 'Bauer', 'P'], [5, 'Springer', 'N'], [10, 'Läufer', 'B'], [15, 'Turm', 'R'], [22, 'Dame', 'Q'], [30, 'König', 'K'], [40, 'Meister', 'star'], [60, 'Großmeister', 'crown']];
export function titleOf(level) {
  let t = TITLES[0];
  for (const x of TITLES) if (level >= x[0]) t = x;
  return { name: t[1], icon: t[2], next: TITLES.find(x => x[0] > level) || null };
}
// Fähigkeits-Stufe: 1 + √(xp/40), also 40 XP → 2, 360 → 4, 3 960 → 11
export function skillLevel(xp) {
  const v = 1 + Math.sqrt(Math.max(0, num(xp)) / 40);
  const n = Math.floor(v);
  return { level: n, pct: v - n };
}

// ---------- Tagesziel und Serie ----------
export const GOALS = [
  { xp: 30, name: 'Locker', desc: 'etwa 5 Minuten' },
  { xp: 60, name: 'Normal', desc: 'etwa 10 Minuten' },
  { xp: 120, name: 'Ernsthaft', desc: 'etwa 20 Minuten' },
  { xp: 200, name: 'Intensiv', desc: '30 Minuten und mehr' },
];
export const MAX_FREEZE = 2;

/**
 * Tageswechsel: verpasste Tage seit dem letzten erfüllten Ziel abrechnen.
 * Für jeden verpassten Tag wird ein Serien-Schutz verbraucht; ohne Schutz endet die Serie.
 * s: { streak, last, freeze, frozen: [tag…] }. Gibt einen neuen Stand zurück.
 */
export function rollover(s, today) {
  const r = { ...s, frozen: [...(s.frozen || [])] };
  if (!r.last || !r.streak) return r;
  const gap = daysBetween(r.last, today) - 1; // Tage ohne Ziel dazwischen
  if (gap <= 0) return r;
  if (gap <= (r.freeze || 0)) {
    for (let i = 1; i <= gap; i++) r.frozen.push(addDays(r.last, i));
    r.freeze -= gap;
    r.last = addDays(r.last, gap); // die geschützten Tage zählen als gehalten
    r.frozen = r.frozen.slice(-60);
    return r;
  }
  r.streak = 0;
  return r;
}

/** Ziel heute erreicht: Serie +1, alle 7 Tage ein Serien-Schutz (höchstens 2) */
export function goalReached(s, today) {
  const r = rollover(s, today);
  if (r.last === today) return r;
  r.streak = r.last && daysBetween(r.last, today) === 1 ? r.streak + 1 : 1;
  r.last = today;
  r.best = Math.max(r.best || 0, r.streak);
  if (r.streak % 7 === 0) r.freeze = Math.min(MAX_FREEZE, (r.freeze || 0) + 1);
  return r;
}

/** Aktuelle Serie für die Anzeige (ohne den Stand zu ändern) */
export function liveStreak(s, today) {
  const r = rollover(s, today);
  if (!r.last) return 0;
  const g = daysBetween(r.last, today);
  return g <= 1 ? r.streak : 0;
}

// ---------- Abzeichen ----------
export const TIERS = [
  { id: 1, name: 'Bronze', color: '#cd8b5a' },
  { id: 2, name: 'Silber', color: '#c9d2de' },
  { id: 3, name: 'Gold', color: '#f2b53a' },
  { id: 4, name: 'Platin', color: '#8fe3ff' },
];
// m: Kennzahl aus stats(); t: Schwellen für Bronze/Silber/Gold/Platin; glyph: Symbol im Abzeichen
export const BADGES = [
  { id: 'analyst', name: 'Analytiker', m: 'analysed', t: [1, 25, 200, 1000], glyph: 'search', unit: 'Partien analysiert' },
  { id: 'tactician', name: 'Taktiker', m: 'puzSolved', t: [10, 200, 1500, 6000], glyph: 'swords', unit: 'Aufgaben gelöst' },
  { id: 'puzrating', name: 'Aufgaben-Wertung', m: 'puzRating', t: [1400, 1700, 2000, 2300], glyph: 'chart', unit: 'Aufgaben-Wertung' },
  { id: 'rush', name: 'Rush-Läufer', m: 'rushBest', t: [10, 20, 30, 40], glyph: 'bolt', unit: 'Punkte im Puzzle Rush' },
  { id: 'daily', name: 'Tagesrätsel', m: 'dailySolved', t: [1, 7, 30, 150], glyph: 'sun', unit: 'Tagesrätsel gelöst' },
  { id: 'streak', name: 'Dranbleiber', m: 'bestStreak', t: [3, 7, 30, 100], glyph: 'flame', unit: 'Tage Serie (Bestwert)' },
  { id: 'level', name: 'Aufsteiger', m: 'level', t: [5, 10, 20, 40], glyph: 'levelup', unit: 'Level' },
  { id: 'mistakes', name: 'Aus Fehlern lernen', m: 'trainReviews', t: [10, 100, 500, 2000], glyph: 'rotate', unit: 'eigene Fehler wiederholt' },
  { id: 'openings', name: 'Eröffnungskenner', m: 'openLearned', t: [5, 25, 80, 200], glyph: 'knight', unit: 'Eröffnungslinien gelernt' },
  { id: 'repertoire', name: 'Repertoire-Bauer', m: 'repLearned', t: [10, 60, 200, 500], glyph: 'tree', unit: 'Repertoire-Züge gelernt' },
  { id: 'trainer', name: 'Stratege', m: 'trainerSolved', t: [10, 75, 300, 1200], glyph: 'rook', unit: 'Trainer-Übungen' },
  { id: 'path', name: 'Pfadfinder', m: 'pathLessons', t: [5, 20, 50, 100], glyph: 'compass', unit: 'Lektionen im Lernpfad' },
  { id: 'botwins', name: 'Bot-Bezwinger', m: 'botWins', t: [1, 10, 50, 200], glyph: 'bot', unit: 'Siege gegen Bots' },
  { id: 'giant', name: 'Riesentöter', m: 'botBestElo', t: [1000, 1500, 2000, 2500], glyph: 'sword', unit: 'stärkster besiegter Bot (Elo)' },
  { id: 'accuracy', name: 'Präzision', m: 'bestAcc', t: [80, 90, 95, 98], glyph: 'target', unit: '% Genauigkeit in einer Partie' },
  { id: 'plans', name: 'Planerfüller', m: 'planStreak', t: [2, 7, 21, 60], glyph: 'check', unit: 'Tagespläne in Folge' },
  { id: 'cards', name: 'Mattbilder', m: 'cardsSolved', t: [3, 10, 20, 30], glyph: 'crown', unit: 'Mattbilder gemeistert' },
  { id: 'allround', name: 'Allrounder', m: 'skillsActive', t: [3, 4, 5, 6], glyph: 'spark', unit: 'Fähigkeiten auf Stufe 3+' },
  { id: 'xpday', name: 'Volldampf', m: 'bestDayXp', t: [100, 300, 600, 1200], glyph: 'rocket', unit: 'XP an einem Tag' },
];
// Einmalige Abzeichen (Ereignisse statt Kennzahlen)
export const SPECIALS = [
  { id: 'nightowl', name: 'Nachteule', glyph: 'moon', desc: 'Zwischen Mitternacht und 4 Uhr geübt' },
  { id: 'earlybird', name: 'Frühaufsteher', glyph: 'sunrise', desc: 'Vor 7 Uhr morgens geübt' },
  { id: 'weekend', name: 'Wochenend-Krieger', glyph: 'calendar', desc: 'Tagesziel an Samstag und Sonntag erreicht' },
  { id: 'comeback', name: 'Comeback', glyph: 'comeback', desc: 'Nach mindestens 14 Tagen Pause wieder geübt' },
  { id: 'perfectday', name: 'Perfekter Tag', glyph: 'gem', desc: 'In allen sechs Fähigkeiten an einem Tag XP gesammelt' },
  { id: 'doublegoal', name: 'Doppelt hält besser', glyph: 'double', desc: 'Das Tagesziel doppelt erreicht' },
  { id: 'yearreview', name: 'Rückblick', glyph: 'film', desc: 'Den Jahresrückblick angesehen' },
  { id: 'sharer', name: 'Botschafter', glyph: 'share', desc: 'Eine Karte geteilt oder gespeichert' },
];

/** Kennzahlen für die Abzeichen aus Zählern und eigenem Stand */
export function stats(c, s) {
  const skills = s?.skills || {};
  const days = s?.days || {};
  return {
    ...c,
    level: levelOf(s?.xp || 0).level,
    bestStreak: Math.max(num(s?.best), num(s?.streak)),
    skillsActive: SKILL_IDS.filter(id => skillLevel(skills[id]).level >= 3).length,
    bestDayXp: Math.max(0, ...Object.values(days).map(d => num(d?.xp))),
  };
}

/** Stufe je Abzeichen: { id: 0..4 } */
export function badgeTiers(st) {
  const out = {};
  for (const b of BADGES) {
    const v = num(st[b.m]);
    let t = 0;
    for (let i = 0; i < b.t.length; i++) if (v >= b.t[i]) t = i + 1;
    out[b.id] = t;
  }
  return out;
}
/** Fortschritt bis zur nächsten Stufe */
export function badgeProgress(b, st) {
  const v = num(st[b.m]);
  const t = b.t.findIndex(x => v < x);
  if (t < 0) return { value: v, next: null, pct: 1 };
  const from = t ? b.t[t - 1] : 0;
  return { value: v, next: b.t[t], pct: Math.max(0, Math.min(1, (v - from) / (b.t[t] - from))) };
}

/** Neue oder höhere Stufen zwischen zwei Ständen: [{ id, tier }] */
export function newTiers(before, after) {
  return Object.entries(after).filter(([id, t]) => t > (before[id] || 0)).map(([id, tier]) => ({ id, tier }));
}

/** Einmalige Abzeichen, die ein XP-Ereignis zur Uhrzeit `when` auslöst */
export function specialsFor({ when, s, today, gap }) {
  const out = [];
  const h = new Date(when).getHours();
  if (h < 4) out.push('nightowl');
  if (h >= 4 && h < 7) out.push('earlybird');
  if (gap >= 14) out.push('comeback');
  const d = s.days?.[today];
  if (d && SKILL_IDS.every(id => (d.sk?.[id] || 0) > 0)) out.push('perfectday');
  if (d && d.xp >= 2 * (s.goal || 60)) out.push('doublegoal');
  const dow = new Date(when).getDay();
  if (dow === 0) {
    const sat = s.days?.[addDays(today, -1)];
    if (sat?.xp >= (s.goal || 60) && d?.xp >= (s.goal || 60)) out.push('weekend');
  }
  return out.filter(id => !s.specials?.[id]);
}

// ---------- „Was ist besser geworden?“ ----------
/**
 * Vergleicht die letzten 7 Tage mit den 7 Tagen davor.
 * input: { days: {tag:{xp, sk}}, puzHist: [[tag, wertung]…], recent: [{ts, acc, side}], today }
 */
export function weekCompare({ days = {}, puzHist = [], accs = [], today = dayKey() }) {
  const inRange = (k, a, b) => { const g = daysBetween(k, today); return g >= a && g <= b; };
  const xpIn = (a, b) => Object.entries(days).filter(([k]) => inRange(k, a, b)).reduce((x, [, d]) => x + num(d?.xp), 0);
  const activeIn = (a, b) => Object.entries(days).filter(([k, d]) => inRange(k, a, b) && num(d?.xp) > 0).length;
  const skIn = (a, b) => {
    const o = {};
    for (const [k, d] of Object.entries(days)) if (inRange(k, a, b)) for (const [s, v] of Object.entries(d?.sk || {})) o[s] = (o[s] || 0) + num(v);
    return o;
  };
  const rAt = g => { let v = null; for (const [k, r] of puzHist) if (daysBetween(k, today) >= g) v = r; return v; };
  const nowR = puzHist.length ? puzHist.at(-1)[1] : null;
  const weekAgo = rAt(7);
  const acc = (a, b) => { const l = accs.filter(x => inRange(dayKey(x.ts), a, b)).map(x => x.acc); return l.length ? l.reduce((p, q) => p + q, 0) / l.length : null; };
  const out = {
    xp: [xpIn(0, 6), xpIn(7, 13)],
    active: [activeIn(0, 6), activeIn(7, 13)],
    skills: [skIn(0, 6), skIn(7, 13)],
    puzRating: nowR != null && weekAgo != null ? [Math.round(nowR), Math.round(weekAgo)] : null,
    acc: [acc(0, 6), acc(7, 13)],
  };
  const lines = [];
  if (out.puzRating && out.puzRating[0] !== out.puzRating[1]) lines.push({ up: out.puzRating[0] > out.puzRating[1], text: `Aufgaben-Wertung ${out.puzRating[0] > out.puzRating[1] ? '+' : ''}${out.puzRating[0] - out.puzRating[1]} (jetzt ${out.puzRating[0]})` });
  if (out.acc[0] != null && out.acc[1] != null) { const d = out.acc[0] - out.acc[1]; if (Math.abs(d) >= 0.5) lines.push({ up: d > 0, text: `Genauigkeit ${d > 0 ? '+' : ''}${d.toFixed(1)} Punkte (Ø ${out.acc[0].toFixed(1)} %)` }); }
  if (out.xp[0] || out.xp[1]) lines.push({ up: out.xp[0] >= out.xp[1], text: `${out.xp[0]} XP in 7 Tagen (davor ${out.xp[1]})` });
  if (out.active[0] || out.active[1]) lines.push({ up: out.active[0] >= out.active[1], text: `${out.active[0]} von 7 Tagen geübt` });
  const sk = SKILLS.map(s => ({ s, d: num(out.skills[0][s.id]) - num(out.skills[1][s.id]) })).filter(x => x.d).sort((a, b) => b.d - a.d);
  if (sk[0]?.d > 0) lines.push({ up: true, text: `Am meisten zugelegt: ${sk[0].s.name}` });
  out.lines = lines;
  return out;
}
