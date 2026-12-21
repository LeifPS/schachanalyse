// Lädt alle externen Quellen, die der Build braucht, nach .sources/ (nicht im Repo).
// Aufruf: npm run sources            (Stockfish, Figuren, Eröffnungen)
//         npm run sources -- --puzzles   (zusätzlich die Lichess-Aufgaben-Datenbank, ca. 300 MB)
// Versionen sind fest eingetragen, damit der Build reproduzierbar bleibt.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const SRC = path.resolve(process.env.SOURCES_DIR || '.sources');
export const STOCKFISH_VERSION = '19.0.1'; // npm-Paket "stockfish" (nmrugg/stockfish.js), Stand im Repo
export const PIECE_SETS = ['staunty', 'gioco', 'maestro', 'cardinal', 'caliente', 'california', 'chessnut', 'cburnett'];
const LILA_REF = process.env.LILA_REF || 'master';
const OPENINGS_REF = process.env.OPENINGS_REF || 'master';
const PUZZLE_URL = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';

// Pfade, die build.mjs und die Generatoren benutzen
export const paths = {
  stockfish: path.join(SRC, `stockfish-${STOCKFISH_VERSION}`, 'package', 'bin'),
  pieces: path.join(SRC, 'lila-pieces'),
  openings: path.join(SRC, 'chess-openings'),
  puzzles: path.join(SRC, 'lichess_db_puzzle.csv.zst'),
};

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.part';
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, file);
}

async function stockfish(force) {
  const dir = path.join(SRC, `stockfish-${STOCKFISH_VERSION}`);
  if (!force && fs.existsSync(path.join(paths.stockfish, 'stockfish-19.wasm'))) return;
  const tgz = path.join(SRC, `stockfish-${STOCKFISH_VERSION}.tgz`);
  await download(`https://registry.npmjs.org/stockfish/-/stockfish-${STOCKFISH_VERSION}.tgz`, tgz);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('tar', ['xzf', tgz, '-C', dir]);
  fs.rmSync(tgz);
  console.log('Stockfish', STOCKFISH_VERSION);
}

async function pieces(force) {
  let n = 0;
  for (const set of PIECE_SETS) for (const c of 'wb') for (const p of 'KQRBNP') {
    const file = path.join(paths.pieces, set, `${c}${p}.svg`);
    if (!force && fs.existsSync(file)) continue;
    await download(`https://raw.githubusercontent.com/lichess-org/lila/${LILA_REF}/public/piece/${set}/${c}${p}.svg`, file);
    n++;
  }
  if (n) console.log('Figuren:', n, 'Dateien');
}

async function openings(force) {
  for (const f of 'abcde') {
    const file = path.join(paths.openings, `${f}.tsv`);
    if (!force && fs.existsSync(file)) continue;
    await download(`https://raw.githubusercontent.com/lichess-org/chess-openings/${OPENINGS_REF}/${f}.tsv`, file);
  }
  console.log('Eröffnungen geladen');
}

async function puzzles(force) {
  if (!force && fs.existsSync(paths.puzzles)) return;
  console.log('Lade Aufgaben-Datenbank (groß, dauert etwas) …');
  await download(PUZZLE_URL, paths.puzzles);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Set(process.argv.slice(2));
  const force = args.has('--force');
  fs.mkdirSync(SRC, { recursive: true });
  await stockfish(force);
  await pieces(force);
  await openings(force);
  if (args.has('--puzzles')) await puzzles(force);
  console.log('Quellen in', SRC);
}
