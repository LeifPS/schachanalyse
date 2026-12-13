// Kleine UI-Bausteine: Bewertungskreise, Bewertungskurve, Hilfen
import { CLASSES } from './classify.js';

// Symbole im chess.com-Stil (selbst gezeichnet): farbiger Kreis, weißes Zeichen
const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  SSS: '<b>!!</b>',
  SS: '<b>!</b>',
  book: svg('<path fill="currentColor" d="M4 5.2C4 4.5 4.6 4 5.3 4.1 7.6 4.3 10 5 12 6.3c2-1.3 4.4-2 6.7-2.2.7-.1 1.3.4 1.3 1.1v11.2c0 .6-.5 1.1-1.1 1.2-2.2.2-4.5.9-6.4 2.2-.3.2-.7.2-1 0C9.6 18.5 7.3 17.8 5.1 17.6 4.5 17.5 4 17 4 16.4z"/><path d="M12 6.6v12.6" stroke="#0003" stroke-width="1.2"/>'),
  S: svg('<path fill="currentColor" d="M12 3.2l2.6 5.5 6 .7-4.4 4.1 1.2 5.9L12 16.5l-5.4 2.9 1.2-5.9-4.4-4.1 6-.7z"/>'),
  A: svg('<path fill="currentColor" d="M3.5 10.5h3v9h-3zM8 19.5V10.4l3.6-6.1c.3-.5.9-.7 1.4-.4 1.1.6 1.6 1.9 1.2 3.1l-.8 2.5h5.1c1.2 0 2 1.1 1.8 2.2l-1.3 6.5c-.2.8-.9 1.3-1.7 1.3z"/>'),
  B: svg('<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  C: '<b>?!</b>',
  D: '<b>?</b>',
  V: svg('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" fill="none"/>'),
  F: '<b>??</b>',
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
