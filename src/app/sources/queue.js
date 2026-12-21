// Massenanalyse, Teil 1: Auswahl und Warteschlange. Ohne DOM und ohne Engine:
// Analyse, Speicher und „ist die Engine gerade anderweitig beschäftigt?“ werden
// übergeben. So läuft die Logik auch in Node-Tests.
//
// Zustand (wird nach jeder Partie gespeichert, übersteht also ein Neuladen):
//   { v, ids, pos, done, failed, depth, status, total, startedAt, spentMs, analyzed, label }
//   status: 'idle' | 'running' | 'waiting' | 'paused' | 'done'

export const MAX_GAMES = 1000;
export const DEPTHS = [
  { d: 12, name: 'Schnell', secs: 18 },
  { d: 14, name: 'Standard', secs: 30 },
  { d: 16, name: 'Gründlich', secs: 55 },
];

/**
 * Welche Partien sollen analysiert werden? Neueste zuerst.
 * @param records Datensätze (chess.com und Lichess gemischt)
 * @param o.max höchstens so viele (≤ 1000)
 * @param o.accounts Set aus "site:user" (leer/null = alle)
 * @param o.tcs Set aus Zeitklassen (leer/null = alle)
 * @param o.ratedOnly nur gewertete Partien
 * @param o.minPlies sehr kurze Partien auslassen
 * @param o.done Set bereits analysierter IDs (werden übersprungen)
 * @param o.since nur Partien ab diesem Zeitpunkt (Sekunden)
 */
export function selectGames(records, { max = 100, accounts = null, tcs = null, ratedOnly = false, minPlies = 10, done = new Set(), since = 0, includeDone = false } = {}) {
  const seen = new Set();
  const out = [];
  const list = [...records].filter(Boolean).sort((a, b) => (b.end || 0) - (a.end || 0));
  for (const r of list) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    if (!r.pgn) continue;
    if (accounts?.size && !accounts.has(accountKeyOf(r))) continue;
    if (tcs?.size && !tcs.has(r.tc)) continue;
    if (ratedOnly && r.rated === false) continue;
    if ((r.plies || 0) < minPlies) continue;
    if (since && (r.end || 0) < since) continue;
    if (!includeDone && done.has(r.id)) continue;
    out.push(r);
    if (out.length >= Math.min(max, MAX_GAMES)) break;
  }
  return out;
}

export const accountKeyOf = r => `${r.site || 'chesscom'}:${String(r.owner || '').toLowerCase()}`;

// Geschätzte Restzeit in Sekunden: erst Erfahrungswert je Tiefe, dann gemessener Schnitt
export function eta(state, perGameDefault = null) {
  const left = state.ids.length - state.pos;
  if (left <= 0) return 0;
  const measured = state.analyzed >= 2 ? state.spentMs / state.analyzed / 1000 : null;
  const def = perGameDefault ?? DEPTHS.find(x => x.d === state.depth)?.secs ?? 30;
  return Math.round(left * (measured ?? def));
}

export function fmtDuration(s) {
  if (s == null) return '';
  if (s < 60) return `${Math.max(1, Math.round(s))} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function newState(ids, { depth = 12, label = '' } = {}) {
  return { v: 1, ids: [...ids], pos: 0, done: [], failed: [], depth, status: 'idle', total: ids.length, startedAt: null, spentMs: 0, analyzed: 0, label };
}

// Neue IDs vorne einreihen (neue Partien zuerst), Doppelte auslassen
export function enqueueFront(state, ids) {
  const have = new Set(state.ids);
  const fresh = ids.filter(id => !have.has(id));
  if (!fresh.length) return state;
  const rest = state.ids.slice(state.pos);
  const before = state.ids.slice(0, state.pos);
  return { ...state, ids: [...before, ...fresh, ...rest], total: state.total + fresh.length, status: state.status === 'done' ? 'idle' : state.status };
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Arbeitet die Warteschlange ab.
 * deps.analyze(id, { depth, cancelled }) → Promise<{ ok: true, result? } | { ok: false, error } | null (abgebrochen)>
 * deps.isBusy() → true, solange die Engine anderweitig gebraucht wird (dann wird gewartet)
 * deps.save(state) speichert, deps.onChange(state, event) informiert die Anzeige
 */
export class BulkRunner {
  constructor(state, deps) {
    this.state = state;
    this.deps = { isBusy: () => false, save: () => {}, onChange: () => {}, now: () => Date.now(), sleep, pollMs: 1000, ...deps };
    this.stopFlag = false;
    this.loop = null;
  }

  get running() { return !!this.loop; }

  set(patch, ev) {
    this.state = { ...this.state, ...patch };
    this.deps.save(this.state);
    this.deps.onChange(this.state, ev);
  }

  start() {
    if (this.loop) { if (this.state.status === 'paused') this.set({ status: 'running' }, 'resume'); return this.loop; }
    if (this.state.pos >= this.state.ids.length) { this.set({ status: 'done' }, 'done'); return Promise.resolve(this.state); }
    this.stopFlag = false;
    this.set({ status: 'running', startedAt: this.state.startedAt || this.deps.now() }, 'start');
    this.loop = this.run().finally(() => { this.loop = null; });
    return this.loop;
  }

  pause() { if (this.state.status === 'running' || this.state.status === 'waiting') this.set({ status: 'paused' }, 'pause'); }
  resume() { if (this.loop) { this.set({ status: 'running' }, 'resume'); } else this.start(); }
  stop() { this.stopFlag = true; if (!this.loop) this.set({ status: this.state.pos >= this.state.ids.length ? 'done' : 'idle' }, 'stop'); }

  async run() {
    const d = this.deps;
    while (!this.stopFlag && this.state.pos < this.state.ids.length) {
      if (this.state.status === 'paused' || d.isBusy()) {
        if (this.state.status === 'running') this.set({ status: 'waiting' }, 'wait');
        await d.sleep(d.pollMs);
        continue;
      }
      if (this.state.status === 'waiting') this.set({ status: 'running' }, 'resume');
      const id = this.state.ids[this.state.pos];
      const t0 = d.now();
      let r;
      try {
        r = await d.analyze(id, { depth: this.state.depth, cancelled: () => this.stopFlag || this.state.status === 'paused' || d.isBusy() });
      } catch (e) { r = { ok: false, error: String(e?.message || e) }; }
      if (r == null) continue; // abgebrochen: gleiche Partie später fortsetzen
      const ms = d.now() - t0;
      if (r.ok) {
        this.set({ pos: this.state.pos + 1, done: [...this.state.done, id].slice(-MAX_GAMES), analyzed: this.state.analyzed + (r.cached ? 0 : 1), spentMs: this.state.spentMs + (r.cached ? 0 : ms) }, { type: 'game', id, result: r.result });
      } else {
        this.set({ pos: this.state.pos + 1, failed: [...this.state.failed, { id, error: r.error || 'Fehler' }].slice(-100) }, { type: 'fail', id, error: r.error });
      }
    }
    if (this.stopFlag) this.set({ status: 'idle' }, 'stop');
    else this.set({ status: 'done', finishedAt: d.now() }, 'done');
    return this.state;
  }
}
