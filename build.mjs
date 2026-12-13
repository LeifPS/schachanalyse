// Build: bündelt die App, kopiert Engine/Schriften, teilt den großen Stockfish
// in < 25 MiB große Stücke (Cloudflare-Asset-Limit) und baut die Eröffnungsdatenbank.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { Chess } from 'chess.js';

const OUT = 'public';
const SF = process.env.SF_DIR || '/tmp/sfpkg/package/bin';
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
const PIECE_SETS = ['staunty', 'gioco', 'maestro', 'cardinal', 'caliente', 'california', 'chessnut', 'cburnett'];
const LILA = process.env.LILA_PIECES || '/tmp/ext/lila/public/piece';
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
  const dir = process.env.OPEN_DIR || '/tmp/ext/chess-openings';
  const de = [
    [/\bDefense\b/g, 'Verteidigung'], [/\bOpening\b/g, 'Eröffnung'], [/\bVariation\b/g, 'Variante'],
    [/\bAttack\b/g, 'Angriff'], [/\bGame\b/g, 'Partie'], [/\bDeclined\b/g, 'abgelehnt'],
    [/\bAccepted\b/g, 'angenommen'], [/\bSicilian\b/g, 'Sizilianische'], [/\bFrench\b/g, 'Französische'],
    [/\bItalian\b/g, 'Italienische'], [/\bSpanish\b/g, 'Spanische'], [/\bRuy Lopez\b/g, 'Spanische Partie'],
    [/\bQueen's Gambit\b/g, 'Damengambit'], [/\bKing's Gambit\b/g, 'Königsgambit'], [/\bKing's Indian\b/g, 'Königsindische'],
    [/\bQueen's Indian\b/g, 'Damenindische'], [/\bQueen's Pawn\b/g, 'Damenbauern'], [/\bKing's Pawn\b/g, 'Königsbauern'],
    [/\bScotch\b/g, 'Schottische'], [/\bEnglish\b/g, 'Englische'], [/\bDutch\b/g, 'Holländische'],
    [/\bScandinavian\b/g, 'Skandinavische'], [/\bRussian\b/g, 'Russische'], [/\bVienna\b/g, 'Wiener'],
    [/\bFour Knights\b/g, 'Vierspringer'], [/\bThree Knights\b/g, 'Dreispringer'], [/\bTwo Knights\b/g, 'Zweispringer'],
    [/\bExchange\b/g, 'Abtausch'], [/\bMain Line\b/g, 'Hauptvariante'], [/\bSystem\b/g, 'System'],
  ];
  const tr = s => de.reduce((a, [r, t]) => a.replace(r, t), s);
  const map = {};
  for (const f of ['a', 'b', 'c', 'd', 'e']) {
    const lines = fs.readFileSync(path.join(dir, `${f}.tsv`), 'utf8').trim().split('\n').slice(1);
    for (const line of lines) {
      const [eco, name, pgn] = line.split('\t');
      const c = new Chess();
      try { c.loadPgn(pgn); } catch { continue; }
      const key = c.fen().split(' ').slice(0, 3).join(' ');
      // Längere (spezifischere) Namen gewinnen nicht automatisch; erster Eintrag je Stellung bleibt
      if (!map[key]) map[key] = [eco, tr(name)];
    }
  }
  fs.writeFileSync(`${OUT}/openings.json`, JSON.stringify(map));
  console.log('Eröffnungen:', Object.keys(map).length);
}
console.log('Build fertig');
