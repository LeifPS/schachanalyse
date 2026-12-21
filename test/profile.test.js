import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseMoves, normalizeGame, openingFromUrl, openingFromMoves, parseTimeControl, resultOf } from '../src/app/profile/parse.js';
import { buildProfile, trainingFocus, toTrainingProfile, performance, repertoireTree, tally } from '../src/app/profile/build.js';
import { syncGames } from '../src/app/profile/sync.js';
import { game, PGN_SICILIAN, PGN_LONDON } from './fixtures.js';

test('Züge und Uhrzeiten aus dem PGN', () => {
  const { sans, clocks } = parseMoves(PGN_SICILIAN);
  assert.deepEqual(sans.slice(0, 4), ['e4', 'c5', 'Nf3', 'd6']);
  assert.equal(sans.length, 12);
  assert.equal(clocks[0], 181.5);
  assert.equal(clocks[10], 9);
});

test('Varianten, NAGs und Kommentare werden übersprungen', () => {
  const { sans } = parseMoves(PGN_LONDON);
  assert.deepEqual(sans, ['d4', 'd5', 'Bf4', 'Nf6', 'e3', 'e6']);
});

test('Eröffnungsname aus dem chess.com-Link', () => {
  assert.deepEqual(openingFromUrl('https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3'), { family: 'Sicilian Defense', name: 'Sicilian Defense: Najdorf Variation' });
  assert.equal(openingFromUrl('https://www.chess.com/openings/Queens-Pawn-Opening-Accelerated-London-System-2...e6').family, 'Queens Pawn Opening');
  assert.equal(openingFromUrl('https://www.chess.com/openings/Ruy-Lopez-Opening').name, 'Ruy Lopez Opening');
  assert.equal(openingFromUrl(''), null);
});

test('Eröffnungsname aus der lichess-Liste (genauester Treffer gewinnt)', () => {
  const ops = {
    'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': ['B00', "King's Pawn Game"],
    'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['B20', 'Sicilian Defense'],
  };
  const o = openingFromMoves(['e4', 'c5', 'Nf3'], ops);
  assert.equal(o.name, 'Sicilian Defense'); assert.equal(o.eco, 'B20'); assert.equal(o.ply, 2);
});

test('Bedenkzeit und Ergebnisse', () => {
  assert.deepEqual(parseTimeControl('180+2'), { base: 180, inc: 2 });
  assert.equal(parseTimeControl('1/86400'), null);
  assert.equal(resultOf('win'), 'win'); assert.equal(resultOf('repetition'), 'draw'); assert.equal(resultOf('timeout'), 'loss');
});

test('Partie aus Sicht des Spielers', () => {
  const r = normalizeGame(game({ color: 'white', res: 'win', how: 'resigned', acc: 88.5, eco: 'https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3' }), 'TESTER');
  assert.equal(r.color, 'white'); assert.equal(r.res, 'win'); assert.equal(r.how, 'aufgabe');
  assert.equal(r.acc, 88.5); assert.equal(r.oppAcc, 70);
  assert.equal(r.opening.family, 'Sicilian Defense'); assert.equal(r.opening.eco, 'B90');
  assert.equal(r.plies, 12); assert.deepEqual(r.line.slice(0, 2), ['e4', 'c5']);
  assert.ok(r.clock.low, 'Uhr fiel auf 9 s');
  const b = normalizeGame(game({ color: 'black', res: 'loss', how: 'timeout' }), 'tester');
  assert.equal(b.color, 'black'); assert.equal(b.how, 'zeit');
  assert.equal(normalizeGame(game({}), 'someoneelse'), null);
  assert.equal(normalizeGame({ ...game({}), rules: 'chess960' }, 'tester'), null);
});

test('Leistung und Bilanz', () => {
  const l = [{ res: 'win', oppRating: 1500 }, { res: 'loss', oppRating: 1500 }];
  assert.equal(performance(l), 1500);
  assert.ok(performance([{ res: 'win', oppRating: 1500 }]) > 2000);
  assert.deepEqual(tally([{ res: 'win' }, { res: 'draw' }]), { games: 2, w: 1, d: 1, l: 0, score: 0.75 });
});

function sample() {
  const games = [];
  const now = Date.UTC(2026, 11, 21) / 1000;
  for (let i = 0; i < 60; i++) {
    const white = i % 2 === 0;
    // Mit Weiß (Sizilianisch gegen dich): gut. Mit Schwarz (London): schlecht, oft auf Zeit
    const res = white ? (i % 6 === 0 ? 'loss' : 'win') : (i % 6 === 1 ? 'win' : 'loss');
    games.push(game({
      color: white ? 'white' : 'black', res, how: !white && res === 'loss' ? 'timeout' : undefined,
      pgn: white ? PGN_SICILIAN : PGN_LONDON.replace('[White "tester"]', '[White "x"]').replace('[Black "rival"]', '[Black "tester"]'),
      eco: white ? 'https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation' : 'https://www.chess.com/openings/Queens-Pawn-Opening-London-System',
      rating: 1400 + i * 3, opp: 1450, end: now - (60 - i) * 86400, acc: 70 + (i % 10),
    }));
  }
  return { games, now: now * 1000 };
}

