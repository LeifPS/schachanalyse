import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/app/studies/model.js';
import { mergeValue } from '../src/sync-merge.js';

const PGN = `[Event "Test"]\n[White "A"]\n[Black "B"]\n\n{ Start [%cal Ge2e4,Rd7d5] [%csl Ye4] } 1. e4 e5 $1 { gut } (1... c5 { Sizilianisch } 2. Nf3 (2. c3) d6) 2. Nf3 Nc6 3. Bb5!? a6 *`;

test('PGN mit Varianten, Kommentaren, Zeichen und Pfeilen einlesen und zurückschreiben', () => {
  const ch = M.chapterFromPgn(PGN);
  assert.equal(ch.name, 'A – B');
  assert.equal(M.countMoves(ch.root), 10);
  assert.equal(ch.root.comment, 'Start');
  assert.deepEqual(ch.root.shapes, [{ orig: 'e2', dest: 'e4', brush: 'green' }, { orig: 'd7', dest: 'd5', brush: 'red' }, { orig: 'e4', brush: 'yellow' }]);
  const e5 = M.nodeAt(ch.root, [0, 0]);
  assert.equal(e5.san, 'e5'); assert.equal(e5.nag, 1); assert.equal(e5.comment, 'gut');
  const c5 = M.nodeAt(ch.root, [0, 1]);
  assert.equal(c5.san, 'c5'); assert.equal(c5.children.length, 2);
  assert.equal(M.nodeAt(ch.root, [0, 1, 1]).san, 'c3');
  assert.equal(M.nodeAt(ch.root, [0, 0, 0, 0, 0]).nag, 5);
  const out = M.chapterPgn(ch);
  assert.match(out, /1\. e4 e5 \$1 \{ gut \} \(1\.\.\. c5 \{ Sizilianisch \} 2\. Nf3 \(2\. c3\) 2\.\.\. d6\) 2\. Nf3/);
  assert.equal(M.chapterPgn(M.chapterFromPgn(out)), out);
});

test('Zugbaum: spielen, Varianten, Hauptlinie, löschen', () => {
  const ch = M.newChapter('x');
  let p = M.play(ch.root, [], 'e2e4');
  assert.deepEqual(p, [0]);
  assert.deepEqual(M.play(ch.root, [], 'e2e4'), [0]); // vorhandener Zug
  const d4 = M.play(ch.root, [], 'd2d4');
  assert.deepEqual(d4, [1]);
  p = M.play(ch.root, d4, 'd7d5');
  assert.equal(M.nodeAt(ch.root, p).san, 'd5');
  assert.equal(M.play(ch.root, [], 'e2e5'), null);
  const np = M.promote(ch.root, p);
  assert.deepEqual(np, [0, 0]);
  assert.equal(ch.root.children[0].san, 'd4');
  assert.deepEqual(M.mainlineEnd(ch.root, []), [0, 0]);
  assert.deepEqual(M.remove(ch.root, [1]), []);
  assert.equal(ch.root.children.length, 1);
  // Umwandlung
  const pr = M.newChapter('p', '8/P7/8/8/8/8/8/k6K w - - 0 1');
  assert.equal(M.nodeAt(pr.root, M.play(pr.root, [], 'a7a8q')).san, 'a8=Q+');
  assert.throws(() => M.newChapter('bad', 'kaputt'));
});

test('Mehrere Partien als Kapitel, FEN-Kapitel, Studie exportieren', () => {
  const file = `${PGN}\n\n[Event "Zwei"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/k7/7K w - - 0 1"]\n\n1. Kg2 *`;
  const chs = M.chaptersFromPgnFile(file);
  assert.equal(chs.length, 2);
  assert.equal(chs[1].root.fen, '8/8/8/8/8/8/k7/7K w - - 0 1');
  const s = M.newStudy('S'); s.chapters = chs;
  const pgn = M.studyPgn(s);
  assert.match(pgn, /\[FEN "8\/8\/8\/8\/8\/8\/k7\/7K w - - 0 1"\]/);
  assert.equal((pgn.match(/\[Event /g) || []).length, 2);
});

test('Studien werden zwischen Geräten vereinigt', () => {
  const a = [{ id: 'x', updated: 1, name: 'alt' }, { id: 'y', updated: 5 }];
  const b = [{ id: 'x', updated: 3, name: 'neu' }, { id: 'z', updated: 2 }];
  const m = mergeValue('ls:studies', a, b);
  assert.equal(m.length, 3);
  assert.equal(m.find(s => s.id === 'x').name, 'neu');
});
