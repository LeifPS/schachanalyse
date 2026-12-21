// Tests für die Trainer aus eigenen Partien (reine Logik): node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { makePlies } from './helpers.js';
import { exercisesFromGame, myWins, timeLimit, play, sanOf, KINDS, TRAINERS, shuffle, seed } from '../src/app/trainers/extract.js';
import {
  grade, pickSession, pickMix, moveStep, judgePlayout, record, trainerScore, rates, recommend, streak, isSafe, GAPS, DAY,
} from '../src/app/trainers/logic.js';

// Italienisch, 30 Halbzüge, Weiß = ich
const SANS = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O', 'Re1', 'a6', 'Bb3', 'Ba7',
  'h3', 'h6', 'Nbd2', 'Re8', 'Nf1', 'Be6', 'Bc2', 'd5', 'Ng3', 'dxe4', 'dxe4', 'Qe7', 'Nh4', 'Rad8'];
const plies = makePlies(SANS);
const game = { plies };
const rec = { id: 'g1', side: 'white', white: 'ich', black: 'rival', date: '2026.12.01', result: '0-1', tags: [] };

// Bewertung je Stellung aus Sicht der Seite am Zug. `white(i)` liefert die Bewertung aus Sicht von Weiß.
function evalsFrom(white, extra = {}) {
  const out = [];
  for (let i = 0; i <= plies.length; i++) {
    const stmWhite = i % 2 === 0;
    const w = white(i);
    const cp = stmWhite ? w : -w;
    const next = plies[i]?.uci || 'a2a3';
    out.push(extra[i] || { lines: [{ pv: [next], cp, depth: 18 }] });
  }
  return out;
}

test('Gewinnchancen aus meiner Sicht', () => {
  const ev = evalsFrom(i => (i >= 10 ? 300 : 0));
  const W = myWins(game, ev, 'white');
  assert.equal(W.length, plies.length + 1);
  assert.ok(Math.abs(W[0] - 0.5) < 1e-9);
  assert.ok(W[12] > 0.7 && W[13] > 0.7, 'Vorteil gilt für beide Seiten am Zug aus meiner Sicht');
  const Wb = myWins(game, ev, 'black');
  assert.ok(Wb[12] < 0.3);
});

test('Vorteil verwerten: ein Abschnitt je Vorteilsphase, verspielte zuerst', () => {
  // Weiß steht ab Halbzug 16 klar besser, verspielt es ab 24
  const ev = evalsFrom(i => (i >= 16 && i < 24 ? 350 : i >= 24 ? -200 : 20));
  const ex = exercisesFromGame(rec, game, ev);
  const adv = ex.filter(e => e.type === 'advantage');
  assert.equal(adv.length, 1);
  assert.equal(adv[0].i, 16);
  assert.equal(adv[0].fen, plies[16].fen);
  assert.equal(adv[0].cp, 350);
  assert.ok(adv[0].slipped > 0.3, 'Vorteil wurde verspielt');
  assert.equal(adv[0].id, 'advantage:g1:16');
  assert.equal(adv[0].gameMove, plies[16].san);
  // keine Verteidigung bei -200, weil das erst ab Ply 24 gilt? Doch: -200 liegt im Fenster
  const def = ex.filter(e => e.type === 'defense');
  assert.equal(def.length, 1);
  assert.equal(def[0].i, 24);
});

test('Kein Vorteils-Training in der Eröffnung oder bei Matt', () => {
  const ev = evalsFrom(i => (i < 14 ? 400 : 0));
  assert.equal(exercisesFromGame(rec, game, ev).filter(e => e.type === 'advantage').length, 0);
  const mate = evalsFrom(() => 0, Object.fromEntries([16, 18, 20].map(i => [i, { lines: [{ pv: [plies[i].uci], mate: 3 }] }])));
  assert.equal(exercisesFromGame(rec, game, mate).filter(e => e.type === 'advantage').length, 0);
});

