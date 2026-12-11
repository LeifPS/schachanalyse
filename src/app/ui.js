// Kleine UI-Bausteine: Bewertungskreise, Bewertungskurve, Hilfen
import { CLASSES } from './classify.js';

const BOOK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5 4.5C5 3.7 5.7 3 6.5 3H19v15H6.6c-.5 0-.9.3-.9.8s.4.7.9.7H19V21H6.5C5.7 21 5 20.3 5 19.5z"/></svg>';

const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" fill="none"/></svg>';

export function badge(cls, extra = '') {
  const c = CLASSES[cls];
  if (!c) return '';
  const inner = cls === 'book' ? BOOK : cls === 'V' ? CROSS : c.label;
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
