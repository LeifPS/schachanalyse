import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rate, startRating, percentile, pick, rushTarget, dayKey, dayNumber, dailyIndex, addDays, dailyStreak, shareText, cardLevel, themeStrengths, squareChoices, moveMatches, rng, bandFor, weightedTheme } from '../src/app/puzzles/logic.js';
import { buildPool, idHash, goodPuzzle, parseRow } from '../scripts/gen-puzzle-pool.mjs';
import { groupThemes, matePatterns } from '../src/app/puzzles/themes.js';

test('Wertung: Lösen erhöht, Fehler senkt, Unsicherheit sinkt', () => {
  const a = rate({ r: 1500, rd: 350, n: 0 }, 1500, 1);
  assert.ok(a.r > 1500 && a.rd < 350 && a.n === 1);
  const b = rate({ r: 1500, rd: 350, n: 0 }, 1500, 0);
  assert.ok(b.r < 1500);
  // Sichere Wertung bewegt sich weniger
  const c = rate({ r: 1500, rd: 60, n: 200 }, 1500, 1);
  assert.ok(c.r - 1500 < a.r - 1500);
  // Leichte Aufgabe gelöst bringt wenig
  const d = rate({ r: 1500, rd: 60 }, 900, 1);
  assert.ok(d.r - 1500 <= 2);
});

test('Startwert aus chess.com', () => {
  assert.equal(startRating({}).r, 1200);
  assert.ok(startRating({ puzzle: 2000 }).r > 1800);
  assert.ok(startRating({ rapid: 800 }).r < 1000);
});

test('Perzentil aus Verteilung', () => {
  const cdf = { from: 1000, step: 100, p: [0, 0.25, 0.5, 0.75, 1] };
  assert.equal(percentile(900, cdf), 0);
  assert.equal(percentile(1200, cdf), 50);
  assert.equal(percentile(1250, cdf), 62.5);
  assert.equal(percentile(5000, cdf), 99.9);
  assert.equal(percentile(1200, null), null);
});

test('Auswahl: nah an Ziel, ohne Gesehene, mit Thema', () => {
  const list = [['a', 'f', 'e2e4 e7e5', 1000, [0]], ['b', 'f', 'e2e4 e7e5', 1500, [1]], ['c', 'f', 'e2e4 e7e5 d2d4 d7d5', 1520, [0, 1]]];
  const r = rng(1);
  assert.equal(pick(list, { target: 1000, rand: r })[0], 'a');
  assert.equal(pick(list, { target: 1500, theme: 0, rand: r })[0], 'c');
  assert.equal(pick(list, { target: 1500, seen: new Set(['b', 'c']), rand: r })[0], 'a');
  assert.equal(pick(list, { minPlies: 4, rand: r })[0], 'c');
  assert.equal(bandFor(1234, [[1100, 5], [1200, 5], [1300, 5]]), 1200);
  assert.equal(weightedTheme([{ id: 'x', score: 1 }], r), 'x');
  assert.equal(weightedTheme([], r), null);
});

test('Rush wird schwerer', () => {
  let prev = 0;
  for (let i = 0; i < 40; i++) { const t = rushTarget(i); assert.ok(t > prev); prev = t; }
  assert.ok(rushTarget(30) > 2000);
});

test('Tagesrätsel: Tageszählung, Serie, Teilen', () => {
  assert.equal(dayNumber('2026-01-01'), 0);
  assert.equal(dayNumber('2026-12-21'), 354);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(dailyIndex('2026-01-03', 2), 0);
  assert.match(dayKey(new Date(2026, 4, 7)), /^2026-05-07$/);
  const res = { '2026-12-21': { solved: true }, '2026-12-20': { solved: true }, '2026-12-18': { solved: true } };
  assert.equal(dailyStreak(res, '2026-12-21'), 2);
  assert.equal(dailyStreak({ '2026-12-20': { solved: true } }, '2026-12-21'), 1);
  const t = shareText({ day: '2026-12-21', marks: ['ok', 'bad', 'ok'], solved: true, streak: 3 });
  assert.match(t, /21\.12\.2026/); assert.match(t, /\[ \+ x \+ \]/); assert.doesNotMatch(t, /\p{Extended_Pictographic}/u); assert.match(t, /3 Tage/);
});

test('Karten-Stufen und Themen-Stärken', () => {
  assert.equal(cardLevel(0).name, 'Neu');
  assert.equal(cardLevel(3).name, 'Bronze');
  assert.equal(cardLevel(30).name, 'Gold');
  assert.equal(cardLevel(30).next, null);
  const s = themeStrengths({ fork: { n: 10, ok: 9 }, pin: { n: 10, ok: 3 }, x: { n: 2, ok: 0 } });
  assert.equal(s.strong[0].id, 'fork'); assert.equal(s.weak[0].id, 'pin');
  assert.ok(!s.weak.some(w => w.id === 'x'));
});

test('Koordinaten und Zugprüfung', () => {
  const c = squareChoices('e4', rng(3));
  assert.equal(c.length, 4); assert.ok(c.includes('e4')); assert.equal(new Set(c).size, 4);
  assert.ok(moveMatches('e7e8', 'e7e8q', false));
  assert.ok(!moveMatches('e7e8', 'e7e8n', false));
  assert.ok(moveMatches('a1a8', 'h1h8', true));
});

test('Themen-Gruppen', () => {
  const g = groupThemes(['fork', 'backRankMate', 'neuesThema']);
  assert.deepEqual(g.map(x => x.id), ['motive', 'mates', 'other']);
  assert.deepEqual(matePatterns(['fork', 'smotheredMate']), ['smotheredMate']);
});

test('Pool-Generator: Bänder, Themen, Tagesrätsel, Verteilung', async () => {
  const lines = ['PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags'];
  const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  for (let i = 0; i < 400; i++) lines.push(`p${i},${fen},e2e4 e7e5,${600 + (i % 20) * 100},75,95,3000,fork short master,https://x,`);
  lines.push(`bad1,${fen},e2e4 e7e5,1500,75,10,3000,pin,https://x,`);
  async function* it() { yield* lines; }
  const { index, files } = await buildPool(it(), { perBand: 10, perTheme: 50, daily: 5, minTheme: 1 });
  assert.deepEqual(index.themes, ['fork', 'short']);
  assert.ok(files['r600.json'].length <= 10);
  assert.equal(files['t-fork.json'].length, 50);
  assert.ok(!files['t-pin.json']);
  assert.equal(index.daily, 5);
  assert.deepEqual(files['r600.json'][0][4], [0, 1]);
  assert.ok(index.cdf.p.every((v, i, a) => i === 0 || v >= a[i - 1]));
  assert.ok(!goodPuzzle(parseRow(`x,${fen},e2e4,300,75,95,3000,fork,u,`)));
  assert.equal(idHash('abc'), idHash('abc'));
});
