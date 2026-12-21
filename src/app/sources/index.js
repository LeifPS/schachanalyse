// Quellen: Lichess als zweite Quelle, mehrere Konten, Massenanalyse bis 1000 Partien.
//
//   initSources(api) – einmal beim Start (main.js)
//     api.getEngine, api.settings, api.openings()  – wie in main.js
//     api.isBusy()          – Engine gerade für eine Einzelanalyse belegt?
//     api.openGame(pgn, meta), api.openTraining(), api.rebuildProfile()
//   Ereignisse: "afterchess:bulk" (detail: { state, ev }), "afterchess:sources"
import { $, esc } from '../ui.js';
import { lsGet } from '../store.js';
import { accounts, allRecords, syncAccount, extraProfileRecords } from './library.js';
import { initRunner, bulkState, enqueue, analyzedIds } from './runner.js';
import { eta, fmtDuration } from './queue.js';
import { createView } from './view.js';

export { extraProfileRecords } from './library.js';
export { bulkState, startBulk, enqueue } from './runner.js';

let recMap = null;
const setRecords = list => { recMap = new Map(list.map(r => [r.id, r])); };
async function records() {
  if (!recMap) setRecords(await allRecords());
  return recMap;
}

export function initSources(api) {
  initRunner({ ...api, records });
  const root = $('#sourcesView');
  const view = root ? createView(root, { ...api, setRecords }) : null;
  initChip(api);
  // Neue Partien beim Start holen (sobald der Browser Luft hat)
  const later = window.requestIdleCallback || (fn => setTimeout(fn, 4000));
  setTimeout(() => later(() => autoSync(api).catch(e => console.warn('Auto-Abgleich', e))), 6000);
  return { open: () => view?.open() };
}

async function autoSync(api) {
  if (!lsGet('srcAutoSync', true)) return;
  const fresh = [];
  for (const a of accounts()) {
    // Nur Konten, deren Partien schon einmal geladen wurden, und höchstens alle 30 Minuten
    if (!a.lastSync || Date.now() - a.lastSync < 30 * 60e3) continue;
    try {
      const r = await syncAccount(a, { openings: api.openings(), months: 1 });
      fresh.push(...r.fresh.map(x => ({ ...x, owner: a.user, site: x.site || a.site })));
    } catch (e) { console.warn('Abgleich', a.site, a.user, e.message); }
  }
  if (!fresh.length) return;
  recMap = null;
  document.dispatchEvent(new CustomEvent('afterchess:sources-new', { detail: { count: fresh.length } }));
  if (!lsGet('srcAutoAnalyze', true)) return;
  const done = await analyzedIds();
  const ids = fresh.filter(r => r.pgn && (r.plies || 0) >= 10 && !done.has(r.id)).sort((a, b) => b.end - a.end).slice(0, 100).map(r => r.id);
  enqueue(ids);
}

// Kleine Anzeige unten rechts, solange die Massenanalyse läuft (in allen Bereichen)
function initChip(api) {
  const chip = document.createElement('button');
  chip.className = 'src-chip';
  chip.hidden = true;
  chip.type = 'button';
  chip.onclick = () => api.show('sources');
  document.body.appendChild(chip);
  const paint = s => {
    const active = s && ['running', 'waiting', 'paused'].includes(s.status);
    chip.hidden = !active || document.body.dataset.view === 'sources';
    if (!active) return;
    const pct = Math.round(s.pos / Math.max(1, s.ids.length) * 100);
    const left = eta(s);
    chip.style.setProperty('--p', pct + '%');
    chip.innerHTML = `<span class="src-ring"></span><span><b>${s.status === 'paused' ? 'Analyse angehalten' : s.status === 'waiting' ? 'Analyse wartet' : 'Analysiere'}</b> ${s.pos}/${s.ids.length}${s.status === 'running' && left ? ` · ${esc(fmtDuration(left))}` : ''}</span>`;
  };
  document.addEventListener('afterchess:bulk', e => paint(e.detail.state));
  new MutationObserver(() => paint(bulkState())).observe(document.body, { attributes: true, attributeFilter: ['data-view'] });
  paint(bulkState());
}
