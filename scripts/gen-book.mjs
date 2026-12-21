// Baut das Eröffnungsbuch (Explorer) aus der Lichess-Partiendatenbank (CC0).
//
//   curl -s https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst \
//     | zstd -dc | node scripts/gen-book.mjs --games 3000000
//
// Schneller: mehrere Monate parallel über benannte Pipes (--in /tmp/a --in /tmp/b …),
// denn der Download ist pro Verbindung der Engpass.
//
// Ablauf:
//  1. PGN lesen (stdin oder --in), gewertete Blitz-, Schnell- und klassische Partien
//     behalten, je Partie Band, Ergebnis und die ersten --plies Züge in eine
//     Zwischendatei schreiben (--cache, sonst im Temp-Ordner). Mit --from-cache
//     wird Schritt 1 übersprungen.
//  2. In --passes Durchgängen exakt zählen; jeder Durchgang kümmert sich nur um
//     einen Teil der Häppchen, damit der Speicher reicht.
// Ausgabe nach --out (Standard public/book/):
//   meta.json          Bänder, Anzahl Partien, Quelle
//   <shard>.json       { <id>: [[uci, w0,d0,l0, w1,d1,l1, …], …] }
// id/shard kommen aus src/app/explorer/key.js (gleich wie in der App).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { bookKey, posHash, bandOfLichess, BANDS, SHARDS } from '../src/app/explorer/key.js';

const NB = BANDS.length;
const RES = { '1-0': 0, '1/2-1/2': 1, '0-1': 2 };

