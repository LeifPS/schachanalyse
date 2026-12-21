// Navigation zwischen den Bereichen. Die Adresse (#/training usw.) folgt der
// Ansicht, damit Zurück im Browser und Lesezeichen funktionieren.
import { $, $$ } from '../ui.js';

// id: Ansicht (section#view-<id>), slug: Adresse, title: Seitenname
export const ROUTES = [
  { id: 'home', slug: 'start', title: 'Start' },
  { id: 'start', slug: 'analyse', title: 'Partie analysieren' },
  { id: 'review', slug: 'partie', title: 'Analyse' },
  { id: 'today', slug: 'heute', title: 'Heute' },
  { id: 'train', slug: 'training', title: 'Training' },
  { id: 'trainers', slug: 'trainer', title: 'Trainer' },
  { id: 'puzzles', slug: 'aufgaben', title: 'Aufgaben' },
  { id: 'path', slug: 'lernpfad', title: 'Lernpfad' },
  { id: 'lessons', slug: 'lektionen', title: 'Lektionen' },
  { id: 'openings', slug: 'eroeffnungen', title: 'Eröffnungen' },
  { id: 'repertoire', slug: 'repertoire', title: 'Repertoire' },
  { id: 'explorer', slug: 'explorer', title: 'Explorer' },
  { id: 'profile', slug: 'profil', title: 'Profil' },
  { id: 'insights', slug: 'insights', title: 'Insights' },
  { id: 'progress', slug: 'fortschritt', title: 'Fortschritt' },
  { id: 'stats', slug: 'statistik', title: 'Statistik' },
  { id: 'sources', slug: 'konten', title: 'Konten & Massenanalyse' },
  { id: 'play', slug: 'spielen', title: 'Spielen' },
  { id: 'rewards', slug: 'erfolge', title: 'Erfolge' },
  { id: 'studies', slug: 'studien', title: 'Studien' },
  { id: 'guide', slug: 'hilfe', title: 'Was kann Afterchess?' },
];

const hooks = {};
let current = null;
let canReview = () => false;

export const onShow = (id, fn) => { (hooks[id] ||= []).push(fn); };
export const currentView = () => current;
export function setReviewAvailable(fn) { canReview = fn; }

export function show(id, { push = true } = {}) {
  const r = ROUTES.find(x => x.id === id) || ROUTES[0];
  if (r.id === 'review' && !canReview()) return show('start', { push });
  current = r.id;
  for (const x of ROUTES) { const el = $(`#view-${x.id}`); if (el) el.hidden = x.id !== r.id; }
  // Die Analyse gehört in der Navigation zu „Analysieren“
  const navId = r.id === 'review' ? 'start' : r.id;
  $$('[data-view]').forEach(b => {
    const on = b.dataset.view === navId;
    b.classList.toggle('active', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const more = ['trainers', 'puzzles', 'path', 'lessons', 'openings', 'repertoire', 'explorer', 'profile', 'insights', 'progress', 'stats', 'sources', 'play', 'rewards', 'studies', 'guide'].includes(navId);
  $('#tabMore')?.classList.toggle('active', more);
  $('#pageTitle') && ($('#pageTitle').textContent = r.title);
  document.title = r.id === 'home' ? 'Afterchess' : `${r.title} · Afterchess`;
  document.body.dataset.view = r.id;
  closeSheet();
  const hash = `#/${r.slug}`;
  if (push && location.hash !== hash) history.pushState(null, '', hash);
  window.scrollTo({ top: 0 });
  for (const fn of hooks[r.id] || []) fn();
}

function fromHash() {
  const slug = location.hash.replace(/^#\/?/, '');
  return ROUTES.find(r => r.slug === slug)?.id || 'home';
}

function closeSheet() { const s = $('#moreSheet'); if (s) s.hidden = true; }

export function initRouter() {
  $$('[data-view]').forEach(b => b.addEventListener('click', e => { e.preventDefault(); show(b.dataset.view); }));
  $('#tabMore')?.addEventListener('click', () => { const s = $('#moreSheet'); s.hidden = !s.hidden; });
  $('#moreSheet')?.addEventListener('click', e => { if (e.target.id === 'moreSheet' || e.target.closest('.sitem')) closeSheet(); });
  addEventListener('popstate', () => show(fromHash(), { push: false }));
  show(fromHash(), { push: false });
}
