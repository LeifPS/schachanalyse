// Erzeugt public/insights/benchmarks.json: Vergleichswerte für die Insights.
// Quelle: die monatliche Lichess-Datenbank (database.lichess.org, CC0). Wir lesen nur
// Partien mit Computeranalyse ([%eval]) und Uhrzeiten ([%clk]), rechnen für jeden
// Spieler dieselben Kennzahlen wie die App (src/app/insights/metrics.js) und speichern
// je Zeitklasse und Wertungsband (100er-Schritte) die Verteilung als Quantile.
//
//   node scripts/gen-benchmarks.mjs                          # lädt den Vormonat (stoppt nach --games)
//   node scripts/gen-benchmarks.mjs --file nov.pgn.zst       # lokale (auch abgeschnittene) Datei
//   Optionen: --source "Text"  --sample 40  --month 2026-11  --games 400000 (Partien mit Analyse)  --out public/insights/benchmarks.json
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Readable, Transform } from 'node:stream';
import { wpOf, gameCounts, emptyCounts, metricsOf, METRICS, timeClassOf, bandOf } from '../src/app/insights/metrics.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => {
  if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]);
  return a;
}, []));
const MAX = +(args.games || 400000);
const OUT = args.out || 'public/insights/benchmarks.json';
const Q = 20; // 21 Stützstellen: 0, 5, …, 100 %
const SAMPLE = +(args.sample || 40); // Partien je Stichproben-Spieler
const SYNTH = 2000;                  // Stichproben-Spieler je Band
const MIN_GAMES = 1500;              // darunter werden Nachbarbänder dazugenommen

// ---- PGN lesen ----
// Lichess-Dateien bestehen aus vielen zstd-Frames, vor jedem steht ein „skippable frame“,
// den zlib nicht kennt. Sein Inhalt ist die Länge des folgenden Frames: Wir reichen nur
// die echten Frames durch. Ohne skippable Frames geht alles unverändert weiter.
function stripSkippable() {
  let buf = Buffer.alloc(0), pass = 0, plain = false;
  return new Transform({
    transform(chunk, _, cb) {
      if (plain) return cb(null, chunk);
      buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
      const out = [];
      while (buf.length) {
        if (pass > 0) {
          const n = Math.min(pass, buf.length);
          out.push(buf.subarray(0, n)); buf = buf.subarray(n); pass -= n;
          continue;
        }
        if (buf.length < 8) break;
        if ((buf.readUInt32LE(0) & 0xfffffff0) !== 0x184d2a50) {
          if (!out.length && buf === chunk) { plain = true; }
          // kein Seek-Format (mehr): Rest unverändert
          out.push(buf); buf = Buffer.alloc(0); plain = true; break;
        }
        const size = buf.readUInt32LE(4);
        if (buf.length < 8 + size) break;
        pass = size === 4 ? buf.readUInt32LE(8) : 0;
        buf = buf.subarray(8 + size);
      }
      cb(null, out.length ? Buffer.concat(out) : undefined);
    },
  });
}

async function* games(input) {
  let buf = '';
  const dec = new TextDecoder();
  try {
    for await (const chunk of input) {
      buf += dec.decode(chunk, { stream: true });
      let k;
      while ((k = buf.indexOf('\n\n[Event ')) >= 0) {
        yield buf.slice(0, k);
        buf = buf.slice(k + 2);
      }
    }
  } catch (e) {
    console.error('Datei endet vorzeitig (abgeschnitten?):', e.message);
  }
}


