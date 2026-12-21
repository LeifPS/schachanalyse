import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  winProb, cpOf, flip, fmtScore, moveAccuracy, gameAccuracy, estimateElo,
  phaseOf, classifyGame, summarize, CLASSES, ORDER,
} from '../src/app/classify.js';
import { makePlies, line, ev } from './helpers.js';

const START = new Chess().fen();

describe('Hilfsfunktionen', () => {
  test('winProb: Ausgeglichen 50 %, Matt 0 oder 1, symmetrisch', () => {
    assert.equal(winProb({ cp: 0 }), 0.5);
    assert.equal(winProb({ mate: 3 }), 1);
    assert.equal(winProb({ mate: -2 }), 0);
    assert.equal(winProb({ mate: 0 }), 0);
    for (const cp of [35, 150, 600]) {
      assert.ok(Math.abs(winProb({ cp }) + winProb({ cp: -cp }) - 1) < 1e-12);
      assert.ok(winProb({ cp }) > 0.5);
    }
    assert.ok(winProb({ cp: 100 }) < winProb({ cp: 300 }));
  });

  test('cpOf begrenzt auf ±1000, Matt zählt als ±1000', () => {
    assert.equal(cpOf({ cp: 42 }), 42);
    assert.equal(cpOf({ cp: 5000 }), 1000);
    assert.equal(cpOf({ cp: -5000 }), -1000);
    assert.equal(cpOf({ mate: 4 }), 1000);
    assert.equal(cpOf({ mate: -1 }), -1000);
  });

  test('flip dreht die Sicht', () => {
    assert.deepEqual(flip({ cp: 120 }), { cp: -120 });
    assert.deepEqual(flip({ mate: 3 }), { mate: -3 });
  });

  test('fmtScore', () => {
    assert.equal(fmtScore(null), '');
    assert.equal(fmtScore({ cp: 34 }), '+0.3');
    assert.equal(fmtScore({ cp: -150 }), '-1.5');
    assert.equal(fmtScore({ cp: 1234 }), '+12');
    assert.equal(fmtScore({ mate: 3 }), 'M3');
    assert.equal(fmtScore({ mate: -2 }), '-M2');
    assert.equal(fmtScore({ mate: 0 }), '#');
  });

  test('moveAccuracy: kein Verlust = 100, sinkt mit dem Verlust, bleibt in 0..100', () => {
    assert.equal(moveAccuracy(60, 60), 100);
    assert.equal(moveAccuracy(40, 70), 100); // Verbesserung zählt nicht negativ
    let prev = 100;
    for (const d of [5, 10, 20, 40, 80]) {
      const a = moveAccuracy(90, 90 - d);
      assert.ok(a < prev && a >= 0 && a <= 100);
      prev = a;
    }
  });

  test('CLASSES und ORDER passen zusammen', () => {
    assert.deepEqual([...ORDER].sort(), Object.keys(CLASSES).sort());
  });
});

