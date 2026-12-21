// Tests für das personalisierte Training (reine Logik, ohne Browser): node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLocalProfile, ratingsFromStats, emptyProfile } from '../src/app/training/profile.js';
import {
  rankThemes, targetRating, updateRating, pickPuzzles, pickMixed, pickOpeningLine, rankRepertoire,
  dailyPlan, bumpStreak, lineKey,
} from '../src/app/training/plan.js';

const tag = (motif, loss, extra = {}) => ({ motif, loss, color: 'white', phase: 'mid', spent: 10, flags: [], ...extra });
const rec = (tags, extra = {}) => ({ id: Math.random().toString(36), side: 'white', tags, user: 'tester', opening: 'Italienische Partie: Giuoco Piano', sum: { score: 0, openLoss: 0.3, openMoves: 6, elo: 1200 }, ...extra });

const forkHeavy = () => buildLocalProfile([
  rec([tag('gabel_erlaubt', 0.4), tag('gabel_verpasst', 0.3), tag('haengend', 0.12), tag('sonst', 0.05)]),
  rec([tag('gabel_erlaubt', 0.5, { phase: 'end' }), tag('matt_verpasst', 0.2, { color: 'black' })]),
], { username: 'tester', ratings: { rapid: 1250, blitz: 1100 } });

test('Profil: Fehler, Phasen, Repertoire und Wertung', () => {
  const p = forkHeavy();
  assert.equal(p.username, 'tester');
  assert.equal(p.rating, 1250, 'Schnellschach ist die Hauptwertung');
  assert.equal(p.games, 2);
  assert.equal(p.motifs.gabel_erlaubt.n, 2);
  assert.equal(p.motifs.sonst, undefined, 'kleine Verluste zählen nicht');
  assert.equal(p.motifs.matt_verpasst, undefined, 'Züge des Gegners zählen nicht');
  assert.equal(p.repertoire[0].fam, 'Italienische Partie');
  assert.equal(p.repertoire[0].side, 'w');
  assert.equal(p.repertoire[0].n, 2);
  assert.ok(Math.abs(p.phases.mid + p.phases.end - 1) < 1e-9);
});

test('Profil: ohne Wertung von chess.com wird die Partie-Elo genommen', () => {
  const p = buildLocalProfile([rec([tag('haengend', 0.3)])]);
  assert.equal(p.rating, 1200);
  assert.deepEqual(buildLocalProfile([]).motifs, emptyProfile().motifs);
});

test('chess.com-Stats werden gelesen', () => {
  const r = ratingsFromStats({ chess_rapid: { last: { rating: 1500 } }, chess_blitz: { last: { rating: 1400 } }, tactics: { highest: { rating: 1900 } } });
  assert.deepEqual(r, { rapid: 1500, blitz: 1400, puzzle: 1900 });
});

test('Schwächen: Gabeln stehen ganz oben, wenn dort die meisten Punkte verloren gehen', () => {
  const ranked = rankThemes(forkHeavy());
  assert.equal(ranked[0].id, 'fork');
  assert.ok(ranked[0].share > 0.7);
  assert.equal(ranked.length, 8);
});

test('Schwächen ohne Daten: Grundlagen zuerst für schwächere Spieler', () => {
  assert.equal(rankThemes({ ...emptyProfile(), rating: 800 })[0].id, 'hangingPiece');
  assert.equal(rankThemes({ ...emptyProfile(), rating: 1900 })[0].id, 'fork');
});

test('Schwierigkeit: Start aus der Wertung, Nachführen nach Ergebnis', () => {
  assert.equal(targetRating(emptyProfile()), 1000);
  assert.ok(targetRating({ rating: 1500 }) > targetRating({ rating: 1000 }));
  assert.ok(updateRating(1200, 1200, true) > 1200);
  assert.ok(updateRating(1200, 1200, false) < 1200);
  assert.ok(updateRating(1200, 1200, true, false) === 1200, 'halber Punkt bei gleicher Stärke ändert nichts');
  assert.ok(updateRating(1200, 1600, true) - 1200 > updateRating(1200, 800, true) - 1200, 'schwere Aufgabe bringt mehr');
});

const puz = JSON.parse(fs.readFileSync(new URL('../public/puzzles.json', import.meta.url)));

