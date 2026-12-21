// Erzeugt public/lines.json (Eröffnungen lernen): [[ECO, Name, "SAN-Züge"], …]
// Quelle: lichess-org/chess-openings (CC0), vorher `npm run sources`.
import fs from 'node:fs';
import { Chess } from 'chess.js';
import { paths } from './sources.mjs';
import { readOpenings } from './opening-names.mjs';

const dir = process.env.OPEN_DIR || paths.openings;
const lines = [];
for (const { eco, name, pgn } of readOpenings(dir)) {
  const c = new Chess();
  try { c.loadPgn(pgn); } catch { continue; }
  lines.push([eco, name, c.history().join(' ')]);
}
fs.writeFileSync('public/lines.json', JSON.stringify(lines));
console.log('Linien:', lines.length);
