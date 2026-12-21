// Kleine Rückmeldungen: „+8 XP“ unten und große Karten für Level, Tagesziel, Abzeichen.
import { esc } from '../ui.js';
import { icon, symbol } from './icons.js';

let box = null;
function host() {
  if (box && document.body.contains(box)) return box;
  box = document.createElement('div');
  box.className = 'rw-toasts';
  box.setAttribute('aria-live', 'polite');
  document.body.appendChild(box);
  return box;
}

let last = null;
/** Kurze XP-Meldung; mehrere schnell hintereinander werden zusammengezählt */
export function toast(title, text) {
  const h = host();
  const m = /^\+(\d+) XP$/.exec(title);
  if (m && last && Date.now() - last.t < 2500 && h.contains(last.el)) {
    last.sum += +m[1];
    last.el.querySelector('b').textContent = `+${last.sum} XP`;
    last.el.querySelector('span').textContent = text;
    last.t = Date.now();
    clearTimeout(last.timer);
    last.timer = setTimeout(() => drop(last.el), 2600);
    last.el.classList.remove('bump'); void last.el.offsetWidth; last.el.classList.add('bump');
    return;
  }
  const el = document.createElement('div');
  el.className = 'rw-toast';
  el.innerHTML = `<i>${icon('bolt', { size: 15, color: 'var(--accent)' })}</i><b>${esc(title)}</b><span>${esc(text || '')}</span>`;
  h.appendChild(el);
  const entry = { el, t: Date.now(), sum: m ? +m[1] : 0, timer: setTimeout(() => drop(el), 2600) };
  if (m) last = entry;
}
function drop(el) { el.classList.add('out'); setTimeout(() => el.remove(), 400); }

const queue = [];
let showing = false;
/** Große Karte mit Konfetti; mehrere nacheinander */
export function celebrate(c) {
  queue.push(c);
  if (!showing) next();
}
function next() {
  const c = queue.shift();
  if (!c) { showing = false; return; }
  showing = true;
  const el = document.createElement('div');
  el.className = `rw-cele ${c.kind || ''}`;
  el.style.setProperty('--c', c.color || '#f2b53a');
  el.innerHTML = `<div class="rw-cele-card" role="status"><div class="rw-cele-ic">${symbol(c.icon || 'star', 56, c.color || 'var(--accent)')}</div><b>${esc(c.title)}</b><span>${esc(c.text || '')}</span></div>${confetti()}`;
  document.body.appendChild(el);
  const close = () => { el.classList.add('out'); setTimeout(() => { el.remove(); next(); }, 300); };
  el.addEventListener('click', close);
  setTimeout(close, 2800);
}
function confetti() {
  if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) return '';
  const cols = ['#f2b53a', '#8b7cff', '#00cd9c', '#3fb6ff', '#ff7a59', '#e05cc4'];
  let s = '<div class="rw-confetti" aria-hidden="true">';
  for (let i = 0; i < 36; i++) {
    s += `<i style="--x:${(Math.random() * 2 - 1).toFixed(2)};--y:${(Math.random() * -1 - 0.3).toFixed(2)};--r:${Math.round(Math.random() * 720)}deg;--d:${(Math.random() * 0.3).toFixed(2)}s;background:${cols[i % cols.length]}"></i>`;
  }
  return s + '</div>';
}
