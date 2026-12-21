import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyRep, normalizeRep, addLine, addMove, removeMove, setMain, mainMove, lines, pathTo, stats, START, step,
  parsePgn, importPgn, exportPgn, suggestFromGames, positionStats, checkGame, deviationReport,
  improverCandidates, planSession, grade, dueCount, mastery, pickReply, cardKey, posKey, setNote,
} from '../src/app/repertoire/model.js';

const g = (color, line, res = 'win', id) => ({ id: id || Math.random().toString(36).slice(2), color, sans: line.split(' '), res, end: 1 });

test('Linien aufnehmen, Zugumstellungen landen in derselben Stellung', () => {
  const r = emptyRep();
  assert.equal(addLine(r, 'w', 'e4 e5 Nf3 Nc6 Bb5'.split(' ')), 5);
  assert.equal(addLine(r, 'w', 'e4 e5 Nf3 Nc6 Bb5'.split(' ')), 0);
  // 1. Nf3 Nc6 2. e4 e5 erreicht dieselbe Stellung wie 1. e4 e5 2. Nf3 Nc6
  addLine(r, 'w', 'Nf3 Nc6 e4 e5'.split(' '));
  const a = step(step(step(step(START, 'e4').to, 'e5').to, 'Nf3').to, 'Nc6').to;
  assert.equal(mainMove(r, 'w', a).san, 'Bb5');
  const ls = lines(r, 'w');
  assert.equal(ls.length, 2);
  assert.deepEqual(ls[1].sans, ['Nf3', 'Nc6', 'e4', 'e5', 'Bb5']);
});

test('Hauptzug setzen und Zug mit allem danach entfernen', () => {
  const r = emptyRep();
  addLine(r, 'w', 'e4 e5 Nf3'.split(' '));
  addLine(r, 'w', 'e4 e5 Bc4 Nf6'.split(' '));
  const k = step(step(START, 'e4').to, 'e5').to;
  assert.equal(mainMove(r, 'w', k).san, 'Nf3');
  setMain(r, 'w', k, 'Bc4');
  assert.equal(mainMove(r, 'w', k).san, 'Bc4');
  removeMove(r, 'w', k, 'Bc4');
  assert.equal(mainMove(r, 'w', k).san, 'Nf3');
  assert.equal(stats(r, 'w').positions, 3);
  assert.deepEqual(pathTo(r, 'w', k), ['e4', 'e5']);
  assert.equal(addMove(r, 'w', k, 'Ke3'), null);
});

test('PGN mit verschachtelten Varianten, Kommentaren und NAGs', () => {
  const pgn = `[Event "Test"]
[White "?"]

1. e4 {Mein Lieblingszug} e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6 3. d4) 2. Nf3! Nc6 $1 3. Bb5 a6 (3... Nf6 4. O-O) 4. Ba4 *

[Event "Zweite"]

1. d4 d5 2. c4 *`;
  const p = parsePgn(pgn);
  assert.equal(p.games, 2);
  assert.equal(p.errors, 0);
  const r = emptyRep();
  const res = importPgn(r, 'w', pgn);
  assert.ok(res.added > 10);
  const ls = lines(r, 'w').map(l => l.sans.join(' '));
  assert.ok(ls.includes('e4 c5 Nf3 d6 d4'));
  assert.ok(ls.includes('e4 c5 c3 d5'));
  assert.ok(ls.includes('e4 e5 Nf3 Nc6 Bb5 Nf6 O-O'));
  assert.ok(ls.includes('e4 e5 Nf3 Nc6 Bb5 a6 Ba4'));
  assert.ok(ls.includes('d4 d5 c4'));
  assert.equal(r.w.notes[step(START, 'e4').to], 'Mein Lieblingszug');
  // Hauptzug bleibt e4 (zuerst gesehen)
  assert.equal(mainMove(r, 'w', START).san, 'e4');
});

test('PGN-Export lässt sich wieder einlesen (gleiche Linien)', () => {
  const r = emptyRep();
  addLine(r, 'b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6'.split(' '));
  addLine(r, 'b', 'e4 c5 c3 Nf6 e5 Nd5'.split(' '));
  addLine(r, 'b', 'd4 Nf6 c4 e6'.split(' '));
  setNote(r, 'b', step(START, 'd4').to, 'gegen d4 {Nimzo}');
  const pgn = exportPgn(r, 'b');
  const r2 = emptyRep();
  importPgn(r2, 'b', pgn);
  const a = lines(r, 'b').map(l => l.sans.join(' ')).sort();
  const b = lines(r2, 'b').map(l => l.sans.join(' ')).sort();
  assert.deepEqual(b, a);
  assert.equal(r2.b.notes[step(START, 'd4').to], 'gegen d4 Nimzo');
});

