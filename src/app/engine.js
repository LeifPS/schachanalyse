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

export class Engine {
  constructor(kind) {
    this.kind = kind;
    this.ready = null;
    this.busy = null; // { resolve, onInfo, lines, fen }
    this.queue = Promise.resolve();
    this.listeners = new Set();
  }

  start(onProgress) {
    if (this.ready) return this.ready;
    this.ready = new Promise((resolve, reject) => {
      const def = ENGINES[this.kind];
      const w = new Worker(def.url);
      this.w = w;
      let uciOk = false;
      w.onmessage = e => {
        const d = e.data;
        if (typeof d === 'object' && d) { // Ladefortschritt der WASM-Datei
          if (d.percent != null && onProgress) onProgress(d.percent);
          return;
        }
        const line = String(d);
        if (!uciOk && line === 'uciok') {
          uciOk = true;
          const cores = navigator.hardwareConcurrency || 2;
          const threads = this.kind === 'full' && self.crossOriginIsolated ? Math.max(1, Math.min(16, cores - 1)) : 1;
          const mem = navigator.deviceMemory || 4;
          this.threads = threads;
          this.send(`setoption name Threads value ${threads}`);
          this.send(`setoption name Hash value ${mem >= 8 ? 256 : mem >= 4 ? 128 : 32}`);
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
    } else if (line.startsWith('bestmove')) {
      this.busy = null;
      b.resolve({ fen: b.fen, depth: b.lines[0]?.depth || 0, lines: b.lines.filter(Boolean), bestmove: line.split(' ')[1] });
    }
  }

  // Analysiert eine Stellung. Aufträge laufen nacheinander.
  analyze(fen, { depth = 18, multipv = 3, movetime, onInfo, infinite } = {}) {
    const job = this.queue.then(() => new Promise(resolve => {
      this.busy = { resolve, onInfo, lines: [], fen };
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
