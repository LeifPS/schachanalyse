// Baut das Eröffnungsbuch (Explorer) aus der Lichess-Partiendatenbank (CC0).
//
//   curl -s https://database.lichess.org/standard/lichess_db_standard_rated_2026-11.pgn.zst \
//     | zstd -dc | node scripts/gen-book.mjs --games 4000000
//
// Schneller: mehrere Monate parallel über benannte Pipes, z. B. --in /tmp/a --in /tmp/b
//
// Liest PGN von stdin (oder --in datei.pgn), nimmt gewertete Blitz-, Schnell- und
// klassische Partien, zählt je Stellung (bis --plies Halbzüge) und Wertungsband die
// Züge mit Sieg/Remis/Niederlage und schreibt kleine Häppchen nach public/book/:
//   public/book/meta.json          Bänder, Anzahl Partien, Quelle
//   public/book/<shard>.json       { <id>: [[uci, w0,d0,l0, w1,d1,l1, …], …] }
// id/shard kommen aus src/app/explorer/key.js (gleich wie in der App).
import fs from 'node:fs';
import os from 'node:os';
import readline from 'node:readline';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { bookKey, posHash, bandOfLichess, BANDS, SHARDS } from '../src/app/explorer/key.js';

const NB = BANDS.length;
const W = 1 + NB * 3; // Zug + (w,d,l) je Band

// ---------- Hauptprozess: PGN lesen, Partien verteilen, Ergebnisse zusammenführen ----------
async function main() {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const MAX = +arg('games', 3e6), PLIES = +arg('plies', 22), MIN = +arg('min', 8);
  const OUT = arg('out', 'public/book'), SRC = arg('source', 'Lichess-Datenbank');
  const nW = Math.max(1, Math.min(+arg('workers', os.cpus().length - 1), 8));
  // Mehrere Eingaben (--in a.pgn --in b.pgn, auch benannte Pipes) werden parallel gelesen
  const ins = process.argv.flatMap((a, i) => (a === '--in' ? [process.argv[i + 1]] : []));
  const inputs = ins.length ? ins.map(f => fs.createReadStream(f)) : [process.stdin];

  const workers = Array.from({ length: nW }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { PLIES } }));
  const BATCH = 2000;
  let batch = [], sent = 0, rr = 0, seen = 0;
  const inflight = new Array(nW).fill(0);
  const waiters = [];
  for (const [i, w] of workers.entries()) w.on('message', m => { if (m.done) { inflight[i]--; waiters.shift()?.(); } });
  const flush = async () => {
    if (!batch.length) return;
    const out = batch; batch = [];
    // höchstens 4 offene Pakete je Worker, sonst wächst der Speicher
    while (inflight.every(n => n >= 4)) await new Promise(r => waiters.push(r));
    let i = rr; for (let k = 0; k < nW; k++) { const j = (rr + k) % nW; if (inflight[j] < inflight[i]) i = j; }
    rr = (i + 1) % nW;
    inflight[i]++;
    workers[i].postMessage({ games: out });
    sent += out.length;
    if (sent % 100000 < BATCH) console.error(`${sent} Partien verteilt (${seen} gelesen)`);
  };

  const t0 = Date.now();
  const per = Math.ceil(MAX / inputs.length);
  await Promise.all(inputs.map(async input => {
    const rl = readline.createInterface({ input, crlfDelay: Infinity });
    let h = {}, inMoves = false, mine = 0;
    for await (const line of rl) {
      if (mine >= per || sent + batch.length >= MAX) break;
      if (line.startsWith('[')) {
        if (inMoves) { h = {}; inMoves = false; }
        const m = /^\[(\w+) "(.*)"\]$/.exec(line);
        if (m) h[m[1]] = m[2];
      } else if (line.trim() && h.Event) {
        inMoves = true;
        seen++;
        const g = pick(h, line, PLIES);
        if (g) { batch.push(g); mine++; if (batch.length >= BATCH) await flush(); }
        h = {};
      }
    }
    rl.close(); input.destroy?.();
  }));
  await flush();
  console.error(`Fertig gelesen: ${sent} Partien in ${((Date.now() - t0) / 1000).toFixed(0)} s, sammle …`);

  // Ergebnisse der Worker zusammenführen
  const merged = new Map();
  await Promise.all(workers.map(w => new Promise(res => {
    w.on('message', m => {
      if (!m.result) return;
      for (const [idS, moves] of m.result) {
        const [id, sh] = idS.split('|');
        shardMemo.set(id, +sh);
        let e = merged.get(id);
        if (!e) merged.set(id, (e = new Map()));
        for (const mv of moves) {
          const cur = e.get(mv[0]);
          if (!cur) e.set(mv[0], mv); else for (let k = 1; k < W; k++) cur[k] += mv[k];
        }
      }
      w.terminate(); res();
    });
    w.postMessage({ finish: true });
  })));

  // Filtern, in Häppchen teilen, schreiben
  const shards = Array.from({ length: SHARDS }, () => ({}));
  let kept = 0, moves = 0;
  for (const [id, e] of merged) {
    const arr = [...e.values()];
    const tot = arr.reduce((s, m) => s + sum(m), 0);
    if (tot < MIN) continue;
    const keep = arr.filter(m => sum(m) >= Math.max(2, tot * 0.005)).sort((a, b) => sum(b) - sum(a));
    if (!keep.length) continue;
    shards[shardMemo.get(id)][id] = keep;
    kept++; moves += keep.length;
  }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  let bytes = 0;
  shards.forEach((s, i) => { const t = JSON.stringify(s); bytes += t.length; fs.writeFileSync(`${OUT}/${i}.json`, t); });
  const meta = { v: 1, games: sent, plies: PLIES, min: MIN, shards: SHARDS, bands: BANDS, source: SRC, built: new Date().toISOString().slice(0, 10) };
  fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(meta));
  console.error(`Stellungen: ${kept}, Züge: ${moves}, ${(bytes / 1e6).toFixed(1)} MB in ${SHARDS} Dateien`);
}

