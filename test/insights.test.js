// Tests für die Insights (reine Logik): Kennzahlen, Perzentile, Vergleichswerte-Skript, Wochenplan
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import {
  gameCounts, emptyCounts, addCounts, metricsOf, percentileIn, scoreOf, compare, peerGroup, toLichess,
  timeClassOf, bandOf, wpOf, CAT_ORDER, METRICS, CATS,
} from '../src/app/insights/metrics.js';
import { insightReport, timeClasses, clockCounts, focusOf } from '../src/app/insights/analyze.js';
import { weekPlan, weekStart } from '../src/app/insights/plan.js';
import { recordFromReview, lostOnTime, siteOf } from '../src/app/insights/record.js';
import { Board, parseGame, recordsOf } from '../scripts/gen-benchmarks.mjs';
import { gameFromPgn, review } from '../src/app/game.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('gameCounts: Patzer, Strafe, Verwertung und Verteidigung', () => {
  // Weiß-Gewinnchance je Stellung. Weiß patzt bei Halbzug 2 (0.5 → 0.2),
  // Schwarz patzt zurück (0.2 → 0.85), Weiß verwertet und gewinnt.
  const wins = [0.5, 0.5, 0.5, 0.2, 0.2, 0.2, 0.85, 0.85, 0.9, 0.9, 1];
  const w = gameCounts({ wins, side: 'w', score: 1 });
  assert.equal(w.moves, 5);
  assert.equal(w.blunders, 1);
  assert.equal(w.oppBlunders, 1);
  assert.equal(w.punished, 1);
  assert.equal(w.winGames, 1); assert.equal(w.winPts, 1);
  assert.equal(w.loseGames, 1); assert.equal(w.losePts, 1); // war bei 0.2 und hat gewonnen: gerettet
  const b = gameCounts({ wins, side: 'b', score: 0 });
  assert.equal(b.blunders, 1);
  assert.equal(b.moves, 5);
  assert.equal(b.loseGames, 1); assert.equal(b.losePts, 0);
});

test('gameCounts: Eröffnung, Endspiel und Zeitnot', () => {
  const n = 40;
  const wins = Array.from({ length: n + 1 }, (_, i) => 0.5 - (i >= 31 ? 0.05 : 0));
  const npm = Array.from({ length: n }, (_, i) => (i >= 20 ? 10 : 50));
  const clocks = Array.from({ length: n }, (_, i) => 180 - i * 5); // läuft unter 18 s
  const c = gameCounts({ wins, side: 'w', npm, clocks, tc: { base: 180, inc: 0 }, score: 0, timeout: true });
  assert.equal(c.openMoves, 12);
  assert.equal(c.edgeN, 1);
  assert.equal(c.endMoves, 10);
  assert.equal(c.clockGames, 1);
  assert.equal(c.troubleGames, 1);
  assert.equal(c.timeouts, 1);
  assert.ok(c.rushMoves > 0);
  const m = metricsOf(c);
  assert.equal(m.timeouts.v, 1);
  near(m.endLoss.v, 0.05 / 10);
});

test('Perzentil: Randwerte, Interpolation, Bindungen und Richtung', () => {
  const q = Array.from({ length: 21 }, (_, i) => i / 20); // 0 … 1 gleichmäßig
  assert.equal(percentileIn(q, -1), 0);
  assert.equal(percentileIn(q, 2), 100);
  near(percentileIn(q, 0.5), 50);
  near(percentileIn(q, 0.525), 52.5);
  const flat = [0, 0, 0, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7];
  near(percentileIn(flat, 0), 0); // ≤ Minimum
  assert.ok(percentileIn([0, 0.1, 0.1, 0.1, 0.2], 0.1) === 50);
  assert.equal(scoreOf('blunders', q, 0.25), 75); // wenig Patzer = gut
  assert.equal(scoreOf('convert', q, 0.25), 25);
});

