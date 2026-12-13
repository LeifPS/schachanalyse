// Kleine UI-Bausteine: Bewertungskreise, Bewertungskurve, Hilfen
import { CLASSES } from './classify.js';

// Eigene Symbole (Spielmarken-Stil): alle Zeichen als Vektorformen, damit sie auch
// in 17 px scharf bleiben. Kategorien und Farben angelehnt an chess.com.
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// Ausrufe- und Fragezeichen kantig (keine runden Enden), Punkt als Quadrat
const ex = (x, s = 1) => `<g transform="translate(${x} 12) scale(${s}) translate(-12 -12)"><path fill="currentColor" d="M9.9 4.3h4.2l-.7 10.2h-2.8z"/><rect x="10.3" y="16.3" width="3.4" height="3.4" rx=".3" fill="currentColor"/></g>`;
const QPATH = 'M8.1 9.2V8.6c0-2.3 1.7-3.8 3.9-3.8s3.9 1.4 3.9 3.5c0 1.6-.9 2.5-2.2 3.3-1 .6-1.6 1.1-1.6 2.3v.6';
// edge: schmaler Rand in Kreisfarbe, damit sich überlappende Zeichen sauber abheben
const qu = (x, s = 1, edge = false) => `<g transform="translate(${x} 12) scale(${s}) translate(-12 -12)">${edge ? `<path d="${QPATH}" fill="none" style="stroke:var(--c)" stroke-width="5.8" stroke-linejoin="round" stroke-linecap="square"/><rect x="9" y="14.9" width="6.2" height="6.2" rx="1" style="fill:var(--c)"/>` : ''}<path d="${QPATH}" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="butt" stroke-linejoin="miter"/><rect x="10.4" y="16.3" width="3.4" height="3.4" rx=".3" fill="currentColor"/></g>`;
const ICONS = {
  SSS: svg(ex(8.3, .92) + ex(15.7, .92)),
  SS: svg(ex(12)),
  book: svg('<path fill="currentColor" d="M3.8 6.1c0-.7.6-1.2 1.3-1.1 2.5.3 4.9 1.1 6.9 2.4 2-1.3 4.4-2.1 6.9-2.4.7-.1 1.3.4 1.3 1.1v10.6c0 .6-.4 1.1-1 1.2-2.4.4-4.6 1.2-6.6 2.5a1 1 0 0 1-1.2 0c-2-1.3-4.2-2.1-6.6-2.5-.6-.1-1-.6-1-1.2z"/><path d="M12 7.7v11.6" stroke="#0000004d" stroke-width="1.1"/>'),
  S: svg('<path fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" d="M12 3.6l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.3 6.9 19l1.1-5.6-4.2-3.9 5.7-.7z"/>'),
  A: svg('<path fill="currentColor" d="M4 10.6h2.6c.5 0 .9.4.9.9v7.6c0 .5-.4.9-.9.9H4c-.5 0-.9-.4-.9-.9v-7.6c0-.5.4-.9.9-.9z"/><path fill="currentColor" d="M9 19.5v-8.6l3.4-5.6c.4-.7 1.3-.9 1.9-.4.9.7 1.2 1.9.8 3l-.6 1.9h4.4c1.2 0 2.1 1.1 1.9 2.3l-1.2 5.9c-.2 1-1 1.6-2 1.6H9.9a.9.9 0 0 1-.9-.1z"/>'),
  B: svg('<path d="M5.2 12.6l4.3 4.3 9.3-9.4" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  C: svg(qu(8.9, .86) + ex(16.7, .86)),
  D: svg(qu(12)),
  V: svg('<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" fill="none"/>'),
  F: svg(qu(15.7, .86) + qu(8.5, .86, true)),
};

export function badge(cls, extra = '') {
  const c = CLASSES[cls];
  if (!c) return '';
  const inner = ICONS[cls] || '';
  return `<span class="bd bd-${cls} ${extra}" title="${c.name}">${inner}</span>`;
}

// Züge mit Figurensymbolen statt Buchstaben (wie bei chess.com)
const PN = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };
export function fig(san, color) {
  const c = 'white'; // helle Symbole sind auf dunklem Grund besser lesbar
  const ic = l => `<i class="pc ${PN[l]} ${c}"></i>`;
  let s = esc(san);
  s = s.replace(/^([KQRBN])/, (_, l) => ic(l));
  s = s.replace(/=([QRBN])/, (_, l) => '=' + ic(l));
  return `<span class="fig">${s}</span>`;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];

// Bewertungskurve (Gewinnchance Weiß 0..1 je Stellung)
export function drawGraph(svg, wins, { cur = 0, total = 0, marks = [], onPick } = {}) {
  const W = svg.clientWidth || 300, H = svg.clientHeight || 90;
  const n = Math.max(total, wins.length - 1, 1);
  const x = i => (i / n) * W;
  const y = v => H - v * H;
  let d = `M0 ${H} `;
  wins.forEach((v, i) => { if (v != null) d += `L${x(i).toFixed(1)} ${y(v).toFixed(1)} `; });
  let last = wins.length - 1;
  while (last > 0 && wins[last] == null) last--;
  d += `L${x(Math.max(0, last)).toFixed(1)} ${H} Z`;
  let dots = '';
  for (const m of marks) {
    if (wins[m.i + 1] == null) continue;
    dots += `<circle class="gdot gd-${m.cls}" cx="${x(m.i + 1).toFixed(1)}" cy="${y(wins[m.i + 1]).toFixed(1)}" r="3.6"/>`;
  }
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `
    <rect width="${W}" height="${H}" class="gbg"/>
    <path d="${d}" class="garea"/>
    <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="gmid"/>
    <line x1="${x(cur)}" x2="${x(cur)}" y1="0" y2="${H}" class="gcur"/>
    ${dots}`;
  svg.onclick = e => {
    if (!onPick) return;
    const r = svg.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / r.width) * n);
    onPick(Math.max(0, Math.min(n, i)));
  };
}

export function timeAgo(ts) {
  const d = (Date.now() - ts) / 1000;
  if (d < 3600) return `vor ${Math.max(1, Math.round(d / 60))} Min.`;
  if (d < 86400) return `vor ${Math.round(d / 3600)} Std.`;
  if (d < 86400 * 30) return `vor ${Math.round(d / 86400)} Tagen`;
  return new Date(ts).toLocaleDateString('de-DE');
}

// Spieler-Feld: Farbfeld, bei chess.com-Spielern mit echtem Profilbild darüber
export function avatar(color, name, isCC, cls = '') {
  const img = isCC && name && /^[A-Za-z0-9_-]{1,40}$/.test(name)
    ? `<img src="/api/avatar/${encodeURIComponent(name.toLowerCase())}?v=2" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : '';
  return `<span class="avatar ${color} ${cls}">${img}</span>`;
}
export const isCCGame = g => String(g.id || '').startsWith('cc-') || /chess\.com/i.test(g.headers?.Site || '');

// Flagge eines Landes ({ file, name } aus countryOf) als kleines Bild
export function flag(c) {
  if (!c) return '';
  return `<img class="flag" src="/flags/${encodeURIComponent(c.file)}.svg" alt="${esc(c.name)}" title="${esc(c.name)}" loading="lazy" onerror="this.remove()">`;
}
