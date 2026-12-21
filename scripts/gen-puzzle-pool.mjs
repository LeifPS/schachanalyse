// Erzeugt den großen Aufgaben-Pool für die Puzzle-Modi (src/app/puzzles/) als
// kleine statische Häppchen unter public/puzzles/:
//   index.json        Themen-Liste, Anzahl je Häppchen, Verteilung der Löser-Wertungen (für das Perzentil)
//   r<band>.json      gemischte Aufgaben je 100er-Wertungsband (Rush, Wertungs-Aufgaben, Blind, Visualisierung)
//   t-<thema>.json    Aufgaben je Thema über alle Wertungen (freie Themenwahl, Mattbilder-Karten)
//   daily.json        Tagesrätsel in fester Reihenfolge (ein Eintrag je Tag)
// Eine Aufgabe ist [id, fen, züge, wertung, themen], themen = Indizes in index.themes.
// Wie bei Lichess ist der erste Zug der des Gegners, danach folgt die Lösung.
// Quelle: Lichess-Aufgaben-Datenbank (CC0), vorher `npm run sources -- --puzzles`.
// Aufruf: node scripts/gen-puzzle-pool.mjs [Datei.csv | Datei.csv.zst] [--out public/puzzles]
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { Transform } from 'node:stream';
import { paths } from './sources.mjs';

export const BAND = 100, MIN_R = 400, MAX_R = 3000;
export const PER_BAND = 800;     // Aufgaben je Wertungsband
export const PER_THEME = 400;    // Aufgaben je Thema
export const DAILY = 1100;       // Tagesrätsel, reicht für 3 Jahre
export const MIN_THEME = 60;     // Themen mit weniger Aufgaben fallen weg
const CDF_STEP = 25;
// Themen, die nichts über die Aufgabe sagen, werden nicht gespeichert
const SKIP_THEMES = new Set(['master', 'masterVsMaster', 'superGM', 'puzzleDownloadInformation', 'playerGames']);

// Deterministischer Zufall je Aufgaben-ID: gleiche Datenbank → gleiche Auswahl
export function idHash(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}

// Behält die k Einträge mit dem kleinsten Hash, ohne alles im Speicher zu halten
class Sample {
  constructor(k) { this.k = k; this.a = []; }
  add(h, v) { this.a.push([h, v]); if (this.a.length > this.k * 3) this.trim(); }
  trim() { this.a.sort((x, y) => x[0] - y[0]); this.a.length = Math.min(this.a.length, this.k); }
  values() { this.trim(); return this.a.map(x => x[1]); }
}

export function parseRow(line) {
  const [id, fen, moves, rating, rd, popularity, plays, themes] = line.split(',');
  return { id, fen, moves, rating: +rating, rd: +rd, popularity: +popularity, plays: +plays, themes: (themes || '').split(' ').filter(t => t && !SKIP_THEMES.has(t)) };
}

// Gute Aufgaben: beliebt, oft genug gespielt, Wertung sicher, nicht zu lang
export function goodPuzzle(p, { minPop = 80, minPlays = 150, maxRd = 90, maxMoves = 12 } = {}) {
  if (!(p.rating >= MIN_R && p.rating < MAX_R)) return false;
  if (p.popularity < minPop || p.plays < minPlays || p.rd > maxRd) return false;
  return p.moves.split(' ').length <= maxMoves;
}

