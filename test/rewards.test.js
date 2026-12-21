import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  counters, diffXp, seedXp, levelOf, levelStart, titleOf, skillLevel, rollover, goalReached, liveStreak,
  badgeTiers, badgeProgress, newTiers, stats, specialsFor, weekCompare, addDays, daysBetween, BADGES,
} from '../src/app/rewards/logic.js';
import { mergeValue } from '../src/sync-merge.js';

test('Zähler aus den Daten der Bereiche', () => {
  const c = counters({
    puz: { solved: 12, tries: 15, rating: { r: 1534.4 }, rush: { r3: { best: 14, runs: 3 }, r5: { best: 9, runs: 1 } }, daily: { a: { solved: true }, b: { solved: false } }, blind: { best: 210 } },
    train: { x: { seen: 3, ok: 2 }, y: { seen: 1, ok: 0 } },
    oplearn: { a: { hits: 2 }, b: { hits: 0 } },
    trainerHist: { adv: [[1, 1], [2, 0]], def: [[3, 1]] },
    path: { done: { fork: 3, pin: 2 } },
    daily: { days: { '2026-12-21': { done: { a: true, b: true } } }, streak: 4 },
    playRecord: { b1: { w: 2, d: 1, l: 3 } },
    playGames: [{ score: 1, elo: 1400, acc: 88.2 }, { score: 0, elo: 2000 }],
    recent: [{ acc: [91.5, 70], user: 'me', white: 'me', black: 'x' }],
    analysed: 7, today: '2026-12-21',
  });
  assert.equal(c.puzSolved, 12); assert.equal(c.puzFailed, 3); assert.equal(c.puzRating, 1534);
  assert.equal(c.rushRuns, 4); assert.equal(c.rushBest, 14); assert.equal(c.dailySolved, 1);
  assert.equal(c.trainReviews, 4); assert.equal(c.trainOk, 2); assert.equal(c.openLearned, 2); assert.equal(c.openHits, 2);
  assert.equal(c.trainerSolved, 3); assert.equal(c.pathLessons, 5); assert.equal(c.planToday, 2); assert.equal(c.planStreak, 4);
  assert.equal(c.botGames, 6); assert.equal(c.botWins, 2); assert.equal(c.botBestElo, 1400);
  assert.equal(c.analysed, 7); assert.equal(c.bestAcc, 91.5);
  assert.deepEqual(counters({}).puzSolved, 0);
});

test('XP aus Differenzen, nur nach oben, Tagesplan je Tag', () => {
  const a = { puzSolved: 10, botWins: 2, planToday: 2, today: 'd1', rushBest: 5 };
  const b = { puzSolved: 13, botWins: 1, planToday: 3, today: 'd1', rushBest: 8 };
  const ev = diffXp(a, b);
  const by = Object.fromEntries(ev.map(e => [e.key, e]));
  assert.equal(by.puzSolved.xp, 24);
  assert.equal(by.botWins, undefined);
  assert.equal(by.planToday.n, 1);
  assert.equal(by.rushBest.xp, 10);
  // Neuer Tag: alle erledigten Blöcke zählen
  assert.equal(diffXp({ planToday: 3, today: 'd1' }, { planToday: 1, today: 'd2' })[0].n, 1);
  // Riesensprünge gedeckelt
  assert.equal(diffXp({ puzSolved: 0 }, { puzSolved: 5000 })[0].n, 60);
  assert.deepEqual(diffXp(null, b), []);
});

test('Startguthaben zählt alles einmal, ohne Tagesplan', () => {
  const ev = seedXp({ puzSolved: 100, analysed: 10, planToday: 3 });
  assert.equal(ev.reduce((a, e) => a + e.xp, 0), 800 + 150);
  assert.ok(!ev.some(e => e.key === 'planToday'));
});

test('Level-Kurve', () => {
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(99).level, 1);
  assert.equal(levelOf(100).level, 2);
  assert.equal(levelOf(4500).level, 10);
  assert.equal(levelOf(4499).level, 9);
  for (let n = 1; n < 80; n++) { assert.equal(levelOf(levelStart(n)).level, n); assert.equal(levelOf(levelStart(n + 1) - 1).level, n); }
  const l = levelOf(200);
  assert.equal(l.into, 100); assert.equal(l.need, 200); assert.equal(l.pct, 0.5);
  assert.equal(titleOf(1).name, 'Bauer'); assert.equal(titleOf(12).name, 'Läufer'); assert.equal(titleOf(70).name, 'Großmeister');
  assert.equal(skillLevel(0).level, 1); assert.equal(skillLevel(360).level, 4);
});

test('Datumsrechnung', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
});

