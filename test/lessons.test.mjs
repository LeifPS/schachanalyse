// Tests für die Lektionen: Inhalt (alle Stellungen und Züge legal) und die reine Logik.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import {
  validateLesson, stepFen, moveMatches, trivialWin, verdictFromTb, verdictFromEngine, worsened,
  goalReached, goalFailed, stars, emptyProgress, completeLesson, unlocked, recommend, courseStats,
} from '../src/app/lessons/core.js';

const DIR = 'public/lessons';
const course = JSON.parse(fs.readFileSync(`${DIR}/index.json`, 'utf8'));
const ids = course.chapters.flatMap(c => c.lessons);

test('Kurs: mindestens 20 Lektionen, jede mit Datei und Metadaten', () => {
  assert.ok(ids.length >= 20, `nur ${ids.length} Lektionen`);
  assert.equal(new Set(ids).size, ids.length, 'doppelte Lektion');
  for (const id of ids) {
    assert.ok(course.lessons[id]?.title, `${id}: Metadaten fehlen`);
    assert.ok(fs.existsSync(`${DIR}/${id}.json`), `${id}.json fehlt`);
  }
});

test('Inhalt: alle Stellungen, Züge, Quizfragen und Drills sind gültig', () => {
  const errs = [];
  for (const id of ids) {
    const L = JSON.parse(fs.readFileSync(`${DIR}/${id}.json`, 'utf8'));
    assert.equal(L.id, id);
    errs.push(...validateLesson(L));
  }
  assert.deepEqual(errs, []);
});

test('Inhalt: Drills haben ein Ziel, Gewinn-Drills starten nicht schon gewonnen', () => {
  let n = 0;
  for (const id of ids) {
    const L = JSON.parse(fs.readFileSync(`${DIR}/${id}.json`, 'utf8'));
    for (const s of L.steps.filter(x => x.type === 'drill')) {
      n++;
      const c = new Chess(stepFen(s));
      assert.ok(!c.isGameOver(), `${id}: Drill beendet`);
      if (s.goal === 'promote') assert.ok(/[Pp]/.test(s.fen.split(' ')[0]), `${id}: kein Bauer zum Umwandeln`);
    }
  }
  assert.ok(n >= 15, `nur ${n} Drills`);
});

test('Züge vergleichen: SAN ohne Schachzeichen, # = jedes Matt', () => {
  const c = new Chess('k7/2Q5/1K6/8/8/8/8/8 w - - 0 1');
  const mv = new Chess(c.fen()).move('Qb7');
  assert.ok(moveMatches(c, mv, '#'));
  assert.ok(moveMatches(c, mv, 'Qb7#'));
  assert.ok(moveMatches(c, mv, ['Qa7', 'Qb7']));
  const quiet = new Chess(c.fen()).move('Qc6+');
  assert.ok(!moveMatches(c, quiet, '#'));
  assert.ok(moveMatches(c, quiet, 'Qc6'));
});

