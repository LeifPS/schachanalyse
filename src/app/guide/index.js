// Hilfe: Seite „Was kann Afterchess?“ (#/hilfe) und eine geführte Tour, die beim ersten
// Besuch startet und sich über die Hilfe oder die Einstellungen neu starten lässt.
import { $, $$, esc } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { sym } from '../core/icons.js';
import { AREAS, ROUTINE, TOUR } from './content.js';
import { CSS } from './style.js';

let showView = () => {};

const navIcon = view => {
  const svg = $(`.snav [data-view="${view}"] svg`) || $(`#moreSheet [data-view="${view}"] svg`);
  return svg ? svg.outerHTML : sym('sparkle');
};
const titleOf = view => AREAS.flatMap(g => g.items).find(i => i.view === view)?.title || view;

function page() {
  const step = ([view, text]) => `<li><button class="gd-link" data-go="${view}">${navIcon(view)}<b>${esc(titleOf(view))}</b></button><span>${esc(text)}</span></li>`;
  const routine = r => `<div class="card gd-rt"><h3>${esc(r.title)}</h3><ol>${r.steps.map(step).join('')}</ol></div>`;
  return `<div class="gd-page">
    <div class="card gd-hero">
      <div><p class="muted small">Hilfe</p><h1>Was kann Afterchess?</h1>
      <p class="muted">Afterchess analysiert deine eigenen Partien und baut daraus Training, das genau zu dir passt. Hier steht, was jeder Bereich macht, was er dir bringt und wie du ihn am besten nutzt.</p></div>
      <button class="btn primary" data-tour>${sym('play')} Tour starten</button>
    </div>
    <div class="card gd-first"><h3>${sym('key')} So fängst du an</h3><ol>
      <li>Trage in den <button class="gd-inl" data-settings>Einstellungen</button> deinen chess.com-Namen ein. Dann füllen sich Start, Profil und Heute automatisch.</li>
      <li>Lass unter <button class="gd-inl" data-go="sources">Konten &amp; Analyse</button> deine letzten Partien analysieren. Das ist die Grundlage für alles Persönliche.</li>
      <li>Öffne ab dann jeden Tag zuerst <button class="gd-inl" data-go="today">Heute</button>.</li>
    </ol></div>
    <h2 class="gd-h">${sym('timer')} Deine tägliche Routine</h2>
    <div class="gd-two">${routine(ROUTINE.short)}${routine(ROUTINE.long)}</div>
    <div class="card gd-rt"><h3>Einmal pro Woche</h3><ol>${ROUTINE.weekly.map(step).join('')}</ol></div>
    ${AREAS.map(g => `<h2 class="gd-h">${esc(g.group)}</h2><div class="gd-grid">${g.items.map(i => `
      <div class="card gd-area"><div class="gd-at">${navIcon(i.view)}<h3>${esc(i.title)}</h3></div>
        <p>${esc(i.what)}</p>
        <p class="gd-gain">${sym('check')} <span>${esc(i.gain)}</span></p>
        <button class="btn ghost sm" data-go="${i.view}">Öffnen</button></div>`).join('')}</div>`).join('')}
  </div>`;
}

function render() {
  const root = $('#guide');
  if (!root) return;
  root.innerHTML = page();
  root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => showView(b.dataset.go));
  root.querySelector('[data-tour]').onclick = () => startTour();
  root.querySelectorAll('[data-settings]').forEach(b => b.onclick = () => $('#settings')?.showModal());
}

// ---------- Tour ----------
let tour = null;

const visible = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

function targetEl(t) {
  if (!t) return null;
  if (t === 'help') return [$('.sfoot [data-view="guide"]'), $('#tabMore')].find(visible) || null;
  const cands = [$(`.snav [data-view="${t}"]`), $(`.tabbar [data-view="${t}"]`)];
  return cands.find(visible) || (visible($('#tabMore')) ? $('#tabMore') : null);
}