test('Schwarz: nur eigene Züge', () => {
  const ev = evalsFrom(i => (i >= 15 ? -300 : 0)); // Schwarz steht besser
  const ex = exercisesFromGame({ ...rec, side: 'black' }, game, ev);
  const adv = ex.filter(e => e.type === 'advantage');
  assert.ok(adv.length >= 1);
  for (const e of adv) assert.equal(e.i % 2, 1);
  assert.equal(adv[0].color, 'black');
  assert.equal(adv[0].opp, 'ich');
});

// Ein echter Patzer: nach 1.e4 e5 2.Nf3 Nc6 3.Bc4 Nd4? 4.Nxe5? Qg5! - hier konstruiert als Tag
const PL = makePlies(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5', 'Nxf7', 'Qxg2', 'Rf1', 'Qxe4', 'Be2', 'Nf3#']);
const g2 = { plies: PL };
const blunderTag = (extra = {}) => ({
  i: 6, move: 'Nxe5', color: 'white', cls: 'F', motif: 'haengend', phase: 'open', loss: 0.3, spent: 1, left: 8,
  flags: ['hastig', 'zeitnot'], fen: PL[6].fen, uci: PL[6].uci, best: 'f3d4', alt: 'b1c3', bestPv: ['f3d4', 'e5d4'],
  refut: ['d8g5', 'e5f7', 'g5g2'], wb: 0.62, wa: 0.32, ...extra,
});

test('Patzer-Verhinderer: Strafe und sichere Stellung', () => {
  const ex = exercisesFromGame({ ...rec, tags: [blunderTag()] }, g2, null);
  const b = ex.find(e => e.type === 'blunder');
  assert.ok(b);
  assert.equal(b.fenAfter, PL[6].fenAfter);
  assert.equal(b.punish, 'd8g5');
  assert.equal(sanOf(b.fenAfter, b.punish), 'Qg5');
  assert.equal(b.wb, 0.62);
  // Verpasste Chancen sind keine zugelassenen Patzer
  const missed = exercisesFromGame({ ...rec, tags: [blunderTag({ motif: 'figur_verpasst' })] }, g2, null);
  assert.equal(missed.filter(e => e.type === 'blunder').length, 0);
  // Tag aus anderer Partie (FEN passt nicht) wird ignoriert
  const wrong = exercisesFromGame({ ...rec, tags: [blunderTag({ fen: plies[6].fen })] }, g2, null);
  assert.equal(wrong.length, 0);
});

test('Intuition: gespielter Fehler zwischen guten Zügen', () => {
  const evals = [];
  evals[6] = { lines: [{ pv: ['f3d4'], cp: 50 }, { pv: ['b1c3'], cp: 40 }, { pv: ['e1g1'], cp: 30 }] };
  const ex = exercisesFromGame({ ...rec, tags: [blunderTag()] }, g2, evals);
  const it = ex.find(e => e.type === 'intuition');
  assert.ok(it);
  assert.equal(it.options.length, 4);
  assert.ok(it.options.includes(PL[6].uci));
  for (const u of it.options) assert.ok(play(PL[6].fen, u), `legal: ${u}`);
  // Reihenfolge ist je Aufgabe fest
  const again = exercisesFromGame({ ...rec, tags: [blunderTag()] }, g2, evals).find(e => e.type === 'intuition');
  assert.deepEqual(again.options, it.options);
  // Zu wenig gute Alternativen: keine Intuitions-Aufgabe
  const thin = [];
  thin[6] = { lines: [{ pv: ['f3d4'], cp: 50 }, { pv: ['b1c3'], cp: -300 }] };
  assert.equal(exercisesFromGame({ ...rec, tags: [blunderTag({ loss: 0.15 })] }, g2, thin).filter(e => e.type === 'intuition').length, 0);
});

test('Zeit-Trainer: Zeitnot und hastige Züge', () => {
  const ex = exercisesFromGame({ ...rec, tags: [blunderTag()] }, g2, null);
  const t = ex.find(e => e.type === 'time');
  assert.equal(t.mode, 'zeitnot');
  assert.equal(t.limit, 12);
  assert.equal(t.think, 0);
  const h = exercisesFromGame({ ...rec, tags: [blunderTag({ flags: ['hastig'] })] }, g2, null).find(e => e.type === 'time');
  assert.equal(h.mode, 'hastig');
  assert.equal(h.think, 5);
  assert.equal(timeLimit({ flags: ['zeitnot'], left: 1 }), 6);
  assert.equal(timeLimit({ flags: ['zeitnot'], left: 60 }), 20);
  assert.equal(exercisesFromGame({ ...rec, tags: [blunderTag({ flags: [] })] }, g2, null).filter(e => e.type === 'time').length, 0);
});

test('Trainer-Beschreibungen vollständig', () => {
  for (const k of [...KINDS, 'mix']) { assert.ok(TRAINERS[k].name); assert.ok(TRAINERS[k].goal); }
  const a = shuffle([1, 2, 3, 4, 5], seed('x')), b = shuffle([1, 2, 3, 4, 5], seed('x'));
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort(), [1, 2, 3, 4, 5]);
});