test('Umrechnung chess.com → Lichess ist monoton und plausibel', () => {
  let prev = -Infinity;
  for (let r = 200; r <= 2800; r += 100) { const l = toLichess(r, 'blitz'); assert.ok(l > prev); prev = l; }
  assert.ok(toLichess(1000, 'blitz') > 1200 && toLichess(1000, 'blitz') < 1600);
  assert.equal(toLichess(1700, 'blitz', 'lichess'), 1700);
  assert.equal(timeClassOf({ base: 180, inc: 2 }), 'blitz');
  assert.equal(timeClassOf({ base: 60, inc: 0 }), 'bullet');
  assert.equal(timeClassOf({ base: 600, inc: 0 }), 'rapid');
  assert.equal(bandOf(1549), 1500);
  assert.equal(bandOf(100), 600);
});

test('Vergleichswerte-Datei: alle Zeitklassen, Kennzahlen sortiert und plausibel', () => {
  const bench = JSON.parse(fs.readFileSync(new URL('../public/insights/benchmarks.json', import.meta.url)));
  assert.ok(bench.games > 10000);
  for (const tc of ['bullet', 'blitz', 'rapid']) {
    const t = bench.bands[tc];
    assert.ok(t, tc);
    for (const band of [1000, 1500, 2000]) {
      const g = t[band];
      assert.ok(g, `${tc} ${band}`);
      for (const k of ['openLoss', 'blunders', 'convert', 'save', 'endLoss']) {
        const q = g[k];
        assert.equal(q.length, 21, `${tc} ${band} ${k}`);
        for (let i = 1; i < q.length; i++) assert.ok(q[i] >= q[i - 1]);
      }
    }
    // Stärkere Spieler patzen seltener
    const med = b => t[b].blunders[10];
    assert.ok(med(2000) < med(1000), `${tc}: Patzer 2000 < 1000`);
  }
  const g = peerGroup(bench, 'blitz', 1555);
  assert.equal(g.band, 1500);
});

// Zufallspartien mit festem Startwert: Rochaden, en passant, Umwandlungen kommen alle vor
function randomGames(n, seed = 7) {
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const out = [];
  for (let g = 0; g < n; g++) {
    const c = new Chess();
    while (!c.isGameOver() && c.history().length < 160) { const ms = c.moves(); c.move(ms[Math.floor(rnd() * ms.length)]); }
    out.push(c.history());
  }
  return out;
}

test('Brett-Verfolger stimmt mit chess.js überein (Figurenmaterial und Stellung)', () => {
  const V = { n: 3, b: 3, r: 5, q: 9 };
  for (const sans of randomGames(60)) {
    const b = new Board(), d = new Chess();
    sans.forEach((san, i) => {
      assert.ok(b.play(san, i % 2 ? 'b' : 'w'), san);
      d.move(san);
      let m = 0; for (const row of d.board()) for (const p of row) if (p && V[p.type]) m += V[p.type];
      assert.equal(b.npm, m, `nach ${san}`);
      for (const row of d.board()) for (const p of row) {
        if (!p) continue;
        const sq = p.square.charCodeAt(0) - 97 + (+p.square[1] - 1) * 8;
        assert.equal(b.sq[sq], p.color + p.type, `${p.square} nach ${san}`);
      }
    });
  }
});