test('Abweichungen: eigener anderer Zug und unvorbereitete Gegnerzüge', () => {
  const r = emptyRep();
  addLine(r, 'w', 'e4 e5 Nf3 Nc6 Bb5'.split(' '));
  addLine(r, 'w', 'e4 c5 Nf3'.split(' '));
  const games = [
    g('white', 'e4 e5 Nf3 Nc6 Bc4 Bc5', 'loss'),
    g('white', 'e4 e5 Nf3 Nc6 Bc4 Nf6', 'draw'),
    g('white', 'e4 e6 d4 d5', 'loss'),
    g('white', 'e4 e5 Nf3 Nc6 Bb5 a6', 'win'),
    g('black', 'e4 e5 Nf3', 'win'),
  ];
  assert.equal(checkGame(r, 'w', games[0].sans).status, 'deviated');
  assert.equal(checkGame(r, 'w', games[2].sans).status, 'novelty');
  assert.equal(checkGame(r, 'w', games[3].sans).status, 'end');
  const rep = deviationReport(r, 'w', games);
  assert.equal(rep.games, 4);
  assert.equal(rep.deviated.length, 1);
  assert.equal(rep.deviated[0].played, 'Bc4');
  assert.equal(rep.deviated[0].expected, 'Bb5');
  assert.equal(rep.deviated[0].n, 2);
  assert.equal(rep.deviated[0].score, 0.25);
  assert.equal(rep.deviated[0].label, '3.');
  assert.equal(rep.novelty[0].played, 'e6');
  assert.equal(rep.novelty[0].label, '1…');
  assert.equal(rep.inRep, 0.25);
  assert.equal(deviationReport(emptyRep(), 'w', games).empty, true);
});

test('Repertoire-Vorschlag aus eigenen Partien', () => {
  const games = [
    g('white', 'e4 e5 Nf3 Nc6 Bb5'), g('white', 'e4 e5 Nf3 Nc6 Bb5'), g('white', 'e4 e5 Nf3 Nc6 Bc4'),
    g('white', 'e4 c5 Nf3 d6'), g('white', 'e4 c5 Nf3 e6'), g('white', 'd4 d5'),
  ];
  const r = suggestFromGames(games, 'w', { minGames: 2 });
  assert.equal(mainMove(r, 'w', START).san, 'e4');
  const ls = lines(r, 'w').map(l => l.sans.join(' '));
  assert.ok(ls.includes('e4 e5 Nf3 Nc6 Bb5'));
  assert.ok(ls.includes('e4 c5 Nf3'));
  assert.ok(!ls.some(l => l.startsWith('d4')));
});

test('Verbesserer findet bessere Züge laut Explorer und schlechte eigene Ergebnisse', () => {
  const games = [
    g('white', 'e4 e5 Bc4', 'loss'), g('white', 'e4 e5 Bc4', 'loss'), g('white', 'e4 e5 Bc4', 'draw'),
    g('white', 'e4 c5 Nf3', 'win'), g('white', 'e4 c5 Nf3', 'win'),
  ];
  const tree = positionStats(games, 'w');
  const k = step(step(START, 'e4').to, 'e5').to;
  const book = key => key === k ? { total: 1000, moves: [
    { san: 'Nf3', uci: 'g1f3', games: 700, white: 380, draws: 60, black: 260 },
    { san: 'Bc4', uci: 'f1c4', games: 300, white: 130, draws: 20, black: 150 },
  ] } : null;
  const c = improverCandidates(tree, 'w', book);
  assert.equal(c.length, 1);
  assert.equal(c[0].played, 'Bc4');
  assert.equal(c[0].best.san, 'Nf3');
  assert.ok(c[0].gap > 0.05);
  assert.deepEqual(tree.get(k).path, ['e4', 'e5']);
  // Ohne Explorer: nur eigene schlechte Ergebnisse
  const c2 = improverCandidates(tree, 'w', () => null);
  assert.equal(c2[0].reason, 'results');
});

test('Wiederholung: neue und fällige Linien, Bewertung, Fälligkeit', () => {
  const r = emptyRep();
  addLine(r, 'w', 'e4 e5 Nf3 Nc6 Bb5'.split(' '));
  addLine(r, 'w', 'e4 c5 Nf3 d6 d4'.split(' '));
  const cards = {};
  let plan = planSession(r, 'w', cards, { now: 0 });
  assert.equal(plan.dueCount, 0);
  assert.equal(plan.fresh.length, 2);
  for (const k of plan.fresh[0].cards) grade(cards, k, true, 0);
  plan = planSession(r, 'w', cards, { now: 0 });
  assert.equal(plan.fresh.length, 1);
  plan = planSession(r, 'w', cards, { now: 10 * 86400000 });
  assert.equal(plan.dueCount, 2);
  assert.equal(dueCount(r, cards, 10 * 86400000), 3);
  const k = cardKey('w', START);
  grade(cards, k, false, 0);
  assert.equal(cards[k].box, 0);
  assert.equal(mastery(r, 'w', cards).learned, 3);
});

test('Gegnerzug: nur Repertoire oder wie echte Gegner', () => {
  const r = emptyRep();
  addLine(r, 'w', 'e4 e5'.split(' '));
  addLine(r, 'w', 'e4 c5'.split(' '));
  const k = step(START, 'e4').to;
  const book = { moves: [{ san: 'c5', games: 900 }, { san: 'e6', games: 50 }, { san: 'e5', games: 50 }] };
  assert.equal(pickReply(r, 'w', k, book, { rnd: 0.5 }), 'c5');
  assert.equal(pickReply(r, 'w', k, book, { rnd: 0.02 }), 'e5');
  assert.equal(pickReply(r, 'w', k, book, { repOnly: false, rnd: 0.92 }), 'e6');
  assert.equal(pickReply(r, 'w', k, null, { rnd: 0.1 }), 'e5');
  assert.equal(pickReply(emptyRep(), 'w', k, null), null);
});

test('Kaputte gespeicherte Daten werden aufgefangen', () => {
  const r = normalizeRep({ w: { pos: { x: null, [START]: { e4: { uci: 'e2e4', to: posKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1') } } } }, b: 5 });
  assert.equal(mainMove(r, 'w', START).san, 'e4');
  assert.deepEqual(r.b.pos, {});
  assert.deepEqual(normalizeRep(null), emptyRep());
});
