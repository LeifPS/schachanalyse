// Stockfish-Anbindung (UCI über Web Worker)
export const ENGINES = {
  full: { name: 'Stockfish 19', note: 'stärkste, ~99 MB, einmalig', url: '/engine/stockfish-19.js' },
  lite: { name: 'Stockfish 19 Lite', note: 'schnell geladen, 2 MB, schwächer', url: '/engine/stockfish-19-lite-single.js' },
};

export function defaultEngine() {
  const mobile = /iPhone|Android.+Mobile/i.test(navigator.userAgent);
  const isolated = self.crossOriginIsolated && typeof SharedArrayBuffer === 'function';
  return !mobile && isolated ? 'full' : 'lite';
}

// Eine einzelne Stockfish-Instanz
export class Engine {
  constructor(kind, { threads = 1, hash = 64 } = {}) {
    this.kind = kind;
    this.want = { threads, hash };
    this.ready = null;
    this.busy = null; // { resolve, onInfo, lines, fen, early }
    this.queue = Promise.resolve();
  }

  start(blobUrl) {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const def = ENGINES[this.kind];
      const w = new Worker(def.url + (blobUrl ? '#' + encodeURIComponent(blobUrl) : ''));
      this.w = w;
      let uciOk = false;
      w.onmessage = e => {
        const d = e.data;
        if (typeof d === 'object' && d) return; // interne Lader-Meldungen
        const line = String(d);
        if (!uciOk && line === 'uciok') {
          uciOk = true;
          this.threads = this.kind === 'full' && self.crossOriginIsolated ? this.want.threads : 1;
          this.send(`setoption name Threads value ${this.threads}`);
          this.send(`setoption name Hash value ${this.want.hash}`);
          this.send('setoption name UCI_ShowWDL value false');
          this.send('isready');
          return;
        }
        if (line === 'readyok' && uciOk && !this.started) { this.started = true; resolve(); return; }
        this.onLine(line);
      };
      w.onerror = err => reject(err);
      this.send('uci');
    });
    return this.ready;
  }

  send(cmd) { this.w.postMessage(cmd); }

  onLine(line) {
    const b = this.busy;
    if (!b) return;
    if (line.startsWith('info') && line.includes(' pv ')) {
      const info = parseInfo(line);
      if (!info) return;
      b.lines[info.multipv - 1] = info;
      if (b.onInfo) b.onInfo(b.lines.filter(Boolean), info);
      if (b.early && info.multipv === 1 && !b.stopped) this.checkEarly(b, info);
    } else if (line.startsWith('bestmove')) {
      this.busy = null;
      b.resolve({ fen: b.fen, depth: b.lines[0]?.depth || 0, lines: b.lines.filter(Boolean), bestmove: line.split(' ')[1] });
    }
  }

  // Frühes Aufhören: ab einer Mindesttiefe ist der beste Zug über 3 Tiefen gleich
  // und die Bewertung schwankt kaum → reicht für die Einstufung.
  checkEarly(b, info) {
    const h = b.hist;
    h.push({ d: info.depth, m: info.pv[0], s: info.mate != null ? 100000 * Math.sign(info.mate) - info.mate : info.cp });
    if (info.depth < b.early || h.length < 3) return;
    const last = h.slice(-3);
    const sameMove = last.every(x => x.m === last[0].m);
    const stable = Math.max(...last.map(x => x.s)) - Math.min(...last.map(x => x.s)) <= 18;
    const second = b.lines[1];
    const secondOk = !second || second.depth >= info.depth - 1; // zweite Variante muss mithalten
    if (sameMove && stable && secondOk) { b.stopped = true; this.send('stop'); }
  }

  // Analysiert eine Stellung. Aufträge laufen nacheinander.
  analyze(fen, { depth = 18, multipv = 3, movetime, onInfo, infinite, early } = {}) {
    const job = this.queue.then(() => new Promise(resolve => {
      this.busy = { resolve, onInfo, lines: [], fen, early, hist: [] };
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      if (infinite) this.send('go infinite');
      else if (movetime && depth) this.send(`go depth ${depth} movetime ${movetime}`); // was zuerst erreicht wird
      else if (movetime) this.send(`go movetime ${movetime}`);
      else this.send(`go depth ${depth}`);
    }));
    this.queue = job.catch(() => {});
    return job;
  }

  stop() { if (this.busy) this.send('stop'); }

  // Bricht alles ab und leert die Warteschlange (für Live-Analyse)
  async halt() {
    if (this.busy) { this.send('stop'); await this.queue; }
  }

  newGame() { this.send('ucinewgame'); }
  terminate() { this.w?.terminate(); }
}