test('Skript: Lichess-PGN mit Bewertungen wird zu zwei Datensätzen', () => {
  const moves = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4', 'Bb4+'];
  const body = moves.map((m, i) => `${i % 2 === 0 ? `${i / 2 + 1}. ` : `${Math.floor(i / 2) + 1}... `}${m} { [%eval ${(i === 9 ? 3.2 : 0.2).toFixed(2)}] [%clk 0:03:${String(59 - i).padStart(2, '0')}] }`).join(' ');
  const text = `[Event "Rated Blitz game"]\n[White "A"]\n[Black "B"]\n[Result "1-0"]\n[WhiteElo "1500"]\n[BlackElo "1480"]\n[TimeControl "180+0"]\n[Termination "Normal"]\n\n${body} 1-0`;
  const g = parseGame(text);
  assert.equal(g.moves.length, 12);
  assert.equal(g.clocks[0], 239);
  assert.equal(g.evals[9], '3.20');
  const recs = recordsOf(g);
  assert.equal(recs.length, 2);
  assert.equal(recs[0].tclass, 'blitz');
  assert.equal(recs[0].elo, 1500);
  assert.equal(recs[1].counts.blunders, 1);    // 5... exd4 verliert laut Bewertung viel
  assert.equal(recs[0].counts.oppBlunders, 1); // Weiß hätte bestrafen können …
  assert.equal(recs[0].counts.punished, 0);    // … gibt den Vorteil mit 6. cxd4 aber zurück
  assert.equal(recs[0].counts.blunders, 1);
  // Zu kurze Partien werden übersprungen
  assert.equal(recordsOf(parseGame(text.replace(body, body.split(' 4. ')[0]))), null);
});

// Künstliche Datensätze für Bericht und Plan
const fakeRec = (i, { tc = 'blitz', rating = 1200, blunders = 1 } = {}) => {
  const c = emptyCounts();
  Object.assign(c, { games: 1, moves: 35, lossSum: 1.2, blunders, oppBlunders: 1, punished: i % 2, openMoves: 12, openLoss: 0.5, edgeN: 1, edgeSum: 0.02,
    endMoves: 8, endLoss: 0.3, endGames: 1, endPts: 0.5, advMoves: 5, advLoss: 0.2, winGames: i % 3 ? 1 : 0, winPts: i % 3 ? 1 : 0,
    disMoves: 4, disLoss: 0.3, loseGames: 1, losePts: i % 4 ? 0 : 1, clockGames: 1, troubleGames: i % 5 ? 0 : 1, timeouts: 0, rushMoves: 2, rushLoss: 0.1 });
  return { id: `g${i}`, date: `2026.11.${String(i + 1).padStart(3, '0')}`, tc, site: 'chess.com', rating, side: 'white', score: i % 3 ? 1 : 0, counts: c,
    moments: [{ i: 20, k: 'blunder', loss: 0.3, san: 'Qh5' }, { i: 5, k: 'peak', w: 0.9 }, { i: 30, k: 'low', w: 0.1 }], opp: 'x' };
};

test('Bericht: Gruppe, sechs Kategorien, Trend und Beispiele', () => {
  const bench = JSON.parse(fs.readFileSync(new URL('../public/insights/benchmarks.json', import.meta.url)));
  const recs = Array.from({ length: 40 }, (_, i) => fakeRec(i, { blunders: i < 20 ? 3 : 0 }));
  recs.push(fakeRec(99, { tc: 'rapid' }));
  assert.deepEqual(timeClasses(recs).map(t => t.tc), ['blitz', 'rapid']);
  const rep = insightReport(recs, bench, { tc: 'blitz' });
  assert.ok(rep.enough);
  assert.equal(rep.games, 40);
  assert.ok(rep.group.band >= 1300 && rep.group.band <= 1700, `Band ${rep.group.band}`);
  for (const id of CAT_ORDER) assert.ok(id in rep.cats);
  assert.ok(rep.cats.tac.score != null);
  assert.ok(rep.trend.tac > 0, 'weniger Patzer in der neueren Hälfte');
  assert.ok(rep.examples.tac.length > 0);
  assert.ok(rep.examples.conv.length > 0);
  assert.ok(rep.metrics.blunders.target != null);
  const harder = insightReport(recs, bench, { tc: 'blitz', offset: 400 });
  assert.ok(harder.overall < rep.overall, 'gegen stärkere Gruppe schlechter');
  const f = focusOf(rep);
  assert.equal(f.ranked[0], rep.weakest);
  assert.equal(insightReport(recs.slice(0, 3), bench, { tc: 'blitz' }).enough, false);
});

