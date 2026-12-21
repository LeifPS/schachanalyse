// Erzeugt public/puzzles.json (Lernpfad): je Thema 100 Aufgaben über die Spielstärken verteilt.
// Quelle: Lichess-Aufgaben-Datenbank (CC0), vorher `npm run sources -- --puzzles`.
// Aufruf: node scripts/gen-puzzles.mjs [Datei.csv | Datei.csv.zst]
// Format: { themes: { thema: [[id, fen, züge, wertung], …] }, source }
// Wie bei Lichess ist der erste Zug der Zug des Gegners, danach folgt die Lösung.
import fs from 'node:fs';
import zlib from 'node:zlib';
import readline from 'node:readline';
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

function openLines(file) {
  let stream = fs.createReadStream(file);
  if (file.endsWith('.zst')) {
    if (!zlib.createZstdDecompress) throw new Error('Node mit zstd-Unterstützung nötig (ab 22.15) oder die Datei vorher entpacken');
    stream = stream.pipe(zlib.createZstdDecompress());
  }
  return readline.createInterface({ input: stream, crlfDelay: Infinity });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2] || paths.puzzles;
  if (!fs.existsSync(file)) { console.error(`${file} fehlt. Erst: npm run sources -- --puzzles`); process.exit(1); }
  const themes = await selectPuzzles(openLines(file));
  for (const t of THEMES) if (themes[t].length < PER_THEME) console.warn(`Achtung: ${t} hat nur ${themes[t].length} Aufgaben`);
  fs.writeFileSync('public/puzzles.json', JSON.stringify({ themes, source: 'lichess.org Puzzle-Datenbank (CC0)' }));
  console.log('Aufgaben:', THEMES.map(t => `${t} ${themes[t].length}`).join(', '));
}