test('Serie: Ziel, Lücke, Serien-Schutz', () => {
  let s = { streak: 0, last: '', freeze: 0 };
  for (let i = 0; i < 7; i++) s = goalReached(s, addDays('2026-12-01', i));
  assert.equal(s.streak, 7); assert.equal(s.freeze, 1); assert.equal(s.best, 7);
  // Gleicher Tag zählt nicht doppelt
  assert.equal(goalReached(s, '2026-12-07').streak, 7);
  // Ein verpasster Tag: Schutz wird verbraucht
  const t = goalReached(s, '2026-12-09');
  assert.equal(t.streak, 8); assert.equal(t.freeze, 0); assert.deepEqual(t.frozen, ['2026-12-08']);
  // Zwei verpasste Tage ohne genug Schutz: Serie beginnt neu
  const u = goalReached(s, '2026-12-10');
  assert.equal(u.streak, 1);
  assert.equal(liveStreak(s, '2026-12-08'), 7);
  assert.equal(liveStreak({ ...s, freeze: 0 }, '2026-12-09'), 0);
  assert.equal(rollover({ streak: 3, last: '2026-12-01', freeze: 2 }, '2026-12-03').streak, 3);
  // Höchstens 2 Schutz
  let v = { streak: 0, last: '' };
  for (let i = 0; i < 28; i++) v = goalReached(v, addDays('2026-01-01', i));
  assert.equal(v.freeze, 2);
});

test('Abzeichen: Stufen, Fortschritt, neue Stufen', () => {
  const st = stats({ puzSolved: 250, analysed: 0, bestAcc: 95.2 }, { xp: 4500, skills: { tactics: 400, openings: 400, analysis: 10 }, days: { a: { xp: 320 } }, best: 8, streak: 2 });
  assert.equal(st.level, 10); assert.equal(st.bestStreak, 8); assert.equal(st.skillsActive, 2); assert.equal(st.bestDayXp, 320);
  const t = badgeTiers(st);
  assert.equal(t.tactician, 2); assert.equal(t.analyst, 0); assert.equal(t.accuracy, 3); assert.equal(t.level, 2); assert.equal(t.streak, 2); assert.equal(t.xpday, 2);
  const p = badgeProgress(BADGES.find(b => b.id === 'tactician'), st);
  assert.equal(p.next, 1500); assert.ok(p.pct > 0 && p.pct < 0.1);
  assert.deepEqual(newTiers({ tactician: 1 }, { tactician: 2, analyst: 0 }), [{ id: 'tactician', tier: 2 }]);
  assert.equal(badgeProgress(BADGES.find(b => b.id === 'rush'), { rushBest: 50 }).next, null);
});

test('Besondere Abzeichen', () => {
  const s = { goal: 50, days: { '2026-12-19': { xp: 60 }, '2026-12-20': { xp: 120, sk: { tactics: 1, openings: 1, analysis: 1, strategy: 1, practice: 1, vision: 1 } } }, specials: {} };
  const ids = specialsFor({ when: new Date(2026, 11, 20, 2, 30), s, today: '2026-12-20', gap: 20 });
  for (const id of ['nightowl', 'comeback', 'perfectday', 'doublegoal', 'weekend']) assert.ok(ids.includes(id), id);
  assert.ok(!specialsFor({ when: new Date(2026, 11, 20, 2), s: { ...s, specials: { nightowl: 1 } }, today: '2026-12-20', gap: 0 }).includes('nightowl'));
});

test('Wochenvergleich', () => {
  const w = weekCompare({
    days: { '2026-12-20': { xp: 100, sk: { tactics: 100 } }, '2026-12-10': { xp: 40, sk: { tactics: 40 } } },
    puzHist: [['2026-12-01', 1400], ['2026-12-14', 1450], ['2026-12-20', 1500]],
    accs: [{ ts: new Date(2026, 11, 20).getTime(), acc: 85 }, { ts: new Date(2026, 11, 9).getTime(), acc: 80 }],
    today: '2026-12-21',
  });
  assert.deepEqual(w.xp, [100, 40]);
  assert.deepEqual(w.puzRating, [1500, 1450]);
  assert.ok(w.lines.some(l => l.up && l.text.startsWith('Aufgaben-Wertung +50')));
  assert.ok(w.lines.some(l => l.text.startsWith('Genauigkeit +5.0')));
  assert.ok(w.lines.some(l => l.text.includes('Taktik')));
});

test('Abgleich der Erfolge zwischen Geräten', () => {
  const a = { xp: 500, days: { d1: { xp: 50 }, d2: { xp: 10 } }, skills: { tactics: 300 }, badges: { x: { t: 1 } }, specials: { owl: 1 }, streak: 3, last: '2026-12-20', best: 3, log: [{ ts: 1, label: 'a' }] };
  const b = { xp: 450, days: { d2: { xp: 30 } }, skills: { tactics: 100, openings: 50 }, badges: { x: { t: 2 }, y: { t: 1 } }, specials: { comeback: 2 }, streak: 4, last: '2026-12-21', best: 4, log: [{ ts: 2, label: 'b' }] };
  const m = mergeValue('ls:rewards', a, b);
  assert.equal(m.xp, 500); assert.equal(m.days.d1.xp, 50); assert.equal(m.days.d2.xp, 30);
  assert.deepEqual(m.skills, { tactics: 300, openings: 50 });
  assert.equal(m.badges.x.t, 2); assert.ok(m.badges.y);
  assert.ok(m.specials.owl && m.specials.comeback);
  assert.equal(m.streak, 4); assert.equal(m.best, 4); assert.equal(m.log.length, 2);
});