test('Uhr-Kennzahlen aus Profil-Partien', () => {
  const c = clockCounts([
    { tc: 'blitz', clock: { low: true }, res: 'loss', how: 'zeit' },
    { tc: 'blitz', clock: { low: false }, res: 'win', how: 'aufgabe' },
    { tc: 'rapid', clock: { low: true }, res: 'loss', how: 'zeit' },
    { tc: 'blitz', clock: null },
  ], 'blitz');
  assert.deepEqual(c, { clockGames: 2, troubleGames: 1, timeouts: 1 });
});

test('Wochenplan: Schwerpunkte, Ersatzbereiche, Montag', () => {
  const rep = { ranked: ['conv', 'tac', 'time', 'open'] };
  const plan = weekPlan(rep, id => ['train', 'path', 'openings', 'insights', 'stats'].includes(id), new Date(2026, 11, 23));
  assert.equal(plan.week, '2026-12-21');
  assert.deepEqual(plan.focus, ['conv', 'tac', 'time']);
  assert.equal(plan.days.length, 7);
  assert.equal(plan.days.filter(d => d.cat === 'conv').length, 3);
  assert.equal(plan.days[6].cat, null);
  // Ohne Trainer-Bereich: Ersatz innerhalb der Insights
  assert.equal(plan.days[0].tasks[0].route, 'insights');
  const withTrainers = weekPlan(rep, () => true, new Date(2026, 11, 23));
  assert.equal(withTrainers.days[0].tasks[0].route, 'trainers');
  assert.equal(weekStart(new Date(2026, 11, 27)), '2026-12-21'); // Sonntag gehört zur Woche davor
});

test('Datensatz aus einer echten App-Analyse', () => {
  const pgn = '[White "me"]\n[Black "you"]\n[Result "0-1"]\n[WhiteElo "1200"]\n[TimeControl "180"]\n[Termination "you won on time"]\n\n1. e4 {[%clk 0:02:58]} e5 {[%clk 0:02:58]} 2. Nf3 {[%clk 0:02:50]} Nc6 {[%clk 0:02:55]} 3. Bc4 {[%clk 0:00:09]} Nf6 {[%clk 0:02:50]} 4. Ng5 {[%clk 0:00:05]} d5 {[%clk 0:02:40]} 0-1';
  const game = gameFromPgn(pgn, { id: 'cc-1', user: 'me' });
  const cps = [30, 30, 30, 30, 30, 30, -20, -400, -400];
  const evals = cps.map((cp, i) => ({ lines: [{ pv: ['a2a3'], cp: i % 2 ? -cp : cp, depth: 16 }] }));
  const rv = review(game, evals, null);
  const rec = recordFromReview(game, rv, 'white');
  assert.equal(rec.tc, 'blitz');
  assert.equal(rec.rating, 1200);
  assert.equal(rec.score, 0);
  assert.equal(rec.counts.timeouts, 1);
  assert.equal(rec.counts.troubleGames, 1);
  assert.equal(rec.counts.blunders, 1);
  assert.ok(rec.moments.some(m => m.k === 'blunder'));
  assert.equal(lostOnTime(game, 0), true);
  assert.equal(siteOf(game), 'chess.com');
  assert.equal(Object.keys(METRICS).every(k => CATS[METRICS[k].cat]), true);
  near(wpOf(0), 0.5);
});

test('compare liefert nur mit genug Beobachtungen eine Wertung', () => {
  const q = Array.from({ length: 21 }, (_, i) => i / 200);
  const c = addCounts(emptyCounts(), { moves: 10, blunders: 1 });
  const r = compare(c, { blunders: q });
  assert.equal(r.metrics.blunders.enough, false);
  assert.equal(r.metrics.blunders.score, null);
  assert.equal(r.cats.tac.score, null);
});