test('Aufgaben: nahe an der Zielschwierigkeit, aufsteigend, ohne Wiederholungen', () => {
  const list = puz.themes.fork;
  const pick = pickPuzzles(list, 1300, {}, 5);
  assert.equal(pick.length, 5);
  for (let i = 1; i < pick.length; i++) assert.ok(pick[i][3] >= pick[i - 1][3]);
  for (const p of pick) assert.ok(Math.abs(p[3] - 1300) < 200, `Wertung ${p[3]} zu weit weg`);
  const seen = Object.fromEntries(pick.map(p => [p[0], 1]));
  const again = pickPuzzles(list, 1300, seen, 5);
  assert.ok(again.every(p => !seen[p[0]]));
  // Wenn alles gesehen ist, kommen trotzdem Aufgaben
  const all = Object.fromEntries(list.map((p, i) => [p[0], i + 1]));
  assert.equal(pickPuzzles(list, 1300, all, 5).length, 5);
});

test('Gemischte Herausforderung: verschiedene Aufgaben mit Thema', () => {
  let s = 1; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const m = pickMixed(puz.themes, ['fork', 'pin', 'skewer'], 1500, {}, 3, rnd);
  assert.equal(m.length, 3);
  assert.equal(new Set(m.map(p => p[0])).size, 3);
  assert.ok(m.every(p => ['fork', 'pin', 'skewer'].includes(p[4])));
});

const LINES = JSON.parse(fs.readFileSync(new URL('../public/lines.json', import.meta.url)));

test('Eröffnung: neue Linie aus dem eigenen Repertoire, kurz zuerst', () => {
  const p = forkHeavy();
  const o = pickOpeningLine(LINES, p, {});
  assert.ok(o.line[1].startsWith('Italienische Partie'));
  assert.equal(o.side, 'w');
  assert.equal(o.due, false);
  assert.match(o.reason, /Punkte|Eröffnung|häufigste/);
});

test('Eröffnung: fällige Wiederholung geht vor', () => {
  const p = forkHeavy();
  const l = LINES.find(x => x[1].startsWith('Italienische Partie') && x[2].split(' ').length > 8);
  const o = pickOpeningLine(LINES, p, { [lineKey(l, 'w')]: { box: 1, due: 5 } }, 10);
  assert.equal(o.line, l);
  assert.equal(o.due, true);
});

test('Eröffnung: ohne eigene Partien ein Starter-Repertoire', () => {
  const o = pickOpeningLine(LINES, emptyProfile(), {});
  assert.ok(o && o.line[1].startsWith('Italienische Partie'));
});

test('Repertoire: schlechte Ergebnisse brauchen mehr Übung', () => {
  const r = rankRepertoire({ repertoire: [
    { fam: 'A', side: 'w', n: 10, score: 0.8, openLoss: 0.01 },
    { fam: 'B', side: 'b', n: 10, score: 0.2, openLoss: 0.05 },
  ] });
  assert.equal(r[0].fam, 'B');
});

test('Tagesplan: Blöcke nach Schwäche, Fehler und Eröffnung', () => {
  const p = forkHeavy();
  const plan = dailyPlan({ profile: p, date: '2026-12-21', tr: 1200, mistakesDue: 7, opening: pickOpeningLine(LINES, p, {}) });
  assert.deepEqual(plan.blocks.map(b => b.id), ['mistakes', 'focus', 'opening', 'second', 'challenge']);
  assert.equal(plan.blocks[0].n, 5);
  assert.equal(plan.blocks[1].theme, 'fork');
  assert.notEqual(plan.blocks[3].theme, 'fork');
  assert.equal(plan.focus, 'fork');
  // Gleicher Tag, gleicher Plan
  const again = dailyPlan({ profile: p, date: '2026-12-21', tr: 1200, mistakesDue: 7, opening: null });
  assert.equal(again.blocks.find(b => b.id === 'second').theme, plan.blocks[3].theme);
});

test('Tagesplan: Tipps zu Zeit und Phase', () => {
  const plan = dailyPlan({ profile: { ...emptyProfile(), hasty: 0.5, timeTrouble: 0.3, phases: { open: 0.1, mid: 0.4, end: 0.5 } }, date: '2026-12-21', tr: 1000 });
  assert.equal(plan.tips.length, 3);
  assert.ok(!plan.blocks.some(b => b.id === 'mistakes'));
});

test('Serie', () => {
  assert.deepEqual(bumpStreak({ last: '2026-12-20', streak: 4 }, '2026-12-21'), { last: '2026-12-21', streak: 5 });
  assert.deepEqual(bumpStreak({ last: '2026-12-18', streak: 4 }, '2026-12-21'), { last: '2026-12-21', streak: 1 });
  assert.deepEqual(bumpStreak({ last: '2026-12-21', streak: 4 }, '2026-12-21'), { last: '2026-12-21', streak: 4 });
});