describe('classifyGame', () => {
  test('bester Zug ist S, Engine-Bewertung bleibt', () => {
    const plies = makePlies(['e4']);
    const evals = [ev(line('e2e4', 30), line('d2d4', 25)), ev(line('e7e5', -30))];
    const [m] = classifyGame(plies, evals, null);
    assert.equal(m.cls, 'S');
    assert.equal(m.loss, 0);
    assert.equal(m.best, 'e2e4');
  });

  test('Buchzug wird book und zählt 100 %', () => {
    const plies = makePlies(['e4']);
    const key = plies[0].fenAfter.split(' ').slice(0, 3).join(' ');
    const evals = [ev(line('d2d4', 30), line('e2e4', 28)), ev(line('e7e5', -28))];
    const [m] = classifyGame(plies, evals, { [key]: ['B00', 'Königsbauern'] });
    assert.equal(m.cls, 'book');
    assert.equal(m.acc, 100);
    assert.deepEqual(m.book, ['B00', 'Königsbauern']);
  });

  test('nach dem ersten Nicht-Buchzug gibt es kein book mehr', () => {
    const plies = makePlies(['e4', 'e5']);
    const k1 = plies[0].fenAfter.split(' ').slice(0, 3).join(' ');
    // Stellung nach 1...e5 steht nicht im Buch, also auch nicht weiter
    const evals = [ev(line('e2e4', 30)), ev(line('e7e5', -30)), ev(line('g1f3', 30))];
    const res = classifyGame(plies, evals, { [k1]: ['B00', 'x'] });
    assert.equal(res[0].cls, 'book');
    assert.notEqual(res[1].cls, 'book');
  });

  test('Patzer: Gewinnchance bricht ein', () => {
    const plies = makePlies(['e4']);
    // Best wäre d4 (+0.3), e4 verliert laut Folgestellung 8 Bauern
    const evals = [ev(line('d2d4', 30), line('c2c4', 25)), ev(line('d8h4', 800))];
    const [m] = classifyGame(plies, evals, null);
    assert.equal(m.cls, 'F');
    assert.ok(m.loss > 0.25);
    assert.ok(m.cpLoss >= 800);
  });

  test('Grenzen A–D nach verlorener Gewinnchance', () => {
    const cases = [[10, 'A'], [40, 'B'], [90, 'C'], [200, 'D'], [500, 'F']];
    for (const [drop, want] of cases) {
      const plies = makePlies(['e4']);
      const evals = [ev(line('d2d4', 0), line('c2c4', -5)), ev(line('e7e5', drop))];
      assert.equal(classifyGame(plies, evals, null)[0].cls, want, `Verlust ${drop} cp`);
    }
  });

  test('einziger legaler Zug ist immer S', () => {
    // Ungedeckte Dame auf g2 gibt Schach, einziger Zug ist Kxg2
    const fen = '7k/8/8/8/8/8/6q1/7K w - - 0 1';
    const c = new Chess(fen);
    assert.equal(c.moves().length, 1);
    const plies = makePlies([c.moves()[0]], fen);
    const evals = [ev(line('h1g2', 0)), ev(line('h8g7', 0))];
    assert.equal(classifyGame(plies, evals, null)[0].cls, 'S');
  });

  test('ausgelassenes Matt ist mindestens ungenau', () => {
    const plies = makePlies(['e4']);
    // Matt war möglich, gespielter Zug lässt nur +5 übrig: Gewinnchance kaum verändert, aber Matt verpasst
    const evals = [ev(line('d2d4', null, 3), line('c2c4', 2000)), ev(line('e7e5', -2000))];
    const [m] = classifyGame(plies, evals, null);
    assert.ok(['C', 'D', 'F'].includes(m.cls), m.cls);
  });

  test('zugelassenes Matt ist mindestens ein Fehler', () => {
    const plies = makePlies(['e4']);
    const evals = [ev(line('d2d4', 0), line('c2c4', -5)), ev(line('d8h4', null, 2))];
    const [m] = classifyGame(plies, evals, null);
    assert.ok(['D', 'F'].includes(m.cls), m.cls);
  });

  test('Endstellung (terminal) bestimmt die Bewertung des letzten Zuges', () => {
    // Schäfermatt: Qxf7# setzt matt
    const plies = makePlies(['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#']);
    const evals = [
      ev(line('e2e4', 30)), ev(line('e7e5', -30)), ev(line('d1h5', 0)), ev(line('b8c6', 0)),
      ev(line('f1c4', 0)), ev(line('d8e7', 0), line('g8f6', null, -1)), ev(line('h5f7', null, 1)),
      { lines: [], terminal: { mate: 0 } },
    ];
    const res = classifyGame(plies, evals, null);
    assert.equal(res[6].cls, 'S');
    assert.ok(res[6].playedScore.mate === 0); // Gegner ist matt
    // 5...Nf6?? lässt Matt zu
    assert.ok(['D', 'F'].includes(res[5].cls), res[5].cls);
  });

  test('Verpasst: Fehler direkt nach einem Fehler des Gegners', () => {
    const plies = makePlies(['e4', 'f6', 'd4']);
    const evals = [
      ev(line('e2e4', 30), line('d2d4', 28)),
      ev(line('e7e5', -30), line('d7d5', -35)),
      ev(line('d1h5', 600), line('g1f3', 150)), // nach 1...f6?? steht Weiß sehr gut
      ev(line('e7e5', -150)),                    // gespielt d4: nur noch +1.5
    ];
    const res = classifyGame(plies, evals, null);
    assert.ok(['D', 'F'].includes(res[1].cls), `f6 ist ${res[1].cls}`);
    assert.equal(res[2].cls, 'V');
  });

  test('SS: einziger guter Zug mit großem Abstand zum zweitbesten', () => {
    const plies = makePlies(['e4']);
    const evals = [ev(line('e2e4', 50), line('d2d4', -300)), ev(line('e7e5', -50))];
    assert.equal(classifyGame(plies, evals, null)[0].cls, 'SS');
  });
});