test('Profil: Eröffnungen, Stärken, Schwächen, Trends', () => {
  const { games, now } = sample();
  const recs = games.map(g => normalizeGame(g, 'tester'));
  const tags = [
    { id: recs[0].id, side: 'white', user: 'tester', date: '2026.10.01', ts: 1, sum: { acc: 80, est: 1600 }, tags: [{ motif: 'gabel_erlaubt', phase: 'mid', cls: 'F', flags: ['hastig'] }, { motif: 'gabel_erlaubt', phase: 'mid', cls: 'D', flags: [] }] },
    { id: recs[1].id, side: 'black', user: 'tester', date: '2026.10.02', ts: 2, sum: { acc: 75 }, tags: [{ motif: 'gabel_erlaubt', phase: 'end', cls: 'V', flags: [] }] },
    { id: recs[2].id, side: 'white', user: 'tester', date: '2026.10.03', ts: 3, sum: {}, tags: [{ motif: 'haengend', phase: 'mid', cls: 'F', flags: [] }] },
    { id: 'fremd', side: 'white', user: 'jemand', tags: [{ motif: 'haengend' }] },
  ];
  const stats = { chess_blitz: { last: { rating: 1580, rd: 40 }, best: { rating: 1620, date: 1 }, record: { win: 10, loss: 5, draw: 1 } } };
  const p = buildProfile(recs, { user: 'tester', stats, tags, now, tzOffsetMin: 0 });

  assert.equal(p.overall.games, 60);
  assert.equal(p.mainTc, 'blitz');
  assert.equal(p.ratings.blitz.current, 1580);
  assert.equal(p.ratings.blitz.best, 1620);
  assert.ok(p.ratings.blitz.change30 > 0);
  assert.equal(p.openings.white[0].family, 'Sicilian Defense');
  assert.equal(p.openings.black[0].family, 'Queens Pawn Opening');
  assert.deepEqual(p.openings.white[0].line.slice(0, 3), ['e4', 'c5', 'Nf3']);
  assert.ok(p.byColor.white.score > p.byColor.black.score);
  assert.equal(p.mistakes.games, 3, 'fremde Analysen zählen nicht');
  assert.equal(p.mistakes.motifs[0].key, 'gabel_erlaubt');
  assert.ok(p.time.lostOnTimeShare > 0.5);
  assert.ok(p.trends.monthly.length >= 2);
  assert.equal(p.accuracy.games, 60);

  const wk = p.weaknesses.map(w => w.key);
  assert.ok(wk.includes('opening:black:Queens Pawn Opening'), wk.join());
  assert.ok(wk.includes('time:flag'), wk.join());
  assert.ok(wk.includes('motif:gabel_erlaubt'), wk.join());
  assert.ok(p.strengths.some(s => s.key === 'opening:white:Sicilian Defense'), p.strengths.map(s => s.key).join());

  const focus = trainingFocus(p);
  assert.ok(focus.length > 0 && focus.length <= 5);
  for (let i = 1; i < focus.length; i++) assert.ok(focus[i - 1].weight >= focus[i].weight);
  assert.ok(focus.some(f => f.kind === 'motif' && f.motif === 'gabel_erlaubt'));
  assert.ok(focus.some(f => f.kind === 'opening' && f.color === 'black' && f.line.length));

  // Adapter fürs Training
  const tp = toTrainingProfile(p);
  assert.equal(tp.username, 'tester');
  assert.equal(tp.rating, 1580);
  assert.equal(tp.ratings.blitz, 1580);
  assert.equal(tp.games, 3);
  assert.deepEqual(Object.keys(tp.motifs).sort(), ['gabel_erlaubt', 'haengend']);
  assert.equal(tp.motifs.gabel_erlaubt.n, 3);
  assert.ok(Math.abs(tp.phases.mid + tp.phases.end + tp.phases.open - 1) < 0.01);
  assert.ok(tp.repertoire.some(r => r.side === 'b' && r.fam === 'Queens Pawn Opening'));
  assert.equal(toTrainingProfile(null), null);

  // Muss als JSON speicherbar sein (IndexedDB / Konto-Abgleich)
  assert.deepEqual(JSON.parse(JSON.stringify(p)), p);
});

test('Profil ohne Partien bricht nicht', () => {
  const p = buildProfile([], { user: 'x' });
  assert.equal(p.overall.games, 0);
  assert.deepEqual(p.strengths, []);
  assert.deepEqual(trainingFocus(p), []);
});

test('Repertoire-Baum', () => {
  const recs = sample().games.map(g => normalizeGame(g, 'tester'));
  const t = repertoireTree(recs, 'white', 4);
  assert.equal(t.games, 30);
  assert.equal(t.children[0].san, 'e4');
  assert.equal(t.children[0].children[0].san, 'c5');
});

test('Abgleich: alte Monate aus dem Speicher, aktueller Monat frisch', async () => {
  const calls = [];
  const months = { '2026/10': [game({ end: Date.UTC(2026, 9, 5) / 1000 })], '2026/11': [game({ end: Date.UTC(2026, 10, 5) / 1000 })], '2026/12': [game({ end: Date.UTC(2026, 11, 5) / 1000 })] };
  const fetchJson = async path => {
    calls.push(path);
    if (path === 'player/tester') return { username: 'Tester' };
    if (path === 'player/tester/stats') return {};
    if (path === 'player/tester/games/archives') return { archives: ['2025/01', '2026/10', '2026/11', '2026/12'].map(m => `https://api.chess.com/pub/player/tester/games/${m}`) };
    const m = path.split('/games/')[1];
    return { games: months[m] || [] };
  };
  const store = new Map();
  const cache = { get: async k => store.get(k), set: async (k, v) => { store.set(k, v); } };
  const now = Date.UTC(2026, 11, 21);
  const a = await syncGames('Tester', { fetchJson, cache, months: 3, now });
  assert.equal(a.records.length, 3);
  assert.ok(!calls.includes('player/tester/games/2025/01'), 'zu alte Monate werden nicht geladen');
  calls.length = 0;
  await syncGames('tester', { fetchJson, cache, months: 3, now });
  assert.deepEqual(calls.filter(c => c.includes('/games/2')), ['player/tester/games/2026/12']);
  await assert.rejects(syncGames('bad name!', { fetchJson }), /Ungültig/);
});
