// Erzeugt public/puzzles.json (Lernpfad): je Thema 100 Aufgaben über die Spielstärken verteilt.
// Quelle: Lichess-Aufgaben-Datenbank (CC0), vorher `npm run sources -- --puzzles`.
// Aufruf: node scripts/gen-puzzles.mjs [Datei.csv | Datei.csv.zst]
// Format: { themes: { thema: [[id, fen, züge, wertung], …] }, source }
// Wie bei Lichess ist der erste Zug der Zug des Gegners, danach folgt die Lösung.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { paths } from './sources.mjs';

// Muss zu THEMES in src/app/path.js passen
export const THEMES = ['hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'deflection', 'backRankMate', 'mateIn2'];
const PER_THEME = 100;
const MIN_RATING = 600, MAX_RATING = 2100, BUCKET = 100;
const PER_BUCKET = 40;              // Kandidaten je Thema und 100er-Wertungsband
const MIN_POPULARITY = 85, MIN_PLAYS = 1000, MAX_MOVES = 6;

export async function selectPuzzles(lineIter) {
  const nb = Math.ceil((MAX_RATING - MIN_RATING) / BUCKET);
  const cand = Object.fromEntries(THEMES.map(t => [t, Array.from({ length: nb }, () => [])]));
  let header = true;
  for await (const line of lineIter) {
    if (header) { header = false; if (line.startsWith('PuzzleId')) continue; }
    const [id, fen, moves, rating, , popularity, plays, themes] = line.split(',');
    const r = +rating;
    if (!(r >= MIN_RATING && r < MAX_RATING) || +popularity < MIN_POPULARITY || +plays < MIN_PLAYS) continue;
    if (moves.split(' ').length > MAX_MOVES) continue;
    const b = Math.floor((r - MIN_RATING) / BUCKET);
    for (const t of themes.split(' ')) {
      const bucket = cand[t]?.[b];
      if (bucket && bucket.length < PER_BUCKET) bucket.push([id, fen, moves, r]);
    }
  }
  const out = {};
  for (const t of THEMES) {
    // Reihum aus den Wertungsbändern ziehen, damit leichte und schwere Aufgaben dabei sind
    const buckets = cand[t].map(b => b.slice()), pick = [];
    while (pick.length < PER_THEME && buckets.some(b => b.length)) {
      for (const b of buckets) if (b.length && pick.length < PER_THEME) pick.push(b.shift());
    }
    out[t] = pick.sort((a, b) => a[3] - b[3] || a[0].localeCompare(b[0]));
  }
  return out;
}

// Die Lichess-Datei besteht aus vielen zstd-Frames mit Sprung-Frames dazwischen (Seekable-Format).
// Der zstd-Stream von Node kommt damit nicht klar, darum Frames selbst trennen und einzeln entpacken.
export function* zstdFrames(buf) {
  let o = 0;
  while (o + 8 <= buf.length) {
    const magic = buf.readUInt32LE(o);
    if ((magic & 0xfffffff0) === 0x184d2a50) { o += 8 + buf.readUInt32LE(o + 4); continue; }
    if (magic !== 0xfd2fb528) throw new Error(`Kein zstd-Frame an Byte ${o}`);
    const start = o, d = buf[o + 4];
    const single = (d >> 5) & 1, fcs = d >> 6;
    o += 5 + (single ? 0 : 1) + [0, 1, 2, 4][d & 3] + [single, 2, 4, 8][fcs];
    for (;;) {
      const h = buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16);
      o += 3 + (((h >> 1) & 3) === 1 ? 1 : h >>> 3);
      if (h & 1) break;
    }
    if ((d >> 2) & 1) o += 4;
    yield buf.subarray(start, o);
  }
}

async function* openLines(file) {
  let chunks;
  if (file.endsWith('.zst')) {
    if (!zlib.zstdDecompressSync) throw new Error('Node mit zstd-Unterstützung nötig (ab 22.15) oder die Datei vorher entpacken');
    chunks = (function* () { for (const f of zstdFrames(fs.readFileSync(file))) yield zlib.zstdDecompressSync(f); })();
  } else chunks = fs.createReadStream(file);
  let rest = '';
  const dec = new TextDecoder();
  for await (const c of chunks) {
    const parts = (rest + dec.decode(c, { stream: true })).split('\n');
    rest = parts.pop();
    yield* parts;
  }
  if (rest) yield rest;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2] || paths.puzzles;
  if (!fs.existsSync(file)) { console.error(`${file} fehlt. Erst: npm run sources -- --puzzles`); process.exit(1); }
  const themes = await selectPuzzles(openLines(file));
  for (const t of THEMES) if (themes[t].length < PER_THEME) console.warn(`Achtung: ${t} hat nur ${themes[t].length} Aufgaben`);
  fs.writeFileSync('public/puzzles.json', JSON.stringify({ themes, source: 'lichess.org Puzzle-Datenbank (CC0)' }));
  console.log('Aufgaben:', THEMES.map(t => `${t} ${themes[t].length}`).join(', '));
}