describe('Genauigkeit, Elo, Phasen', () => {
  test('gameAccuracy: alles perfekt = 100, schlechter = weniger', () => {
    const plies = [{ color: 'w' }, { color: 'b' }, { color: 'w' }, { color: 'b' }];
    const acc = gameAccuracy([{ acc: 100 }, { acc: 100 }, { acc: 100 }, { acc: 60 }], plies);
    assert.equal(acc.w, 100);
    assert.ok(acc.b < 100 && acc.b > 0);
    assert.deepEqual(gameAccuracy([{ acc: 90 }], [{ color: 'w' }]).b, null);
  });

  test('estimateElo: zu kurze Partie null, Grenzen, auf 10 gerundet', () => {
    assert.equal(estimateElo({ acc: 90, acpl: 20, moves: 7, rating: 1500 }), null);
    assert.equal(estimateElo({ acc: null, acpl: 20, moves: 30, rating: 1500 }), null);
    for (const p of [{ acc: 100, acpl: 0, oppAcc: 100, moves: 99 }, { acc: 0, acpl: 600, oppAcc: 0, moves: 8 }, { acc: 99, acpl: 0, moves: 60, rating: 3400 }]) {
      const e = estimateElo(p);
      assert.ok(e >= 100 && e <= 3200 && e % 10 === 0, String(e));
    }
  });

  test('estimateElo: ohne Wertung realistische Spanne aus der Spielqualität', () => {
    const gm = estimateElo({ acc: 93, acpl: 12, oppAcc: 92, moves: 40 });
    const club = estimateElo({ acc: 78, acpl: 45, oppAcc: 76, moves: 35 });
    const beginner = estimateElo({ acc: 60, acpl: 120, oppAcc: 58, moves: 30 });
    assert.ok(gm > 2000 && gm < 3000, String(gm));
    assert.ok(club > 1200 && club < 1800, String(club));
    assert.ok(beginner > 400 && beginner < 1100, String(beginner));
    assert.ok(gm > club && club > beginner);
    // weniger Bauernverlust bei sonst Gleichem -> höher
    assert.ok(estimateElo({ acc: 80, acpl: 30, oppAcc: 75, moves: 35 }) > estimateElo({ acc: 80, acpl: 60, oppAcc: 75, moves: 35 }));
  });

  test('estimateElo: Wertung ist der Anker, Abweichung höchstens ±350', () => {
    for (const R of [400, 1000, 1600, 2200]) {
      for (const acpl of [0, 20, 60, 150, 400]) {
        const e = estimateElo({ acc: 75, acpl, oppAcc: 75, moves: 35, rating: R });
        assert.ok(Math.abs(e - R) <= 350, `${R} ${acpl} -> ${e}`);
      }
      // typische Partie für die Wertung bleibt nahe an der Wertung
      const typical = estimateElo({ acc: 72, acpl: 65, oppAcc: 72, moves: 35, rating: 1000 });
      assert.ok(Math.abs(typical - 1000) <= 150, String(typical));
    }
    // ohne eigene Wertung dient die des Gegners als Anker
    const viaOpp = estimateElo({ acc: 75, acpl: 50, oppAcc: 75, moves: 35, oppRating: 1500 });
    assert.ok(Math.abs(viaOpp - 1500) <= 350);
  });

  test('summarize: Sieger und Verlierer nicht mehr ±450 durchs Ergebnis', () => {
    const plies = makePlies(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O', 'O-O', 'h3', 'h6', 'Re1', 'a6', 'a4', 'Ba7', 'Nbd2', 'Re8']);
    const classes = plies.map(() => ({ cls: 'A', acc: 85, cpLoss: 30 }));
    const ph = plies.map(() => 'open');
    const win = summarize(plies, classes, null, ph, { w: 600, b: 600 }, '1-0');
    const loss = summarize(plies, classes, null, ph, { w: 600, b: 600 }, '0-1');
    assert.equal(win.w.elo, win.b.elo); // gleich gut gespielt -> gleiche Schätzung
    assert.equal(win.w.elo, loss.w.elo);
    assert.ok(Math.abs(win.w.elo - 600) <= 350);
  });

  test('phaseOf', () => {
    assert.equal(phaseOf(START, 1, false), 'open');
    assert.equal(phaseOf(START, 20, true), 'open');
    assert.equal(phaseOf(START, 20, false), 'mid');
    assert.equal(phaseOf('8/5k2/8/3p4/3P4/8/5K2/8 w - - 0 50', 50, false), 'end');
  });

  test('summarize zählt Klassen je Farbe', () => {
    const plies = makePlies(['e4', 'e5']);
    const classes = [
      { cls: 'S', acc: 100, cpLoss: 0 },
      { cls: 'F', acc: 20, cpLoss: 900 },
    ];
    const s = summarize(plies, classes, null, ['open', 'open'], { w: 1500, b: 1500 }, '1-0');
    assert.equal(s.w.counts.S, 1);
    assert.equal(s.b.counts.F, 1);
    assert.equal(s.b.acpl, 600); // auf 600 begrenzt
    assert.equal(s.w.moves, 1);
    assert.equal(s.w.elo, null); // zu wenige Züge
    assert.equal(s.w.phase.mid, null);
    assert.ok(s.w.acc > s.b.acc);
  });
});