// ---------- Logik ----------
const NOW = Date.UTC(2026, 11, 21, 12);

test('Wiederholung: richtig → länger warten, falsch → morgen', () => {
  let c = grade(null, true, true, NOW);
  assert.equal(c.box, 1); assert.equal(c.due, NOW + GAPS[1]);
  c = grade(c, true, true, NOW);
  assert.equal(c.box, 2);
  const w = grade(c, false, true, NOW);
  assert.equal(w.box, 0); assert.ok(w.due > NOW && w.due <= NOW + DAY);
  const half = grade(c, true, false, NOW);
  assert.equal(half.box, 0, 'mit zweitem Versuch zählt es nicht als sicher');
  assert.equal(half.ok, c.ok + 1);
});

test('Runde: fällig zuerst, Falsches vor Neuem, keine doppelten Stellungen', () => {
  const ex = (id, prio, fen = id, gid = id) => ({ id, prio, fen, gid });
  const list = [ex('a', 0.9), ex('b', 0.5), ex('c', 0.3), ex('d', 0.8, 'a'), ex('e', 0.7), ex('f', 0.2, 'f', 'a'), ex('g', 0.1, 'g', 'a')];
  const cards = { b: { box: 0, seen: 1, due: NOW - 1 }, e: { box: 2, seen: 3, due: NOW + DAY } };
  const s = pickSession(list, cards, 10, NOW);
  assert.equal(s[0].id, 'b', 'zuletzt falsch kommt zuerst');
  assert.ok(!s.find(e => e.id === 'e'), 'nicht fällig');
  assert.ok(!s.find(e => e.id === 'd'), 'gleiche Stellung wie a');
  assert.equal(s.filter(e => e.gid === 'a').length, 2, 'höchstens zwei aus einer Partie');
  assert.ok(pickSession(list, cards, 10, NOW, { any: true }).find(e => e.id === 'e'));
  assert.equal(pickSession(list, cards, 2, NOW).length, 2);
});

test('360-Mix: schwächere Trainer bekommen mehr Aufgaben', () => {
  const mk = (type, n) => Array.from({ length: n }, (_, k) => ({ id: `${type}${k}`, type, prio: 1 - k / 100, fen: `${type}${k}`, gid: `${type}${k}` }));
  const by = { advantage: mk('advantage', 10), defense: mk('defense', 10), blunder: mk('blunder', 10), intuition: mk('intuition', 10), time: mk('time', 10) };
  const q = pickMix(by, {}, { advantage: 0.1, defense: 0.9, blunder: 0.5, intuition: 0.5, time: 0.5 }, 10, NOW, seed('m'));
  assert.equal(q.length, 10);
  const n = t => q.filter(e => e.type === t).length;
  assert.ok(n('advantage') > n('defense'));
  assert.equal(new Set(q.map(e => e.id)).size, 10);
  // Nur ein Trainer vorhanden: trotzdem volle Runde
  const one = pickMix({ blunder: mk('blunder', 20) }, {}, {}, 10, NOW);
  assert.equal(one.length, 10);
  assert.deepEqual(pickMix({}, {}, {}), []);
});