test('Stellung aus Zügen (setup)', () => {
  assert.equal(stepFen({ setup: 'e4 e5' }).split(' ')[0], 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR');
});

test('Urteile aus Tablebase und Engine, Sicht des Spielers', () => {
  // Nach dem Zug des Spielers ist der Gegner am Zug: "loss" für ihn = Gewinn für uns
  assert.equal(verdictFromTb('loss', false), 'win');
  assert.equal(verdictFromTb('win', false), 'loss');
  assert.equal(verdictFromTb('draw', false), 'draw');
  assert.equal(verdictFromTb('blessed-loss', false), 'draw');
  assert.equal(verdictFromTb('win', true), 'win');
  assert.equal(verdictFromTb('unknown', true), null);
  assert.equal(verdictFromEngine({ mate: -3 }, false), 'win');
  assert.equal(verdictFromEngine({ cp: 40 }, false), 'draw');
  assert.equal(verdictFromEngine({ cp: 600 }, true), 'win');
  assert.ok(worsened('win', 'draw'));
  assert.ok(worsened('draw', 'loss'));
  assert.ok(!worsened('win', 'win'));
  assert.ok(!worsened('win', null), 'unbekannt zählt nicht als Fehler');
});

test('Drill-Ziele', () => {
  const mate = new Chess('k7/2Q5/1K6/8/8/8/8/8 w - - 0 1'); const m = mate.move('Qb7');
  assert.ok(goalReached({ goal: 'mate' }, mate, m, 'w', 1, 'win'));
  const pro = new Chess('8/P7/8/8/8/8/k7/7K w - - 0 1'); const p = pro.move('a8=Q');
  assert.ok(goalReached({ goal: 'promote' }, pro, p, 'w', 1, 'win'));
  assert.ok(!goalReached({ goal: 'promote' }, pro, p, 'w', 1, 'draw'));
  const qk = new Chess('8/8/8/8/8/8/1k6/Q6K b - - 0 1');
  assert.ok(goalReached({ goal: 'win' }, qk, null, 'w', 5, 'win'));
  const dr = new Chess('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1');
  assert.ok(goalReached({ goal: 'draw', moves: 3 }, dr, null, 'b', 3, 'draw'));
  assert.ok(!goalReached({ goal: 'draw', moves: 3 }, dr, null, 'b', 2, 'draw'));
  const stale = new Chess('k7/2Q5/8/8/8/8/8/4K3 b - - 0 1');
  assert.match(goalFailed({ goal: 'mate' }, stale, 'w', 3), /Patt/);
  assert.match(goalFailed({ goal: 'mate', max: 10 }, new Chess('8/8/8/3k4/8/8/8/4K2Q b - - 0 1'), 'w', 10), /10 Zügen/);
  assert.equal(goalFailed({ goal: 'draw' }, stale, 'b', 3), null);
});

test('Genug Material zum Matt', () => {
  assert.ok(trivialWin('8/8/8/8/8/8/1k6/Q6K b - - 0 1', 'w'));
  assert.ok(trivialWin('8/8/8/8/8/8/1k6/BN5K b - - 0 1', 'w'));
  assert.ok(!trivialWin('8/8/8/8/8/8/1k6/N6K b - - 0 1', 'w'));
  assert.ok(!trivialWin('8/8/8/8/8/8/1kp5/Q6K b - - 0 1', 'w'), 'Gegner hat noch einen Bauern');
});

test('Sterne', () => {
  assert.equal(stars({}), 3);
  assert.equal(stars({ mistakes: 1 }), 2);
  assert.equal(stars({ mistakes: 2, hints: 1 }), 1);
  assert.equal(stars({ moves: 30, par: 9 }), 2);
});

test('Fortschritt: Abschluss, Freischalten, Empfehlung', () => {
  const C = { chapters: [{ kind: 'endgame', lessons: ['a', 'b'] }, { kind: 'strategy', lessons: ['c'] }] };
  const P = emptyProgress();
  assert.ok(unlocked(C, P, 'a'));
  assert.ok(!unlocked(C, P, 'b'));
  assert.ok(unlocked(C, P, 'c'), 'erste Lektion jedes Kapitels ist offen');
  assert.equal(recommend(C, P, null).id, 'a');
  assert.equal(recommend(C, P, { phases: { end: 0.05 } }).id, 'c', 'wenig Endspielfehler → Strategie zuerst');
  assert.match(recommend(C, P, { phases: { end: 0.4 } }).why, /40 %/);
  const g = completeLesson(P, 'a', 2);
  assert.equal(g, 40);
  assert.equal(completeLesson(P, 'a', 1), 0, 'schlechteres Ergebnis bringt nichts');
  assert.equal(completeLesson(P, 'a', 3), 10);
  assert.equal(P.done.a.stars, 3);
  assert.ok(unlocked(C, P, 'b'));
  P.steps.b = 2;
  assert.equal(recommend(C, P, null).id, 'b');
  assert.deepEqual(courseStats(C, P), { total: 3, done: 1, stars: 3, maxStars: 9 });
});