// Mehrere Engines, die gleichzeitig verschiedene Stellungen rechnen.
// Nutzt die Prozessorkerne besser als eine Engine mit vielen Threads.
export class EnginePool {
  constructor(kind) {
    this.kind = kind;
    const cores = navigator.hardwareConcurrency || 2;
    const mem = navigator.deviceMemory || 4;
    const mobile = /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    const full = kind === 'full' && self.crossOriginIsolated;
    let n = full ? Math.floor(cores / 3) : Math.floor(cores / 2);
    n = Math.max(1, Math.min(4, n));
    if (mem < 8) n = Math.min(n, 2);
    if (mobile) n = Math.min(n, full ? 1 : 2);
    const threads = full ? Math.max(1, Math.floor((cores - 1) / n)) : 1;
    this.engines = Array.from({ length: n }, () => new Engine(kind, { threads, hash: mem >= 8 ? 96 : 48 }));
    this.listeners = new Set();
    this.idle = [];
    this.waiting = [];
  }
  get threads() { return this.engines.reduce((a, e) => a + (e.threads || e.want.threads), 0); }
  get count() { return this.engines.length; }

  start(onProgress) {
    if (onProgress) this.listeners.add(onProgress);
    if (this.ready) return this.ready;
    const emit = (p, phase) => this.listeners.forEach(f => f(p, phase));
    this.ready = (this.kind === 'full' ? cachedWasm(emit).catch(() => null) : Promise.resolve(null))
      .then(url => { emit(1, 'start'); return Promise.all(this.engines.map(e => e.start(url))); })
      .then(() => { this.started = true; this.listeners.clear(); this.idle = [...this.engines]; return this; });
    return this.ready;
  }
  acquire() { return this.idle.length ? Promise.resolve(this.idle.pop()) : new Promise(r => this.waiting.push(r)); }
  release(e) { const w = this.waiting.shift(); if (w) w(e); else this.idle.push(e); }
  // Wie Engine.analyze, nimmt die nächste freie Engine. Mit opts.cancelled wird ein
  // noch wartender Auftrag übersprungen (Ergebnis null).
  async analyze(fen, opts = {}) {
    const e = await this.acquire();
    try {
      if (opts.cancelled?.()) return null;
      return await e.analyze(fen, opts);
    } finally { this.release(e); }
  }
  stop() { this.engines.forEach(e => e.started && e.stop()); }
  newGame() { this.engines.forEach(e => e.started && e.newGame()); }
  terminate() { this.engines.forEach(e => e.terminate()); }
}

function parseInfo(line) {
  const t = line.split(' ');
  const o = { multipv: 1 };
  for (let i = 1; i < t.length; i++) {
    const k = t[i];
    if (k === 'depth') o.depth = +t[++i];
    else if (k === 'seldepth') o.seldepth = +t[++i];
    else if (k === 'multipv') o.multipv = +t[++i];
    else if (k === 'nodes') o.nodes = +t[++i];
    else if (k === 'nps') o.nps = +t[++i];
    else if (k === 'score') {
      const type = t[++i], v = +t[++i];
      if (type === 'cp') o.cp = v; else o.mate = v;
      if (t[i + 1] === 'lowerbound' || t[i + 1] === 'upperbound') { o.bound = true; i++; }
    } else if (k === 'pv') { o.pv = t.slice(i + 1); break; }
  }
  if (o.bound || !o.pv) return null;
  return o;
}

// Die große Engine wird einmal heruntergeladen und dauerhaft im Browser
// gespeichert (Cache Storage). Danach kommt sie in Sekundenbruchteilen von der Festplatte.
const WASM = '/engine/stockfish-19.wasm';
const CACHE = 'schachanalyse-engine-v19';
async function cachedWasm(emit) {
  if (!self.caches) return null;
  const cache = await caches.open(CACHE);
  let res = await cache.match(WASM);
  if (!res) {
    navigator.storage?.persist?.().catch(() => {});
    const r = await fetch(WASM);
    if (!r.ok || !r.body) throw new Error('Engine-Download fehlgeschlagen');
    const total = +r.headers.get('Content-Length') || 99076105;
    const reader = r.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      emit(Math.min(1, got / total), 'download');
    }
    const blob = new Blob(chunks, { type: 'application/wasm' });
    await cache.put(WASM, new Response(blob, { headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(blob.size) } })).catch(() => {});
    // alte Engine-Versionen aufräumen
    for (const k of await caches.keys()) if (k.startsWith('schachanalyse-engine-') && k !== CACHE) caches.delete(k);
    return URL.createObjectURL(blob);
  }
  const blob = await res.blob();
  return URL.createObjectURL(new Blob([blob], { type: 'application/wasm' }));
}