test('Ausspielen: Zugbewertung und Ergebnis', () => {
  const s = moveStep({ cp: 300 }, { cp: -300 }); // Stellung gehalten
  assert.equal(s.loss, 0);
  assert.ok(s.acc > 99);
  const bad = moveStep({ cp: 300 }, { cp: 100 }); // nach meinem Zug steht der Gegner besser
  assert.ok(bad.loss > 0.3);
  assert.ok(bad.acc < 30);
  assert.equal(judgePlayout('advantage', 0.75, 0.74).ok, true);
  assert.equal(judgePlayout('advantage', 0.75, 0.55).ok, false);
  assert.equal(judgePlayout('advantage', 0.95, 0.80).ok, true, 'ab 85 % reicht es, klar vorne zu bleiben');
  assert.equal(judgePlayout('advantage', 0.8, 0.5, { end: 'draw' }).ok, false);
  assert.equal(judgePlayout('advantage', 0.8, 1, { end: 'mate_win' }).ok, true);
  assert.equal(judgePlayout('defense', 0.2, 0.15).ok, true);
  assert.equal(judgePlayout('defense', 0.2, 0.05).ok, false);
  assert.equal(judgePlayout('defense', 0.2, 0.5, { end: 'draw' }).ok, true);
  assert.equal(judgePlayout('defense', 0.2, 0, { end: 'mate_loss' }).ok, false);
  const j = judgePlayout('advantage', 0.8, 0.8, { steps: [{ acc: 90, loss: 0.01 }, { acc: 70, loss: 0.08 }] });
  assert.equal(j.acc, 80); assert.equal(j.worst, 0.08);
  assert.ok(isSafe(0.04)); assert.ok(!isSafe(0.08));
});

test('Trainer-Wertung, Trend, Empfehlung und Serie', () => {
  let h = {};
  assert.equal(trainerScore(h.blunder).score, null);
  for (let k = 0; k < 30; k++) h = record(h, 'blunder', k % 3 !== 0, NOW - (40 - k) * 1000);
  const s = trainerScore(h.blunder);
  assert.equal(s.n, 30);
  assert.ok(s.score > 55 && s.score < 75);
  for (let k = 0; k < 30; k++) h = record(h, 'blunder', true, NOW);
  assert.ok(trainerScore(h.blunder).trend > 10);
  const r = rates(h);
  assert.equal(r.advantage, null);
  assert.equal(recommend({ blunder: 5, advantage: 3, defense: 0 }, h), 'advantage', 'noch nie geübt geht vor');
  assert.equal(recommend({ blunder: 5 }, h), 'blunder');
  assert.equal(recommend({}, h), null);
  // Serie: heute und gestern
  const hs = { time: [[NOW, 1], [NOW - DAY, 0], [NOW - 3 * DAY, 1]] };
  assert.equal(streak(hs, NOW), 2);
  assert.equal(streak({}, NOW), 0);
  assert.equal(record({}, 'x', true).x.length, 1);
  let big = {};
  for (let k = 0; k < 250; k++) big = record(big, 'time', true, k);
  assert.equal(big.time.length, 200);
});

test('Hilfen: play und sanOf', () => {
  const start = new Chess().fen();
  assert.equal(sanOf(start, 'g1f3'), 'Nf3');
  assert.equal(play(start, 'e2e5'), null);
  assert.equal(sanOf(start, 'e2e5'), null);
});