export async function buildPool(lineIter, opts = {}) {
  const perBand = opts.perBand ?? PER_BAND, perTheme = opts.perTheme ?? PER_THEME, daily = opts.daily ?? DAILY, minTheme = opts.minTheme ?? MIN_THEME;
  const nb = Math.ceil((MAX_R - MIN_R) / BAND);
  const bands = Array.from({ length: nb }, () => new Sample(perBand));
  // Je Thema reihum über Wertungsbänder, damit leichte und schwere Aufgaben dabei sind
  const themeBands = new Map();
  const themeCount = new Map();
  const dailyS = new Sample(daily);
  const cdf = new Map();
  let total = 0, header = true;
  for await (const line of lineIter) {
    if (header) { header = false; if (line.startsWith('PuzzleId')) continue; }
    if (!line) continue;
    const p = parseRow(line);
    if (!p.id || !p.fen) continue;
    // Verteilung der Löser: jede gespielte Aufgabe zählt mit ihrer Wertung (Aufgaben werden nach Löser-Wertung zugeteilt)
    if (p.plays > 0 && p.rating > 0) { const k = Math.floor(p.rating / CDF_STEP) * CDF_STEP; cdf.set(k, (cdf.get(k) || 0) + p.plays); }
    if (!goodPuzzle(p)) continue;
    total++;
    const h = idHash(p.id), b = Math.floor((p.rating - MIN_R) / BAND);
    const item = [p.id, p.fen, p.moves, p.rating, p.themes];
    bands[b].add(h, item);
    for (const t of p.themes) {
      themeCount.set(t, (themeCount.get(t) || 0) + 1);
      let tb = themeBands.get(t);
      if (!tb) themeBands.set(t, tb = Array.from({ length: nb }, () => new Sample(Math.ceil(perTheme / 6))));
      tb[b].add(h, item);
    }
    // Tagesrätsel: sehr beliebt, mittlere Wertung, kurz genug fürs Handy
    if (p.popularity >= 93 && p.plays >= 2000 && p.rating >= 1300 && p.rating < 2100 && p.moves.split(' ').length <= 8) dailyS.add(idHash('d' + p.id), item);
  }

  const themes = [...themeCount.entries()].filter(([, n]) => n >= minTheme).map(([t]) => t).sort();
  const tIdx = new Map(themes.map((t, i) => [t, i]));
  const enc = ([id, fen, moves, rating, th]) => [id, fen, moves, rating, th.filter(t => tIdx.has(t)).map(t => tIdx.get(t))];
  const byRating = (a, b) => a[3] - b[3] || (a[0] < b[0] ? -1 : 1);

  const files = {};
  const bandInfo = [];
  bands.forEach((s, i) => {
    const v = s.values().map(enc).sort(byRating);
    if (!v.length) return;
    const lo = MIN_R + i * BAND;
    files[`r${lo}.json`] = v;
    bandInfo.push([lo, v.length]);
  });
  const themeInfo = {};
  for (const t of themes) {
    const tb = themeBands.get(t).map(s => s.values());
    const pick = [];
    while (pick.length < perTheme && tb.some(x => x.length)) for (const x of tb) if (x.length && pick.length < perTheme) pick.push(x.shift());
    files[`t-${t}.json`] = pick.map(enc).sort(byRating);
    themeInfo[t] = pick.length;
  }
  // Tagesrätsel in Zufallsreihenfolge (Hash), nicht nach Wertung sortiert
  files['daily.json'] = dailyS.values().map(enc);

  // Kumulierte Verteilung in 25er-Schritten: cdf[i] = Anteil der Löser unter MIN_CDF + i*25
  const keys = [...cdf.keys()].sort((a, b) => a - b);
  const sum = keys.reduce((a, k) => a + cdf.get(k), 0) || 1;
  let acc = 0;
  const lo = keys[0] ?? 0, hi = keys.at(-1) ?? 0;
  const dist = [];
  for (let k = lo; k <= hi; k += CDF_STEP) { dist.push(+(acc / sum).toFixed(4)); acc += cdf.get(k) || 0; }

  const index = {
    v: 1, source: 'lichess.org Puzzle-Datenbank (CC0)', total,
    themes, themeCount: themeInfo, bands: bandInfo, band: BAND, daily: files['daily.json'].length,
    cdf: { from: lo, step: CDF_STEP, p: dist },
  };
  return { index, files };
}

// Die Lichess-Datei ist mit pzstd gepackt: vor jedem Rahmen steht ein
// „skippable frame“ mit der Länge des folgenden Rahmens. Node bricht an
// diesen Rahmen ab, deshalb werden sie hier herausgefiltert.
export function stripSkippable() {
  let buf = Buffer.alloc(0), pass = 0, raw = false;
  return new Transform({
    transform(chunk, _, done) {
      if (raw) return done(null, chunk);
      buf = Buffer.concat([buf, chunk]);
      const out = [];
      for (;;) {
        if (pass > 0) {
          const n = Math.min(pass, buf.length);
          if (!n) break;
          out.push(buf.subarray(0, n)); buf = buf.subarray(n); pass -= n;
          continue;
        }
        if (buf.length < 8) break;
        if ((buf.readUInt32LE(0) & 0xfffffff0) !== 0x184d2a50) { raw = true; out.push(buf); buf = Buffer.alloc(0); break; }
        const size = buf.readUInt32LE(4);
        if (buf.length < 8 + size) break;
        if (size === 4) pass = buf.readUInt32LE(8);
        buf = buf.subarray(8 + size);
      }
      done(null, out.length ? Buffer.concat(out) : undefined);
    },
    flush(done) { done(null, buf.length && !pass ? undefined : undefined); },
  });
}

function openLines(file) {
  let stream = fs.createReadStream(file);
  if (file.endsWith('.zst')) {
    if (!zlib.createZstdDecompress) throw new Error('Node mit zstd-Unterstützung nötig (ab 22.15) oder die Datei vorher entpacken');
    stream = stream.pipe(stripSkippable()).pipe(zlib.createZstdDecompress());
  }
  return readline.createInterface({ input: stream, crlfDelay: Infinity });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--out');
  const out = oi >= 0 ? args.splice(oi, 2)[1] : 'public/puzzles';
  const file = args[0] || paths.puzzles;
  if (!fs.existsSync(file)) { console.error(`${file} fehlt. Erst: npm run sources -- --puzzles`); process.exit(1); }
  const { index, files } = await buildPool(openLines(file));
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  for (const [name, v] of Object.entries(files)) fs.writeFileSync(path.join(out, name), JSON.stringify(v));
  fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(index));
  const size = Object.keys(files).reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0);
  console.log(`Aufgaben-Pool: ${index.total} geeignete Aufgaben, ${Object.keys(files).length} Dateien, ${(size / 1e6).toFixed(1)} MB, ${index.themes.length} Themen, ${index.daily} Tagesrätsel`);
}