// ---------- Hauptprozess ----------
async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const MAX = +arg('games', 3e6), PLIES = +arg('plies', 22), MIN = +arg('min', 8);
  const PASSES = Math.max(1, +arg('passes', 4));
  const OUT = arg('out', 'public/book'), SRC = arg('source', 'Lichess-Datenbank');
  const nW = Math.max(1, Math.min(+arg('workers', os.cpus().length - 1), 8));
  const fromCache = arg('from-cache');
  const CACHE = fromCache || arg('cache', path.join(os.tmpdir(), `book-games-${process.pid}.txt`));
  const t0 = Date.now();

  // 1) PGN -> Zwischendatei: "<band><res> san san …" je Zeile
  let games = 0;
  if (!fromCache) {
    const ins = process.argv.flatMap((a, i) => (a === '--in' ? [process.argv[i + 1]] : []));
    const inputs = ins.length ? ins.map(f => fs.createReadStream(f)) : [process.stdin];
    const out = fs.createWriteStream(CACHE);
    const per = Math.ceil(MAX / inputs.length);
    await Promise.all(inputs.map(async input => {
      const rl = readline.createInterface({ input, crlfDelay: Infinity });
      let h = {}, inMoves = false, mine = 0;
      for await (const line of rl) {
        if (mine >= per || games >= MAX) break;
        if (line.startsWith('[')) {
          if (inMoves) { h = {}; inMoves = false; }
          const m = /^\[(\w+) "(.*)"\]$/.exec(line);
          if (m) h[m[1]] = m[2];
        } else if (line.trim() && h.Event) {
          inMoves = true;
          const g = pick(h, line, PLIES);
          if (g && !out.write(g + '\n')) await new Promise(r => out.once('drain', r));
          if (g) { mine++; games++; if (games % 100000 === 0) console.error(`${games} Partien gelesen (${((Date.now() - t0) / 1000).toFixed(0)} s)`); }
          h = {};
        }
      }
      rl.close(); input.destroy?.();
    }));
    await new Promise(r => out.end(r));
    console.error(`Gelesen: ${games} Partien in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }

  // 2) Exakt zählen, je Durchgang eine Gruppe von Häppchen
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  let kept = 0, moves = 0, bytes = 0, counted = 0;
  for (let pass = 0; pass < PASSES; pass++) {
    const workers = Array.from({ length: nW }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { PLIES, pass, PASSES } }));
    const inflight = new Array(nW).fill(0);
    const waiters = [];
    workers.forEach((w, i) => w.on('message', m => { if (m.done) { inflight[i]--; waiters.shift()?.(); } }));
    const send = async b => {
      while (inflight.every(n => n >= 4)) await new Promise(r => waiters.push(r));
      const i = inflight.indexOf(Math.min(...inflight));
      inflight[i]++;
      workers[i].postMessage({ lines: b });
    };
    const rl = readline.createInterface({ input: fs.createReadStream(CACHE), crlfDelay: Infinity });
    let b = [], n = 0;
    for await (const line of rl) { if (!line) continue; b.push(line); n++; if (b.length >= 2000) { await send(b); b = []; } }
    if (b.length) await send(b);
    counted = n;
    // Ergebnisse einsammeln und je Häppchen schreiben
    const shards = new Map();
    await Promise.all(workers.map(w => new Promise(res => {
      w.on('message', m => {
        if (!m.result) return;
        for (const [id, shard, mv] of m.result) {
          let s = shards.get(shard);
          if (!s) shards.set(shard, (s = new Map()));
          let e = s.get(id);
          if (!e) s.set(id, (e = new Map()));
          for (const r of mv) { const cur = e.get(r[0]); if (!cur) e.set(r[0], r); else for (let k = 1; k < r.length; k++) cur[k] += r[k]; }
        }
        w.terminate(); res();
      });
      w.postMessage({ finish: true });
    })));
    for (let sh = pass; sh < SHARDS; sh += PASSES) {
      const obj = {};
      for (const [id, e] of shards.get(sh) || []) {
        const arr = [...e.values()];
        const tot = arr.reduce((s, m) => s + sum(m), 0);
        if (tot < MIN) continue;
        const keep = arr.filter(m => sum(m) >= Math.max(2, tot * 0.005)).sort((a, c) => sum(c) - sum(a));
        if (!keep.length) continue;
        obj[id] = keep; kept++; moves += keep.length;
      }
      const t = JSON.stringify(obj);
      bytes += t.length;
      fs.writeFileSync(`${OUT}/${sh}.json`, t);
    }
    console.error(`Durchgang ${pass + 1}/${PASSES} fertig (${((Date.now() - t0) / 1000).toFixed(0)} s), bisher ${kept} Stellungen`);
  }
  if (!fromCache && !process.argv.includes('--cache')) fs.rmSync(CACHE, { force: true });
  const meta = { v: 1, games: counted, plies: PLIES, min: MIN, shards: SHARDS, bands: BANDS, source: SRC, built: new Date().toISOString().slice(0, 10) };
  fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta));
  console.error(`Stellungen: ${kept}, Züge: ${moves}, ${(bytes / 1e6).toFixed(1)} MB in ${SHARDS} Dateien`);
}

const sum = m => { let s = 0; for (let k = 1; k < m.length; k++) s += m[k]; return s; };

const TC = /^Rated (Blitz|Rapid|Classical) /;
function pick(h, moves, plies) {
  if (!TC.test(h.Event || '')) return null;
  const we = +h.WhiteElo, be = +h.BlackElo;
  if (!we || !be) return null;
  const res = RES[h.Result];
  if (res == null) return null;
  // Kommentare, Zugnummern und Ergebnis entfernen
  const sans = moves.replace(/\{[^}]*\}/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)
    .filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).slice(0, plies).map(t => t.replace(/[?!]+$/, ''));
  if (sans.length < 2) return null;
  return `${bandOfLichess((we + be) / 2)}${res} ${sans.join(' ')}`;
}

// ---------- Worker: Partien nachspielen und zählen (nur Häppchen dieses Durchgangs) ----------
async function worker() {
  const { Chess } = await import('chessops/chess');
  const { makeFen } = await import('chessops/fen');
  const { parseSan } = await import('chessops/san');
  const { makeUci } = await import('chessops/util');
  const { PLIES, pass, PASSES } = workerData;
  const table = new Map(); // id -> { s: shard, m: Map(uci -> Int32Array(NB*3)) }
  parentPort.on('message', msg => {
    if (msg.finish) {
      const out = [];
      for (const [id, e] of table) out.push([id, e.s, [...e.m.entries()].map(([u, a]) => [u, ...a])]);
      table.clear();
      parentPort.postMessage({ result: out });
      return;
    }
    for (const line of msg.lines) {
      const band = +line[0], res = +line[1];
      const sans = line.slice(3).split(' ');
      const pos = Chess.default();
      for (let p = 0; p < sans.length && p < PLIES; p++) {
        const san = sans[p];
        const mv = parseSan(pos, san);
        if (!mv) break;
        const { id, shard } = posHash(bookKey(makeFen(pos.toSetup())));
        if (shard % PASSES === pass) {
          let e = table.get(id);
          if (!e) table.set(id, (e = { s: shard, m: new Map() }));
          // chessops schreibt Rochade als König-schlägt-Turm (e1h1); die App nutzt e1g1/e1c1
          const r = pos.turn === 'white' ? '1' : '8';
          const u = san.startsWith('O-O') ? `e${r}${san.startsWith('O-O-O') ? 'c' : 'g'}${r}` : makeUci(mv);
          let a = e.m.get(u);
          if (!a) e.m.set(u, (a = new Int32Array(NB * 3)));
          a[band * 3 + res]++;
        }
        pos.play(mv);
      }
    }
    parentPort.postMessage({ done: true });
  });
}

if (isMainThread) await main();
else worker();
