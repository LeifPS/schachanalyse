// Massenanalyse, Teil 2: im Browser. Verbindet die Warteschlange mit Stockfish,
// dem Speicher und den Fehler-Tags (Training, Profil und Fortschritt lesen diese).
// Läuft im Hintergrund weiter, während man andere Bereiche nutzt, und pausiert,
// solange eine einzelne Partie analysiert oder angesehen wird.
import { gameFromPgn, analyzeGame, review } from '../game.js';
import { idbSet, idbList, lsGet, lsSet, findAnalysis } from '../store.js';
import { tagGame, saveGameTags, mySide } from '../tags.js';
import { BulkRunner, newState, enqueueFront } from './queue.js';

const QKEY = 'bulkq';
let runner = null;
let ctx = null; // { getEngine, settings, openings, isBusy, records(): Map }
const partial = new Map(); // angefangene Partien: id → evals
let wake = null;

export function initRunner(api) {
  ctx = api;
  const saved = lsGet(QKEY, null);
  if (saved?.ids?.length) {
    runner = makeRunner({ ...saved, status: saved.status === 'running' || saved.status === 'waiting' ? 'paused' : saved.status });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && runner?.running) keepAwake(); });
}

function makeRunner(state) {
  return new BulkRunner(state, {
    analyze, isBusy: () => ctx.isBusy(),
    save: s => lsSet(QKEY, s, true),
    onChange: (s, ev) => {
      document.dispatchEvent(new CustomEvent('afterchess:bulk', { detail: { state: s, ev } }));
      if (ev === 'done') { release(); notifyDone(s); }
      if (ev === 'pause' || ev === 'stop') release();
    },
  });
}

export const bulkState = () => runner?.state || null;
export const bulkRunning = () => !!runner?.running && ['running', 'waiting'].includes(runner.state.status);

// Neue Warteschlange anlegen und starten (eine laufende wird ersetzt)
export function startBulk(ids, { depth = 12, label = '' } = {}) {
  runner?.stop();
  partial.clear();
  runner = makeRunner(newState(ids, { depth, label }));
  keepAwake();
  runner.start();
  return runner.state;
}

// Neue Partien vorn einreihen (automatische Analyse neuer Partien)
export function enqueue(ids, { depth = lsGet('bulkDepth', 12) } = {}) {
  if (!ids.length) return;
  if (!runner || runner.state.status === 'done' || runner.state.status === 'idle' && runner.state.pos >= runner.state.ids.length) {
    runner = makeRunner(newState(ids, { depth, label: 'Neue Partien' }));
  } else {
    runner.state = enqueueFront(runner.state, ids);
    lsSet(QKEY, runner.state, true);
  }
  if (!runner.running && runner.state.status !== 'paused') runner.start();
  else document.dispatchEvent(new CustomEvent('afterchess:bulk', { detail: { state: runner.state, ev: 'enqueue' } }));
}

export function pauseBulk() { runner?.pause(); }
export function resumeBulk() { if (runner) { keepAwake(); runner.resume(); } }
export function stopBulk() { runner?.stop(); partial.clear(); }
export function clearBulk() { runner?.stop(); runner = null; lsSet(QKEY, null, true); document.dispatchEvent(new CustomEvent('afterchess:bulk', { detail: { state: null, ev: 'clear' } })); }

// IDs aller Partien mit fertiger Auswertung (Fehler-Tags gespeichert)
export async function analyzedIds() {
  return new Set((await idbList('tags|')).map(([k]) => k.slice(5)));
}

async function analyze(id, { depth, cancelled }) {
  const rec = (await ctx.records()).get(id);
  if (!rec?.pgn) return { ok: false, error: 'Partie nicht mehr gespeichert' };
  let game;
  try { game = gameFromPgn(rec.pgn, { id, user: rec.owner, url: rec.url }); }
  catch (e) { return { ok: false, error: 'PGN nicht lesbar' }; }
  if (!game.plies.length) return { ok: false, error: 'Partie ohne Züge' };
  const kind = ctx.settings().kind;
  // Schon analysiert (z. B. einzeln oder in der Statistik)? Dann nur auswerten.
  let evals = partial.get(id);
  let cached = false;
  if (!evals) {
    const c = await findAnalysis(id, depth);
    if (c?.evals?.length) { evals = c.evals; cached = true; }
  }
  if (!cached) {
    evals ||= [];
    partial.set(id, evals);
    const eng = await ctx.getEngine();
    if (cancelled()) return null;
    eng.newGame();
    const ok = await analyzeGame(eng, game, evals, { depth, cancelled });
    if (!ok || cancelled()) return null;
    partial.delete(id);
    await idbSet(`${id}|${kind}|${depth}`, { evals, ts: Date.now() }, true);
  }
  const rv = review(game, evals, ctx.openings());
  if (!rv.classes) return { ok: false, error: 'Analyse unvollständig' };
  const side = mySide(game);
  const tags = tagGame(game, evals, rv, side);
  await saveGameTags(game, rv, tags, side);
  const me = side === 'black' ? 'b' : 'w';
  return { ok: true, cached, result: { acc: rv.summary?.[me]?.acc ?? null, elo: rv.summary?.[me]?.elo ?? null, errs: (tags || []).length } };
}

// ---------- Bildschirm wach halten, Benachrichtigung ----------
async function keepAwake() {
  if (!lsGet('bulkWake', true) || wake || !navigator.wakeLock) return;
  try { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } catch {}
}
function release() { try { wake?.release(); } catch {} wake = null; }

function notifyDone(s) {
  if (!lsGet('bulkNotify', false) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try { new Notification('Afterchess: Analyse fertig', { body: `${s.done.length} Partien analysiert. Training und Profil sind aktualisiert.`, icon: '/icon-192.png' }); } catch {}
}
