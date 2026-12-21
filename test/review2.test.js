import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { see, hanging, pins, threats, describeMove, ideaOf, explainMove, positionReport, kingSafety, numbered } from '../src/app/review/why.js';
import { isCritical, keyMoments, retryList, judgeRetry } from '../src/app/review/moments.js';
import { reportCard, takeaways, accAfterRetry, grade } from '../src/app/review/report.js';
import { review } from '../src/app/game.js';
import { makePlies, line, ev } from './helpers.js';

const fenAfter = sans => { const c = new Chess(); sans.forEach(s => c.move(s)); return c.fen(); };

describe('Warum? Regelbasierte Erklärungen', () => {
  test('SEE: ungedeckter Bauer wird gewonnen, gedeckter nicht', () => {
    assert.equal(see('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'd5', 'w'), 1);
    assert.equal(see('4k3/2p5/3p4/4P3/8/8/8/4K3 w - - 0 1', 'd6', 'w'), 0);
  });
  test('Hängende Figur und Drohung nach 3…Nd4', () => {
    const f = fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4']);
    assert.deepEqual(hanging(f, 'b').map(h => h.sq), ['e5']);
    assert.equal(threats(f, 'w')[0].uci, 'f3e5');
  });
  test('Mattdrohung wird erkannt', () => {
    const t = threats('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR b KQkq - 0 1', 'w');
    assert.equal(t[0].kind, 'matt');
    assert.equal(t[0].san, 'Qxf7#');
  });
  test('Gabel und Fesselung in Worten', () => {
    assert.match(describeMove('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7').join(' '), /Gabel/);
    const p = pins('4k3/8/8/8/1b6/8/3N4/4K3 b - - 0 1', 'b');
    assert.equal(p[0].pinned, 'd2'); assert.equal(p[0].behind, 'e1'); assert.ok(p[0].absolute);
    assert.match(describeMove('4k3/8/8/8/8/8/3N4/4K1b1 b - - 0 1', 'g1f2').join(' ') + describeMove('4k3/8/8/2b5/8/8/3N4/4K3 b - - 0 1', 'c5b4').join(' '), /fesselt den Springer auf d2 an den König/);
  });
  test('Matt in einem Zug', () => {
    assert.deepEqual(describeMove('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5Q2/PPPP1PPP/RNB1K1NR w KQkq - 0 1', 'f3f7'), ['Qxf7# setzt matt.']);
  });
  test('Idee einer Variante mit Materialbilanz', () => {
    const f = fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4']);
    assert.match(ideaOf(f, ['f3e5', 'd8g5', 'e5f7', 'g5g2'], 'w'), /^Nach 4\.Nxe5 Qg5 5\.Nxf7 Qxg2 gewinnt Weiß/);
    assert.equal(numbered('8/8/8/8/8/8/8/k6K b - - 0 12', ['Ka2', 'Kg2']), '12…Ka2 13.Kg2');
  });
  test('Erklärung eines Patzers hat Problem und besseren Zug', () => {
    const f = fenAfter(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5']);
    const c = new Chess(f); const m = c.move('Nxf7');
    const ply = { fen: f, uci: 'e5f7', san: m.san, fenAfter: c.fen(), color: 'w' };
    const secs = explainMove(ply, { cls: 'F', best: 'c4f7' }, ['c4f7', 'e8e7'], ['g5g2', 'h1f1', 'g2e4']);
    const titles = secs.map(s => s.title);
    assert.ok(titles.includes('Das Problem'));
    assert.ok(titles.includes('Besser war Bxf7+'));
  });
  test('Stellungsbild und Königssicherheit', () => {
    assert.ok(positionReport(new Chess().fen(), 'w').some(x => x.kind === 'entwicklung'));
    assert.ok(kingSafety('6k1/5ppp/8/8/8/8/8/4K3 w - - 0 1', 'b').shield === 3);
  });
});

describe('Schlüsselmomente und Nochmal versuchen', () => {
  // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#
  const sans = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  const plies = makePlies(sans);
  const game = { plies, startFen: new Chess().fen(), white: { name: 'A' }, black: { name: 'B' }, result: '1-0', headers: {}, meta: {} };
  const evals = [
    ev(line('e2e4', 30), line('d2d4', 25)),
    ev(line('e7e5', -30), line('c7c5', -35)),
    ev(line('b1c3', 30), line('g1f3', 25)),
    ev(line('b8c6', 0), line('g7g6', -10)),
    ev(line('f1c4', 20), line('g1f3', 15)),
    ev(line('g7g6', -20, null, 20, ['h5f3']), line('d8e7', -250)),
    ev(line('h5f7', null, 1), line('c4f7', 200)),
    { terminal: { cp: -10000 }, lines: [], depth: 99 },
  ];
  const rv = review(game, evals, null);
  test('Patzer ist Schlüsselmoment und Wendepunkt', () => {
    const km = keyMoments(game, rv, evals);
    const m = km.find(x => x.i === 5);
    assert.ok(m); assert.equal(m.kind, 'patzer'); assert.ok(m.turned);
  });
  test('Kritisch: nur ein Zug hält', () => {
    assert.ok(isCritical(ev(line('a', 0), line('b', -300))));
    assert.ok(!isCritical(ev(line('a', 0), line('b', -10))));
  });
  test('Nochmal-Liste und Bewertung eines Versuchs', () => {
    const list = retryList(game, rv, 'b');
    assert.deepEqual(list.map(x => x.i), [5]);
    assert.equal(judgeRetry(evals[5], 'g7g6').ok, true);
    assert.equal(judgeRetry(evals[5], 'd8e7').ok, false);
    assert.equal(judgeRetry(evals[5], 'g8f6', { played: 'g8f6' }).same, true);
    assert.equal(judgeRetry(evals[5], 'a7a6').needEngine, true);
    assert.equal(judgeRetry(evals[5], 'a7a6', { afterLines: [{ cp: 25 }] }).ok, true);
  });
  test('Zeugnis, Takeaways und neue Genauigkeit', () => {
    const card = reportCard(game, rv, 'b', []);
    assert.equal(card.areas.length, 7);
    const tk = takeaways(game, rv, 'b', [], card);
    assert.match(tk[0].text, /Wendepunkt war 3…Nf6/);
    const before = rv.summary.b.acc;
    const after = accAfterRetry(game, rv.classes, 'b', new Map([[5, { solved: true, acc: 100 }]]));
    assert.ok(after > before);
    assert.equal(grade(95).cls, 'S'); assert.equal(grade(10).cls, 'F');
  });
});
