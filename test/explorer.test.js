import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Chess } from 'chess.js';
import { bookKey, posHash, bandFor, chesscomToLichess, BANDS, SHARDS } from '../src/app/explorer/key.js';
import { summarize, bandsFor, query, setFetcher, scoreFor } from '../src/app/explorer/index.js';
import { normalize, compareMoves, pieceCount, inRange, distText, probe, setFetcher as setTbFetcher } from '../src/app/explorer/tablebase.js';
import { buildTree, lookup, compareWithBook } from '../src/app/explorer/personal.js';

test('Buch-Schlüssel ignoriert Zugzähler und unbrauchbares en passant', () => {
  assert.equal(bookKey('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'), 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -');
  // schwarzer Bauer auf d4 kann e3 schlagen -> bleibt
  assert.match(bookKey('rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 3'), / e3$/);
  assert.equal(bookKey('8/8/8/8/8/8/8/K6k w - - 12 80'), bookKey('8/8/8/8/8/8/8/K6k w - - 0 1'));
  assert.equal(bookKey('r3k2r/8/8/8/8/8/8/R3K2R w qkQK - 0 1').split(' ')[2], 'KQkq');
});

test('Hash ist stabil und verteilt auf die Häppchen', () => {
  const a = posHash('x'), b = posHash('x');
  assert.deepEqual(a, b);
  assert.ok(a.shard >= 0 && a.shard < SHARDS);
  assert.notEqual(posHash('y').id, a.id);
});

test('Wertungsbänder und chess.com-Umrechnung', () => {
  assert.equal(bandFor(1000, 'lichess'), 0);
  assert.equal(bandFor(1650, 'lichess'), 2);
  assert.equal(bandFor(2500, 'lichess'), 4);
  assert.ok(chesscomToLichess(1000) > 1000 && chesscomToLichess(1000) < 1500);
  assert.equal(bandFor(1000, 'chesscom'), 1);
  assert.equal(bandFor(null), null);
  assert.deepEqual(bandsFor(2), [2]);
  assert.deepEqual(bandsFor(1650, { source: 'lichess', wide: true }), [1, 2, 3]);
  assert.equal(bandsFor('all'), null);
  assert.equal(BANDS.length, 5);
});

const START = new Chess().fen();
const row = (uci, perBand) => [uci, ...perBand.flat()];
const ROWS = [
  row('e2e4', [[5, 1, 4], [10, 2, 8], [0, 0, 0], [0, 0, 0], [1, 0, 0]]),
  row('d2d4', [[2, 0, 2], [3, 1, 1], [0, 0, 0], [0, 0, 0], [0, 0, 5]]),
];

test('summarize zählt Bänder zusammen, sortiert und rechnet SAN', () => {
  const all = summarize(ROWS, START);
  assert.equal(all.total, 45);
  assert.equal(all.moves[0].san, 'e4');
  assert.equal(all.moves[0].games, 31);
  assert.ok(Math.abs(all.moves.reduce((s, m) => s + m.share, 0) - 1) < 1e-9);
  const b4 = summarize(ROWS, START, [4]);
  assert.equal(b4.moves[0].san, 'd4');
  assert.equal(summarize(ROWS, START, [2]), null);
  assert.equal(summarize(null, START), null);
  assert.equal(scoreFor({ white: 1, draws: 2, black: 1, games: 4 }, 'b'), 0.5);
});

test('query liest das richtige Häppchen', async () => {
  const { id, shard } = posHash(bookKey(START));
  setFetcher(async url => ({
    ok: true,
    json: async () => (url === '/book/meta.json' ? { shards: SHARDS } : url === `/book/${shard}.json` ? { [id]: ROWS } : {}),
  }));
  const r = await query(START, 1);
  assert.equal(r.total, 25);
  assert.deepEqual(r.moves.map(m => m.san), ['e4', 'd4']);
  assert.equal(await query('8/8/8/8/8/8/8/K6k w - - 0 1', null), null);
});

test('Buch-Skript: Schlüssel und Rochade passen zu chess.js', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'book-'));
  const pgn = (res, w, b, moves) => `[Event "Rated Blitz game"]\n[Result "${res}"]\n[WhiteElo "${w}"]\n[BlackElo "${b}"]\n\n${moves} ${res}\n\n`;
  const moves = '1. e4 { [%clk 0:03:00] } 1... e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O Bc5 5. d4 exd4 6. e5 d5 7. exf6 dxc4';
  let text = '';
  for (let i = 0; i < 6; i++) text += pgn('1-0', 1600, 1700, moves);
  for (let i = 0; i < 4; i++) text += pgn('0-1', 2200, 2300, moves);
  text += pgn('1-0', 1600, 1600, '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O Bc5 5. d4 exd4 6. e5 d5 7. exd6');
  fs.writeFileSync(path.join(dir, 'in.pgn'), text);
  execFileSync(process.execPath, ['scripts/gen-book.mjs', '--in', path.join(dir, 'in.pgn'), '--out', path.join(dir, 'book'), '--min', '5', '--workers', '1'], { stdio: 'pipe' });
  const load = fen => { const { id, shard } = posHash(bookKey(fen)); return JSON.parse(fs.readFileSync(path.join(dir, 'book', `${shard}.json`), 'utf8'))[id]; };
  const c = new Chess();
  for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']) c.move(m);
  const r = summarize(load(c.fen()), c.fen());
  assert.equal(r.moves[0].uci, 'e1g1');
  assert.equal(r.moves[0].san, 'O-O');
  assert.equal(r.total, 11);
  assert.equal(r.white, 7);
  for (const m of ['O-O', 'Bc5', 'd4', 'exd4', 'e5', 'd5']) c.move(m);
  // en passant möglich: e5xd6 -> Schlüssel mit d6
  assert.match(bookKey(c.fen()), / d6$/);
  const ep = summarize(load(c.fen()), c.fen());
  assert.ok(ep.moves.some(m => m.uci === 'e5f6'));
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'book', 'meta.json'), 'utf8'));
  assert.equal(meta.games, 11);
  fs.rmSync(dir, { recursive: true, force: true });
});