// shard je id (kommt vom Worker mit, aus der id allein nicht rückrechenbar)
const shardMemo = new Map();
const sum = m => { let s = 0; for (let k = 1; k < m.length; k++) s += m[k]; return s; };

const TC = /^Rated (Blitz|Rapid|Classical) /;
function pick(h, moves, plies) {
  if (!TC.test(h.Event || '')) return null;
  const we = +h.WhiteElo, be = +h.BlackElo;
  if (!we || !be) return null;
  const res = h.Result === '1-0' ? 0 : h.Result === '1/2-1/2' ? 1 : h.Result === '0-1' ? 2 : -1;
  if (res < 0) return null;
  // Kommentare, Zugnummern und Ergebnis entfernen
  const sans = moves.replace(/\{[^}]*\}/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/)
    .filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).slice(0, plies).map(t => t.replace(/[?!]+$/, ''));
  if (sans.length < 2) return null;
  return [bandOfLichess((we + be) / 2), res, sans];
}

// ---------- Worker: Partien nachspielen und lokal zählen ----------
async function worker() {
  const { Chess } = await import('chessops/chess');
  const { makeFen } = await import('chessops/fen');
  const { parseSan } = await import('chessops/san');
  const { makeUci } = await import('chessops/util');
  const { PLIES } = workerData;
  const table = new Map(); // id -> { s: shard, c: Batch der Erstellung, m: Map(uci -> Int32Array) }
  let batches = 0;
  const PRUNE_EVERY = 15; // Pakete à 2000 Partien
  parentPort.on('message', msg => {
    if (msg.finish) {
      const out = [];
      for (const [id, e] of table) out.push([id + '|' + e.s, [...e.m.entries()].map(([u, a]) => [u, ...a])]);
      parentPort.postMessage({ result: out });
      return;
    }
    for (const [band, res, sans] of msg.games) {
      const pos = Chess.default();
      for (let p = 0; p < sans.length && p < PLIES; p++) {
        const mv = parseSan(pos, sans[p]);
        if (!mv) break;
        const { id, shard } = posHash(bookKey(makeFen(pos.toSetup())));
        let e = table.get(id);
        if (!e) table.set(id, (e = { s: shard, c: batches, n: 0, m: new Map() }));
        e.n++;
        // chessops schreibt Rochade als König-schlägt-Turm (e1h1); die App nutzt e1g1/e1c1
        const san = sans[p];
        const u = san.startsWith('O-O') ? (pos.turn === 'white' ? 'e1' : 'e8') + (san.startsWith('O-O-O') ? 'c' : 'g') + (pos.turn === 'white' ? '1' : '8') : makeUci(mv);
        let a = e.m.get(u);
        if (!a) e.m.set(u, (a = new Int32Array(NB * 3)));
        a[band * 3 + res]++;
        pos.play(mv);
      }
    }
    batches++;
    // Verlustbehaftetes Zählen: was seit seiner Erstellung pro Paket-Block nur einmal kam, fliegt raus
    if (batches % PRUNE_EVERY === 0) {
      const age = b => Math.floor((batches - b) / PRUNE_EVERY);
      for (const [id, e] of table) if (e.n <= age(e.c)) table.delete(id);
    }
    parentPort.postMessage({ done: true });
  });
}

if (isMainThread) await main();
else worker();