// Schlanker Brett-Verfolger: Wir brauchen nur das Figurenmaterial je Stellung, und
// chess.js ist für Hunderttausende Partien zu langsam. SAN wird ohne Legalitätsprüfung
// nachgespielt; bei Fesselungs-Mehrdeutigkeit (sehr selten) wird die erste passende Figur genommen.
const VAL = { n: 3, b: 3, r: 5, q: 9 };
const KG = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export class Board {
  constructor() {
    this.sq = new Array(64).fill(null);
    const back = 'rnbqkbnr';
    for (let f = 0; f < 8; f++) {
      this.sq[f] = 'w' + back[f]; this.sq[8 + f] = 'wp';
      this.sq[48 + f] = 'bp'; this.sq[56 + f] = 'b' + back[f];
    }
    this.npm = 62; this.ep = -1;
  }
  canReach(from, to, type) {
    const ff = from % 8, fr = from >> 3, tf = to % 8, tr = to >> 3, df = tf - ff, dr = tr - fr;
    if (type === 'n') return (Math.abs(df) === 1 && Math.abs(dr) === 2) || (Math.abs(df) === 2 && Math.abs(dr) === 1);
    if (type === 'k') return Math.max(Math.abs(df), Math.abs(dr)) === 1;
    const diag = Math.abs(df) === Math.abs(dr) && df !== 0, line = (df === 0) !== (dr === 0);
    if ((type === 'b' && !diag) || (type === 'r' && !line) || (type === 'q' && !diag && !line)) return false;
    const sf = Math.sign(df), sr = Math.sign(dr);
    for (let f = ff + sf, r = fr + sr; f !== tf || r !== tr; f += sf, r += sr) if (this.sq[r * 8 + f]) return false;
    return true;
  }
  // Würde der Zug from→to den eigenen König einem Läufer/Turm/Dame aussetzen?
  pinned(from, to, color) {
    const S = this.sq, save = S[to];
    S[to] = S[from]; S[from] = null;
    const k = S.indexOf(color + 'k');
    let hit = false;
    for (const [df, dr] of KG) {
      for (let f = k % 8 + df, r = (k >> 3) + dr; f >= 0 && f < 8 && r >= 0 && r < 8; f += df, r += dr) {
        const p = S[r * 8 + f];
        if (!p) continue;
        const diag = df && dr;
        if (p[0] !== color && (p[1] === 'q' || p[1] === (diag ? 'b' : 'r'))) hit = true;
        break;
      }
      if (hit) break;
    }
    S[from] = S[to]; S[to] = save;
    return hit;
  }
  play(san, color) {
    const m = san.replace(/[+#!?]/g, '');
    const S = this.sq, home = color === 'w' ? 0 : 56;
    if (m === 'O-O' || m === 'O-O-O') {
      const long = m === 'O-O-O';
      S[home + (long ? 2 : 6)] = color + 'k'; S[home + (long ? 3 : 5)] = color + 'r';
      S[home + 4] = null; S[home + (long ? 0 : 7)] = null;
      this.ep = -1; return true;
    }
    const r = /^([NBRQK])?([a-h])?([1-8])?x?([a-h][1-8])(?:=([NBRQ]))?$/.exec(m);
    if (!r) return false;
    const type = (r[1] || 'P').toLowerCase(), to = (r[4].charCodeAt(0) - 97) + (+r[4][1] - 1) * 8;
    const dfile = r[2] ? r[2].charCodeAt(0) - 97 : -1, drank = r[3] ? +r[3] - 1 : -1;
    let from = -1;
    if (type === 'p') {
      const dir = color === 'w' ? 8 : -8;
      if (dfile >= 0 && dfile !== to % 8) from = to - dir + (dfile - to % 8);
      else from = S[to - dir] === color + 'p' ? to - dir : to - 2 * dir;
      if (to === this.ep && !S[to] && dfile >= 0) S[to - dir] = null; // en passant
      this.ep = Math.abs(to - from) === 16 ? (to + from) / 2 : -1;
    } else {
      const cands = [];
      for (let s = 0; s < 64; s++) {
        if (S[s] !== color + type) continue;
        if (dfile >= 0 && s % 8 !== dfile) continue;
        if (drank >= 0 && s >> 3 !== drank) continue;
        if (this.canReach(s, to, type)) cands.push(s);
      }
      from = cands.length > 1 ? (cands.find(s => !this.pinned(s, to, color)) ?? cands[0]) : (cands[0] ?? -1);
      this.ep = -1;
    }
    if (from < 0 || S[from] == null) return false;
    const cap = S[to];
    if (cap && VAL[cap[1]]) this.npm -= VAL[cap[1]];
    S[to] = r[5] ? color + r[5].toLowerCase() : S[from];
    if (r[5]) this.npm += VAL[r[5].toLowerCase()];
    S[from] = null;
    return true;
  }
}

const HEAD = /^\[(\w+) "(.*)"\]$/gm;
const TOKEN = /\{([^}]*)\}|(\d+\.+)|([KQRBNOa-h][^\s{}]*)/g;
function clockSecs(s) { const p = s.split(':').map(Number); return p[0] * 3600 + p[1] * 60 + p[2]; }

export function parseGame(text) {
  const h = {};
  for (const m of text.matchAll(HEAD)) h[m[1]] = m[2];
  const body = text.slice(text.lastIndexOf(']\n') + 2);
  const moves = [], evals = [], clocks = [];
  for (const m of body.matchAll(TOKEN)) {
    if (m[1] != null) {
      const ev = /%eval ([#\-\d.]+)/.exec(m[1]), ck = /%clk ([\d:]+)/.exec(m[1]);
      if (moves.length) {
        if (ev) evals[moves.length - 1] = ev[1];
        if (ck) clocks[moves.length - 1] = clockSecs(ck[1]);
      }
    } else if (m[3] && !/^(1-0|0-1|1\/2-1\/2)$/.test(m[3])) moves.push(m[3]);
  }
  return { h, moves, evals, clocks };
}

// Weiß-Gewinnchance aus einem Lichess-Eval-Text („0.25“, „#-3“)
function wpFromEval(e) {
  if (e == null) return null;
  if (e[0] === '#') return +e.slice(1) > 0 ? 1 : 0;
  return wpOf(+e * 100);
}

// Eine Partie in zwei Spieler-Datensätze (Weiß, Schwarz) übersetzen
export function recordsOf(g) {
  const { h, moves, evals, clocks } = g;
  if (!moves.length || moves.length < 10) return null;
  const tcm = /^(\d+)\+(\d+)$/.exec(h.TimeControl || '');
  if (!tcm) return null;
  const tc = { base: +tcm[1], inc: +tcm[2] };
  const tclass = timeClassOf(tc);
  if (!tclass) return null;
  // Analyse muss (fast) vollständig sein
  let have = 0;
  for (let i = 0; i < moves.length; i++) if (evals[i] != null) have++;
  if (have < moves.length - 1) return null;
  const npm = [];
  const wins = [wpOf(20)];
  const board = new Board();
  for (let i = 0; i < moves.length; i++) {
    npm.push(board.npm);
    const color = i % 2 === 0 ? 'w' : 'b';
    if (!board.play(moves[i], color)) return null;
    let w = wpFromEval(evals[i]);
    // Ohne Bewertung nach dem letzten Zug: Matt (SAN endet auf #) oder unbekannt
    if (w == null && i === moves.length - 1 && moves[i].includes('#')) w = color === 'w' ? 1 : 0;
    wins.push(w);
  }
  const res = h.Result;
  const timeout = (h.Termination || '') === 'Time forfeit';
  const out = [];
  for (const side of ['w', 'b']) {
    const score = res === '1/2-1/2' ? 0.5 : res === '1-0' ? (side === 'w' ? 1 : 0) : res === '0-1' ? (side === 'b' ? 1 : 0) : null;
    if (score == null) return null;
    const elo = +(side === 'w' ? h.WhiteElo : h.BlackElo);
    if (!elo) continue;
    const name = side === 'w' ? h.White : h.Black;
    out.push({
      name, elo, tclass,
      counts: gameCounts({ wins, side, npm, clocks, tc, score, timeout: timeout && score === 0 }),
    });
  }
  return out;
}

function quantiles(vals) {
  const a = vals.slice().sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i <= Q; i++) {
    const p = (a.length - 1) * i / Q, lo = Math.floor(p), f = p - lo;
    const v = a[lo] + (a[Math.min(lo + 1, a.length - 1)] - a[lo]) * f;
    out.push(+v.toPrecision(4));
  }
  return out;
}

async function main() {
  let input;
  if (args.file) input = fs.createReadStream(args.file);
  else {
    const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1);
    const month = args.month || d.toISOString().slice(0, 7);
    const url = `https://database.lichess.org/standard/lichess_db_standard_rated_${month}.pgn.zst`;
    console.log('Lade', url);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    input = Readable.fromWeb(r.body);
  }
  const dec = zlib.createZstdDecompress();
  dec.on('error', () => {});
  const stream = input.pipe(stripSkippable()).pipe(dec);

  // Je Zeitklasse und Band: die Rohzahlen jeder einzelnen Spieler-Partie
  const KEYS = Object.keys(emptyCounts());
  const pool = {}; // tclass → band → [Float64Array]
  let seen = 0, used = 0;
  const t0 = Date.now();
  for await (const text of games(stream)) {
    seen++;
    if (!text.includes('%eval')) continue;
    const recs = recordsOf(parseGame(text));
    if (!recs) continue;
    used++;
    for (const r of recs) {
      const band = bandOf(r.elo);
      ((pool[r.tclass] ||= {})[band] ||= []).push(Float64Array.from(KEYS, k => r.counts[k]));
    }
    if (used % 20000 === 0) console.log(`${used} analysierte Partien (${seen} gelesen, ${Math.round((Date.now() - t0) / 1000)} s)`);
    if (used >= MAX) break;
  }
  input.destroy?.();
  console.log(`Fertig: ${used} analysierte Partien von ${seen} gelesenen`);

  // Analysierte Partien pro Spieler gibt es in einem Monat nur wenige. Darum bilden wir
  // „Stichproben-Spieler“: je SAMPLE zufällige Partien aus derselben Zeitklasse und demselben
  // Band, so wie die App die letzten Partien eines Nutzers zusammenfasst. Über viele solcher
  // Stichproben ergibt sich die Verteilung, gegen die das Perzentil gerechnet wird.
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const bands = {};
  for (const [tclass, t] of Object.entries(pool)) {
    bands[tclass] = {};
    for (const band of Object.keys(t).map(Number).sort((x, y) => x - y)) {
      let recs = t[band], spread = 0;
      for (const d of [100, 200]) {
        if (recs.length >= MIN_GAMES) break;
        recs = recs.concat(t[band - d] || [], t[band + d] || []);
        spread = d;
      }
      if (recs.length < MIN_GAMES / 4) continue;
      const vals = {};
      for (let s = 0; s < SYNTH; s++) {
        const sum = new Float64Array(KEYS.length);
        for (let g = 0; g < SAMPLE; g++) {
          const r = recs[Math.floor(rnd() * recs.length)];
          for (let k = 0; k < sum.length; k++) sum[k] += r[k];
        }
        const m = metricsOf(Object.fromEntries(KEYS.map((k, i) => [k, sum[i]])));
        for (const [k, def] of Object.entries(METRICS)) if (m[k].v != null && m[k].n >= def.min) (vals[k] ||= []).push(m[k].v);
      }
      const entry = { games: t[band].length };
      if (spread) entry.pooled = spread;
      for (const k of Object.keys(METRICS)) if ((vals[k]?.length || 0) >= SYNTH / 4) entry[k] = quantiles(vals[k]);
      bands[tclass][band] = entry;
    }
  }
  const out = {
    version: 1,
    generated: new Date().toISOString().slice(0, 10),
    source: args.source || (args.file ? path.basename(args.file) : `database.lichess.org ${args.month || 'Vormonat'}`),
    games: used,
    sample: SAMPLE,
    note: 'Quantile (0, 5, …, 100 %) je Kennzahl über Stichproben von je `sample` Partien gleicher Zeitklasse und Lichess-Wertung. Erzeugt mit scripts/gen-benchmarks.mjs.',
    bands,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  console.log(`Geschrieben: ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e); process.exit(1); });