function place() {
  if (!tour) return;
  const s = TOUR[tour.i];
  const el = targetEl(s.target);
  const { spot, card } = tour;
  if (el) {
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    Object.assign(spot.style, { display: 'block', left: `${r.left - 6}px`, top: `${r.top - 4}px`, width: `${r.width + 12}px`, height: `${r.height + 8}px` });
    const cw = Math.min(340, innerWidth - 24), ch = card.offsetHeight;
    let left = r.right + 18, top = r.top + r.height / 2 - ch / 2;
    if (left + cw > innerWidth - 12) { left = Math.max(12, Math.min(innerWidth - cw - 12, r.left + r.width / 2 - cw / 2)); top = r.top - ch - 18; if (top < 12) top = r.bottom + 18; }
    top = Math.max(12, Math.min(innerHeight - ch - 12, top));
    Object.assign(card.style, { left: `${left}px`, top: `${top}px`, width: `${cw}px`, transform: 'none' });
    tour.wrap.classList.remove('gd-dim');
  } else {
    spot.style.display = 'none';
    Object.assign(card.style, { left: '50%', top: '50%', width: `${Math.min(380, innerWidth - 24)}px`, transform: 'translate(-50%,-50%)' });
    tour.wrap.classList.add('gd-dim');
  }
}

function step(i) {
  if (!tour) return;
  if (i < 0) i = 0;
  if (i >= TOUR.length) return endTour();
  tour.i = i;
  const s = TOUR[i];
  const last = i === TOUR.length - 1;
  tour.card.innerHTML = `<p class="gd-n">${i + 1} von ${TOUR.length}</p><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p>
    <div class="gd-dots">${TOUR.map((_, k) => `<i${k === i ? ' class="on"' : ''}></i>`).join('')}</div>
    <div class="gd-btns"><button class="btn ghost sm" data-x>${last ? 'Schließen' : 'Tour beenden'}</button><span></span>
      ${i ? '<button class="btn ghost sm" data-b>Zurück</button>' : ''}
      <button class="btn primary sm" data-n>${last ? 'Fertig' : i ? 'Weiter' : 'Los geht’s'}</button></div>`;
  tour.card.querySelector('[data-x]').onclick = endTour;
  tour.card.querySelector('[data-n]').onclick = () => step(tour.i + 1);
  const b = tour.card.querySelector('[data-b]'); if (b) b.onclick = () => step(tour.i - 1);
  place();
  tour.card.querySelector('[data-n]').focus({ preventScroll: true });
}

function onKey(e) {
  if (!tour) return;
  if (e.key === 'Escape') endTour();
  else if (e.key === 'ArrowRight') step(tour.i + 1);
  else if (e.key === 'ArrowLeft') step(tour.i - 1);
}

export function startTour() {
  if (tour) endTour();
  $('#settings')?.open && $('#settings').close();
  $('#moreSheet') && ($('#moreSheet').hidden = true);
  lsSet('tourSeen', Date.now());
  const wrap = document.createElement('div');
  wrap.className = 'gd-tour';
  wrap.innerHTML = '<div class="gd-spot"></div><div class="gd-card" role="dialog" aria-modal="true" aria-label="Tour durch Afterchess"></div>';
  document.body.append(wrap);
  tour = { wrap, spot: wrap.firstChild, card: wrap.lastChild, i: 0 };
  addEventListener('resize', place);
  addEventListener('keydown', onKey);
  step(0);
}

export function endTour() {
  if (!tour) return;
  tour.wrap.remove();
  tour = null;
  removeEventListener('resize', place);
  removeEventListener('keydown', onKey);
}

export function initGuide({ show }) {
  showView = show;
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.append(st);
  $$('[data-tour-start]').forEach(b => b.onclick = e => { e.preventDefault(); startTour(); });
  $$('[data-help-open]').forEach(b => b.onclick = e => { e.preventDefault(); $('#settings')?.close(); show('guide'); });
  // Beim ersten Besuch automatisch, sobald die Seite steht
  if (!lsGet('tourSeen', 0)) setTimeout(() => { if (!lsGet('tourSeen', 0) && !document.querySelector('dialog[open]')) startTour(); }, 1200);
  return { open: render };
}
