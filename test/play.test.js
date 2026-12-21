// Spielen gegen Bots: Maia-Netz, Kodierung, Zugwahl, Partie-Logik
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import { parseNet, forward } from '../src/app/play/maia-net.js';
import { encodePlanes, moveIndex, movesWithPolicy } from '../src/app/play/encode.js';
import { BOTS, botForElo, pickHumanMove, rng, thinkTime, performance, adaptElo, nextBot, netFor } from '../src/app/play/bots.js';
import { bookMove, bookNode } from '../src/app/play/book.js';
import { Match, START_FEN, validFen } from '../src/app/play/match.js';

const load = lvl => { const b = fs.readFileSync(`public/maia/maia-${lvl}.bin`); return parseNet(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
const predict = (net, sans) => {
  const c = new Chess(); const h = [c.fen()];
  for (const s of sans) { c.move(s); h.push(c.fen()); }
  const out = forward(net, encodePlanes(h));
  return { moves: movesWithPolicy(c.fen(), out.policy), wdl: out.wdl };
};

test('Zug-Index stimmt mit der lc0-Tabelle überein (Stichproben)', () => {
  // Werte aus lc0 policy_map.h: Kanal*64+Feld
  assert.equal(moveIndex('a1a2', false), 0 * 64 + 0); // N, 1 Schritt
  assert.equal(moveIndex('e2e4', false), 1 * 64 + 12); // N, 2 Schritte
  assert.equal(moveIndex('g1f3', false), (56 + 7) * 64 + 6); // Springer NW
  assert.equal(moveIndex('e7e8q', false), (64 + 1 * 3 + 2) * 64 + 52);
  assert.equal(moveIndex('e7e8n', false), 0 * 64 + 52); // Springer-Umwandlung = normaler Zug
  assert.equal(moveIndex('e7e5', true), moveIndex('e2e4', false)); // gespiegelt
});

test('Eingabe-Ebenen: Grundstellung', () => {
  const p = encodePlanes([START_FEN]);
  const sum = i => p.slice(i * 64, i * 64 + 64).reduce((a, b) => a + b, 0);
  assert.equal(sum(0), 8); // eigene Bauern
  assert.equal(sum(5), 1); // eigener König
  assert.equal(p[0 * 64 + 8], 1); // a2
  assert.equal(sum(13), 0); // keine Vorgeschichte
  assert.equal(sum(104), 64); assert.equal(sum(108), 0); assert.equal(sum(111), 64);
});

test('Maia spielt menschliche, plausible Züge', () => {
  const net = load(1500);
  const start = predict(net, []);
  assert.ok(['e4', 'd4'].includes(start.moves[0].san));
  const mate = predict(net, ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']);
  assert.equal(mate.moves[0].san, 'Qxf7#');
  const castle = predict(net, ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'a6', 'Ba4', 'Nf6']);
  assert.equal(castle.moves[0].san, 'O-O');
  const sum = start.moves.reduce((a, m) => a + m.p, 0);
  assert.ok(Math.abs(sum - 1) < 1e-6);
  assert.equal(start.wdl.length, 3);
});

test('stärkere Netze finden Matt öfter', () => {
  const lo = predict(load(1100), ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']).moves[0];
  const hi = predict(load(1900), ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6']).moves[0];
  assert.ok(hi.p > lo.p);
});

test('Bots: Stufen und Zugwahl', () => {
  assert.ok(BOTS.length >= 15);
  assert.equal(netFor(1349), 1300); assert.equal(netFor(800), 1100); assert.equal(netFor(2500), 1900);
  assert.equal(botForElo(700).kind, 'maia'); assert.ok(botForElo(700).blunder > 0);
  assert.equal(botForElo(1500).net, 1500); assert.equal(botForElo(2100).kind, 'hybrid'); assert.equal(botForElo(2600).kind, 'engine');
  const cands = [{ uci: 'a', san: 'e4', logit: 5, p: 0.9 }, { uci: 'b', san: 'd4', logit: 3, p: 0.09 }, { uci: 'c', san: 'h4', logit: -3, p: 0.01 }];
  const r = rng(1);
  const picks = Array.from({ length: 200 }, () => pickHumanMove(cands, { kind: 'maia' }, { random: r }).cand.san);
  assert.ok(!picks.includes('h4')); // unter 2 % wird nicht gespielt
  assert.ok(picks.filter(x => x === 'e4').length > 120);
  const wild = Array.from({ length: 300 }, () => pickHumanMove(cands, { blunder: 0.5 }, { random: r }).reason);
  assert.ok(wild.includes('blunder'));
  assert.ok(thinkTime(cands, { clockMs: 5000, random: r }) <= 700);
});

test('Leistung, adaptiver Gegner, Leiter', () => {
  assert.equal(performance([]), null);
  assert.equal(performance([{ elo: 1500, score: 0.5 }]), 1500);
  assert.ok(performance([{ elo: 1500, score: 1 }]) > 1500);
  assert.equal(adaptElo(1000, 1), 1060); assert.equal(adaptElo(1000, 0), 940);
  assert.equal(nextBot({}).id, BOTS[0].id);
  assert.equal(nextBot({ [BOTS[0].id]: { w: 1 } }).id, BOTS[1].id);
});

test('Eröffnungsbuch aus dem Repertoire-Baum', () => {
  const tree = { san: null, games: 10, children: [{ san: 'e4', games: 8, children: [{ san: 'c5', games: 5, children: [] }, { san: 'e5', games: 3, children: [] }] }, { san: 'd4', games: 1, children: [] }] };
  assert.equal(bookMove(tree, [], { random: () => 0 }), 'e4'); // d4 zu selten
  assert.ok(['c5', 'e5'].includes(bookMove(tree, ['e4'])));
  assert.equal(bookMove(tree, ['e4', 'c5']), null);
  assert.equal(bookNode(tree, ['d5']), null);
});

test('Partie: Matt, Uhr, Zurücknehmen, PGN', () => {
  const m = new Match({ user: 'w' });
  for (const s of ['f3', 'e5', 'g4', 'Qh4#']) m.move(s);
  assert.equal(m.result.result, '0-1'); assert.equal(m.result.reason, 'checkmate'); assert.equal(m.userScore(), 0);
  assert.match(m.pgn({ White: 'Ich', Black: 'Bot' }), /1\. f3 e5 2\. g4 Qh4# 0-1/);
  m.undo(2);
  assert.equal(m.result, null); assert.equal(m.plies.length, 2);
  let t = 0;
  const c = new Match({ user: 'w', tc: { base: 1, inc: 0 }, now: () => t });
  c.startClock(); c.move('e4'); t = 1500;
  assert.ok(c.checkFlag()); assert.equal(c.result.reason, 'time'); assert.equal(c.result.result, '1-0');
  const rep = new Match();
  for (const s of ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']) rep.move(s);
  assert.equal(rep.result.reason, 'repetition');
  const j = Match.fromJSON(JSON.parse(JSON.stringify(new Match({ pre: ['e4', 'e5'], startFen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2' }).toJSON())));
  assert.equal(j.history().length, 3); assert.deepEqual(j.sans(), ['e4', 'e5']); assert.ok(j.fromStart());
  assert.equal(validFen('quatsch'), null);
});
