import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectPuzzles, THEMES } from '../scripts/gen-puzzles.mjs';

const row = (id, rating, themes, { pop = 95, plays = 5000, moves = 'e2e4 e7e5 g1f3 b8c6' } = {}) =>
  `${id},8/8/8/8/8/8/8/8 w - - 0 1,${moves},${rating},80,${pop},${plays},${themes},https://lichess.org/x,`;

async function* iter(lines) { yield* lines; }

test('selectPuzzles filtert, verteilt über Wertungen und sortiert', async () => {
  const lines = ['PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags'];
  for (let i = 0; i < 300; i++) lines.push(row(`f${i}`, 600 + (i % 15) * 100 + 5, 'fork short'));
  lines.push(row('low', 500, 'fork'));                       // zu leicht
  lines.push(row('high', 2500, 'fork'));                     // zu schwer
  lines.push(row('unpop', 1000, 'fork', { pop: 10 }));       // unbeliebt
  lines.push(row('few', 1000, 'fork', { plays: 3 }));        // zu selten gespielt
  lines.push(row('long', 1000, 'fork', { moves: Array(8).fill('e2e4').join(' ') }));
  lines.push(row('pin1', 1200, 'pin mateIn2'));
  const res = await selectPuzzles(iter(lines));
  assert.deepEqual(Object.keys(res), THEMES);
  assert.equal(res.fork.length, 100);
  const ids = new Set(res.fork.map(p => p[0]));
  for (const bad of ['low', 'high', 'unpop', 'few', 'long']) assert.ok(!ids.has(bad), bad);
  const ratings = res.fork.map(p => p[3]);
  assert.deepEqual(ratings, [...ratings].sort((a, b) => a - b));
  assert.ok(ratings[0] < 800 && ratings.at(-1) > 1900, 'leichte und schwere Aufgaben dabei');
  assert.deepEqual(res.pin.map(p => p[0]), ['pin1']);
  assert.deepEqual(res.mateIn2.map(p => p[0]), ['pin1']);
  assert.equal(res.skewer.length, 0);
});

test('zstdFrames trennt Frames und überspringt Sprung-Frames (Lichess-Format)', async () => {
  const zlib = await import('node:zlib');
  const { zstdFrames } = await import('../scripts/gen-puzzles.mjs');
  const skip = n => { const b = Buffer.alloc(8 + n); b.writeUInt32LE(0x184d2a50, 0); b.writeUInt32LE(n, 4); return b; };
  const a = zlib.zstdCompressSync(Buffer.from('erste Zeile\n'.repeat(1000)));
  const b = zlib.zstdCompressSync(Buffer.from('zweite\n'));
  const frames = [...zstdFrames(Buffer.concat([skip(4), a, skip(10), b, skip(0)]))];
  assert.equal(frames.length, 2);
  assert.equal(zlib.zstdDecompressSync(frames[1]).toString(), 'zweite\n');
  assert.equal(zlib.zstdDecompressSync(frames[0]).length, 12000);
});
