// Build: bündelt die App, kopiert Engine/Schriften, teilt den großen Stockfish
// in < 25 MiB große Stücke (Cloudflare-Asset-Limit) und baut die Eröffnungsdatenbank.
import { build } from 'esbuild';
import fs from 'node:fs';
import { Chess } from 'chess.js';
import { paths, PIECE_SETS } from './scripts/sources.mjs';
import { readOpenings } from './scripts/opening-names.mjs';

const OUT = 'public';
// Externe Quellen kommen aus .sources/ (npm run sources), per Umgebungsvariable überschreibbar
const SF = process.env.SF_DIR || paths.stockfish;
const PART = 20 * 1024 * 1024;
const args = new Set(process.argv.slice(2));

fs.mkdirSync(`${OUT}/engine/full`, { recursive: true });
fs.mkdirSync(`${OUT}/fonts`, { recursive: true });

// 1) App bündeln
await build({
  entryPoints: ['src/app/main.js'],
  bundle: true, minify: true, format: 'esm', target: 'es2020',
  outfile: `${OUT}/app.js`, legalComments: 'none',
});

// 2) CSS: Chessground-Basis + Figuren + eigenes CSS
const cg = 'node_modules/@lichess-org/chessground/assets';
const css = [
  fs.readFileSync(`${cg}/chessground.base.css`, 'utf8'),
  fs.readFileSync(`${cg}/chessground.cburnett.css`, 'utf8')
    .replace(/\.cg-wrap piece\.([a-z]+)\.([a-z]+) \{/g, '.cg-wrap piece.$1.$2, .pc.$1.$2 {'),
  fs.readFileSync('src/styles.css', 'utf8'),
].join('\n');
fs.writeFileSync(`${OUT}/style.css`, css);

// 3) Schrift (Inter, selbst gehostet wegen COEP)
fs.copyFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', `${OUT}/fonts/inter.woff2`);

// 3b) Figurensets (frei lizenziert, aus lichess-org/lila) + CSS je Set
const LILA = process.env.LILA_PIECES || paths.pieces;
if (args.has('--pieces') || !fs.existsSync(`${OUT}/pieces/staunty/wK.svg`)) {
  for (const set of PIECE_SETS) {
    fs.mkdirSync(`${OUT}/pieces/${set}`, { recursive: true });
    for (const c of 'wb') for (const p of 'KQRBNP') fs.copyFileSync(`${LILA}/${set}/${c}${p}.svg`, `${OUT}/pieces/${set}/${c}${p}.svg`);
  }
}
{
  const names = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' };
  let pcss = '';
  for (const set of PIECE_SETS) for (const c of 'wb') for (const p of 'KQRBNP') {
    const sel = `${names[p]}.${c === 'w' ? 'white' : 'black'}`;
    pcss += `body[data-pieces="${set}"] .cg-wrap piece.${sel}, body[data-pieces="${set}"] .pc.${sel} { background-image: url(/pieces/${set}/${c}${p}.svg); }\n`;
  }
  fs.appendFileSync(`${OUT}/style.css`, '\n/* Figurensets */\n' + pcss);
}

// 3c) Flaggen (flag-icons, MIT)
if (args.has('--flags') || !fs.existsSync(`${OUT}/flags/de.svg`)) {
  fs.mkdirSync(`${OUT}/flags`, { recursive: true });
  for (const f of fs.readdirSync('node_modules/flag-icons/flags/4x3')) fs.copyFileSync(`node_modules/flag-icons/flags/4x3/${f}`, `${OUT}/flags/${f}`);
}

// 4) Engine
if (args.has('--engine') || !fs.existsSync(`${OUT}/engine/full/manifest.json`)) {
  fs.copyFileSync(`${SF}/stockfish-19.js`, `${OUT}/engine/stockfish-19.js`);
  fs.copyFileSync(`${SF}/stockfish-19-lite-single.js`, `${OUT}/engine/stockfish-19-lite-single.js`);
  fs.copyFileSync(`${SF}/stockfish-19-lite-single.wasm`, `${OUT}/engine/stockfish-19-lite-single.wasm`);
  const buf = fs.readFileSync(`${SF}/stockfish-19.wasm`);
  const parts = [];
  for (let i = 0, n = 0; i < buf.length; i += PART, n++) {
    const name = `part${n}.bin`;
    fs.writeFileSync(`${OUT}/engine/full/${name}`, buf.subarray(i, i + PART));
    parts.push({ name, size: Math.min(PART, buf.length - i) });
  }
  const manifest = { total: buf.length, parts };
  fs.writeFileSync(`${OUT}/engine/full/manifest.json`, JSON.stringify(manifest));
  fs.writeFileSync('src/engine-manifest.js', `export default ${JSON.stringify(manifest)};\n`);
  console.log('Engine geteilt:', parts.length, 'Teile,', buf.length, 'Bytes');
}

// 5) Eröffnungen (Lichess chess-openings, CC0) -> Stellung -> [ECO, Name]
if (args.has('--openings') || !fs.existsSync(`${OUT}/openings.json`)) {
  const map = {};
  for (const { eco, name, pgn } of readOpenings(process.env.OPEN_DIR || paths.openings)) {
    const c = new Chess();
    try { c.loadPgn(pgn); } catch { continue; }
    const key = c.fen().split(' ').slice(0, 3).join(' ');
    // Erster Eintrag je Stellung bleibt (längere Namen gewinnen nicht automatisch)
    if (!map[key]) map[key] = [eco, name];
  }
  fs.writeFileSync(`${OUT}/openings.json`, JSON.stringify(map));
  console.log('Eröffnungen:', Object.keys(map).length);
}
console.log('Build fertig');