const TB = {
  category: 'win', dtz: 1, dtm: 17, checkmate: false, stalemate: false, insufficient_material: false,
  moves: [
    { uci: 'h7h8q', san: 'h8=Q+', category: 'loss', dtz: -2, dtm: -16, zeroing: true },
    { uci: 'g7f7', san: 'Kf7', category: 'draw', dtz: 0, dtm: null },
    { uci: 'g7g6', san: 'Kg6', category: 'syzygy-loss', dtz: -5, dtm: -30 },
  ],
};

test('Tablebase: Kategorien aus Sicht des Ziehenden, bester Zug zuerst', () => {
  const r = normalize(TB);
  assert.equal(r.category, 'win');
  assert.deepEqual(r.moves.map(m => m.uci), ['h7h8q', 'g7g6', 'g7f7']);
  assert.equal(r.moves[0].wdl, 'win');
  assert.equal(r.moves[2].wdl, 'draw');
  assert.equal(distText(r.moves[0]), 'Matt in 8');
  assert.ok(compareMoves({ wdl: 'loss', dtz: 3 }, { wdl: 'loss', dtz: 30 }) > 0); // beim Verlieren lang halten
  assert.equal(pieceCount('4k3/6KP/8/8/8/8/7p/8 w - - 0 1'), 4);
  assert.equal(inRange(START), false);
});

test('Tablebase: Worker zuerst, dann direkt, Fehler nicht gemerkt', async () => {
  const calls = [];
  setTbFetcher(async url => { calls.push(url); if (url.startsWith('/api/tb')) throw new Error('offline'); return { ok: true, json: async () => TB }; });
  const r = await probe('4k3/6KP/8/8/8/8/7p/8 w - - 0 1');
  assert.equal(r.moves[0].uci, 'h7h8q');
  assert.ok(calls[0].startsWith('/api/tb?fen=4k3%2F6KP'));
  assert.ok(calls[1].startsWith('https://tablebase.lichess.ovh/standard?fen='));
  assert.equal(await probe(START), null);
});

test('Deine Partien: Baum, Abfrage und Vergleich mit dem Buch', () => {
  const recs = [
    { color: 'white', res: 'win', line: ['e4', 'e5', 'Nf3'], end: 1 },
    { color: 'white', res: 'loss', line: ['e4', 'c5', 'Nc3'], end: 2, url: 'https://x/2', oppName: 'a' },
    { color: 'white', res: 'draw', line: ['d4', 'd5'], end: 3 },
    { color: 'black', res: 'win', line: ['e4', 'c5'], end: 4 },
  ];
  const t = buildTree(recs);
  const w = lookup(t, START, 'white');
  assert.equal(w.total, 3);
  assert.equal(w.moves[0].san, 'e4');
  assert.equal(w.moves[0].win, 1);
  assert.equal(w.moves[0].last.url, 'https://x/2');
  const c = new Chess(); c.move('e4');
  assert.equal(lookup(t, c.fen(), 'black').moves[0].san, 'c5');
  assert.equal(lookup(t, c.fen(), null).total, 3);
  const book = { total: 200, moves: [
    { uci: 'e2e4', san: 'e4', white: 40, draws: 10, black: 50, games: 100, share: 0.5 },
    { uci: 'd2d4', san: 'd4', white: 60, draws: 10, black: 30, games: 100, share: 0.5 },
  ] };
  const cmp = compareWithBook(w, book, 'w');
  assert.equal(cmp.bookBest.uci, 'd2d4');
  assert.ok(Math.abs(cmp.gap - 0.2) < 1e-9);
});