import { yearSummary, persona, gameMinutes, PERSONAS } from '../src/app/rewards/year-logic.js';

function fakeYear(n = 120, year = 2026) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const end = Date.UTC(year, Math.floor(i / n * 12), 1 + (i % 27), 20) / 1000;
    const res = i % 3 === 0 ? 'loss' : i % 7 === 0 ? 'draw' : 'win';
    out.push({ id: 'g' + i, end, tc: i % 4 ? 'blitz' : 'rapid', timeControl: '180+2', rated: true, color: i % 2 ? 'white' : 'black', rating: 1200 + i, oppName: 'opp' + (i % 10), oppRating: 1150 + i * 2, res, how: res === 'win' && i % 5 === 0 ? 'matt' : 'aufgabe', acc: 70 + (i % 20), opening: { family: i % 2 ? 'Italian Game' : 'Sicilian Defense' }, plies: 60 + (i % 30), clock: { avg: 3 } });
  }
  return out;
}

test('Jahresrückblick: Kennzahlen', () => {
  const recs = [...fakeYear(), { end: Date.UTC(2025, 5, 1) / 1000, res: 'win', tc: 'blitz' }];
  const y = yearSummary(recs, { year: 2026, train: { days: { '2026-01-01': { xp: 80 }, '2026-01-02': { xp: 90 }, '2026-01-05': { xp: 10 }, '2025-12-31': { xp: 500 } }, goal: 60, puzDays: { '2026-02-01': 12 } } });
  assert.equal(y.games, 120);
  assert.equal(y.w + y.d + y.l, 120);
  assert.equal(y.mainTc, 'blitz');
  assert.ok(y.rating.delta > 0 && y.rating.peak >= y.rating.end);
  assert.equal(y.bestWin.rating, Math.max(...fakeYear().filter(r => r.res === 'win').map(r => r.oppRating)));
  assert.equal(y.openings.white[0].name, 'Italian Game');
  assert.equal(y.months.reduce((a, b) => a + b, 0), 120);
  assert.ok(y.minutes > 0 && y.acc > 70);
  assert.deepEqual(y.train, { xp: 180, days: 3, goalDays: 2, streak: 2, puzzles: 12 });
  assert.equal(y.rival.n, 12);
  assert.ok(y.persona.name);
});

test('Jahresrückblick: leeres Jahr und Schach-Typen', () => {
  const y = yearSummary([], { year: 2026 });
  assert.equal(y.games, 0); assert.equal(y.rating, null); assert.equal(y.persona, PERSONAS.allround);
  assert.equal(persona({ games: 2000, tcs: [{ tc: 'blitz', n: 2000 }], w: 1000, winsByMate: 10, night: 0, train: {} }), PERSONAS.marathon);
  assert.equal(persona({ games: 100, tcs: [{ tc: 'blitz', n: 100 }], w: 50, winsByMate: 30, night: 0, train: {} }), PERSONAS.attacker);
  assert.equal(persona({ games: 100, tcs: [{ tc: 'rapid', n: 100 }], w: 50, winsByMate: 0, night: 0, rating: { delta: 250 }, train: {} }), PERSONAS.climber);
  assert.ok(gameMinutes({ plies: 80, clock: { avg: 3 } }) === 4);
});

import { annotatedPgn, pvSan, evalTag } from '../src/app/rewards/export.js';
import { gameFromPgn, review } from '../src/app/game.js';

test('Kommentierte PGN mit Bewertung, Zeichen und besserer Fortsetzung', () => {
  const g = gameFromPgn('[White "A"]\n[Black "B"]\n[Result "1-0"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0');
  const evals = [
    { lines: [{ cp: 30, pv: ['e2e4'] }] }, { lines: [{ cp: -30, pv: ['e7e5'] }] }, { lines: [{ cp: 30, pv: ['g1f3'] }] }, { lines: [{ cp: -10, pv: ['b8c6'] }] },
    { lines: [{ cp: 20, pv: ['f1c4'] }] }, { lines: [{ cp: -20, pv: ['g7g6', 'h5f3'] }] }, { lines: [{ mate: 1, pv: ['h5f7'] }] }, { terminal: { mate: 0 } }];
  const pgn = annotatedPgn(g, evals, review(g, evals, null));
  assert.match(pgn, /\[White "A"\]/);
  assert.match(pgn, /\[Annotator "Afterchess/);
  assert.match(pgn, /Nf6 \$4 \{ \[%eval #1\] Patzer\. Besser\s+war g6/);
  assert.match(pgn, /\(3\.\.\. g6 4\. Qf3\)/);
  assert.match(pgn, /1-0\n$/);
  assert.equal(pvSan('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', ['e2e4', 'e7e5', 'zz']), '1. e4 e5');
  assert.equal(evalTag({ cp: -125 }), '[%eval -1.25]');
  // Ohne Analyse: reine Züge
  assert.match(annotatedPgn(g, [], null), /1\. e4 1\.\.\. e5|1\. e4 e5/);
});
