// Teilen-Karten als Bild (Canvas → PNG): Level, Serie, Abzeichen, Jahresrückblick.
// Auf dem Handy über das Teilen-Menü, sonst als Download.
import { BADGES, SPECIALS, TIERS } from './logic.js';

const W = 1080, H = 1350;
const FONT = 'Inter, system-ui, -apple-system, Segoe UI, sans-serif';

function base(accent = '#f2b53a', accent2 = '#8b7cff') {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1016'; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col + '55'); rg.addColorStop(1, col + '00'); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
  glow(W * 0.85, H * 0.1, 700, accent2);
  glow(W * 0.1, H * 0.95, 750, accent);
  // Schachbrett-Muster dezent
  g.globalAlpha = 0.035; g.fillStyle = '#fff';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2) g.fillRect(W - 360 + x * 45, H - 360 + y * 45, 45, 45);
  g.globalAlpha = 1;
  // Kopf
  g.fillStyle = accent; g.font = `800 34px ${FONT}`; g.textBaseline = 'alphabetic';
  g.fillText('♞ AFTERCHESS', 80, 110);
  return { c, g };
}
function text(g, s, x, y, { size = 40, weight = 600, color = '#e8ecf3', align = 'left', max = 0 } = {}) {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align;
  if (max) { while (g.measureText(s).width > max && size > 14) { size -= 2; g.font = `${weight} ${size}px ${FONT}`; } }
  g.fillText(s, x, y); g.textAlign = 'left';
}
function rrect(g, x, y, w, h, r, fill, stroke) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = 2; g.stroke(); }
}
function ringArc(g, x, y, r, p, col, w = 26) {
  g.lineCap = 'round'; g.lineWidth = w;
  g.strokeStyle = '#ffffff16'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = col; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.001, Math.min(1, p))); g.stroke();
}
function hex(g, x, y, r, col, glyph, locked) {
  g.beginPath();
  for (let i = 0; i < 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  g.closePath();
  const lg = g.createLinearGradient(x - r, y - r, x + r, y + r);
  lg.addColorStop(0, col + (locked ? '30' : 'f0')); lg.addColorStop(1, col + (locked ? '10' : '60'));
  g.fillStyle = lg; g.fill(); g.lineWidth = 4; g.strokeStyle = col + (locked ? '50' : 'ff'); g.stroke();
  g.font = `${r * 0.85}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = locked ? 0.3 : 1;
  g.fillStyle = '#fff'; g.fillText(glyph, x, y + 2); g.globalAlpha = 1; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
function footer(g, s) {
  text(g, s || 'Analyse & Training aus deinen eigenen Partien', 80, H - 70, { size: 26, weight: 500, color: '#8b95a7' });
}

export function levelCard(sum, user) {
  const { c, g } = base();
  text(g, user ? `${user}` : 'Mein Schach-Training', 80, 210, { size: 44, weight: 700, color: '#aab3c2', max: 900 });
  ringArc(g, W / 2, 560, 230, sum.pct, '#f2b53a', 34);
  text(g, 'LEVEL', W / 2, 500, { size: 40, weight: 700, color: '#8b95a7', align: 'center' });
  text(g, String(sum.level), W / 2, 640, { size: 190, weight: 800, align: 'center' });
  text(g, `${sum.title.icon} ${sum.title.name}`, W / 2, 880, { size: 64, weight: 800, color: '#f2b53a', align: 'center' });
  text(g, `${sum.xp.toLocaleString('de-DE')} XP gesammelt`, W / 2, 960, { size: 44, weight: 600, align: 'center' });
  rrect(g, 140, 1030, 380, 150, 28, '#ffffff0c', '#ffffff18');
  rrect(g, 560, 1030, 380, 150, 28, '#ffffff0c', '#ffffff18');
  text(g, `🔥 ${sum.streak}`, 330, 1110, { size: 58, weight: 800, align: 'center' });
  text(g, 'Tage Serie', 330, 1155, { size: 28, color: '#8b95a7', align: 'center' });
  text(g, `${sum.badges}`, 750, 1110, { size: 58, weight: 800, align: 'center' });
  text(g, 'Abzeichen-Stufen', 750, 1155, { size: 28, color: '#8b95a7', align: 'center' });
  footer(g);
  return c;
}

export function streakCard(sum, days) {
  const { c, g } = base('#ff7a59', '#f2b53a');
  text(g, '🔥', W / 2, 480, { size: 260, align: 'center' });
  text(g, String(sum.streak), W / 2, 720, { size: 220, weight: 800, align: 'center' });
  text(g, sum.streak === 1 ? 'Tag in Serie' : 'Tage in Serie', W / 2, 800, { size: 56, weight: 700, color: '#ffb48a', align: 'center' });
  // Letzte 5 Wochen als Punkte
  const today = new Date(); today.setHours(12);
  const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  for (let i = 0; i < 35; i++) {
    const d = new Date(today); d.setDate(today.getDate() - 34 + i);
    const xp = days[key(d)]?.xp || 0;
    const x = 175 + (i % 7) * 122, y = 900 + Math.floor(i / 7) * 60;
    g.beginPath(); g.arc(x, y, 20, 0, Math.PI * 2);
    g.fillStyle = xp >= sum.goal ? '#ff7a59' : xp > 0 ? '#ff7a5955' : '#ffffff12'; g.fill();
  }
  text(g, `Bestwert ${Math.max(sum.best, sum.streak)} Tage · Tagesziel ${sum.goal} XP`, W / 2, 1230, { size: 32, color: '#aab3c2', align: 'center' });
  footer(g, ' ');
  return c;
}

export function badgesCard(state, sum) {
  const { c, g } = base('#8b7cff', '#f2b53a');
  text(g, 'Meine Abzeichen', 80, 220, { size: 76, weight: 800 });
  text(g, `Level ${sum.level} · ${sum.title.name} · ${sum.xp.toLocaleString('de-DE')} XP`, 80, 285, { size: 34, color: '#aab3c2' });
  const list = [...BADGES.map(b => ({ glyph: b.glyph, name: b.name, t: state.badges[b.id]?.t || 0 })).sort((a, b) => b.t - a.t),
    ...SPECIALS.filter(s => state.specials[s.id]).map(s => ({ glyph: s.glyph, name: s.name, t: -1 }))].slice(0, 20);
  list.forEach((b, i) => {
    const x = 170 + (i % 5) * 185, y = 420 + Math.floor(i / 5) * 205;
    const col = b.t > 0 ? TIERS[b.t - 1].color : b.t < 0 ? '#8b7cff' : '#3a4352';
    hex(g, x, y, 68, col, b.glyph, b.t === 0);
    text(g, b.name, x, y + 105, { size: 22, weight: 600, color: b.t ? '#e8ecf3' : '#5a6475', align: 'center', max: 175 });
  });
  footer(g);
  return c;
}

/** Zusammenfassung des Jahres */
export function yearCard(y, user) {
  const { c, g } = base();
  text(g, `Mein Schachjahr ${y.year}`, 80, 220, { size: 76, weight: 800, max: 920 });
  if (user) text(g, user, 80, 285, { size: 36, color: '#aab3c2' });
  const p = y.persona;
  text(g, p.icon, 80, 420, { size: 90 });
  text(g, p.name, 200, 400, { size: 54, weight: 800, color: '#f2b53a', max: 800 });
  text(g, 'mein Schach-Typ', 200, 445, { size: 28, color: '#8b95a7' });
  const tiles = [
    [y.games.toLocaleString('de-DE'), 'Partien'],
    [y.score == null ? '–' : `${Math.round(y.score * 100)} %`, `${y.w} S · ${y.d} R · ${y.l} N`],
    [y.rating ? `${y.rating.delta >= 0 ? '+' : ''}${y.rating.delta}` : '–', y.rating ? `Wertung ${y.rating.end} (Spitze ${y.rating.peak})` : 'Wertung'],
    [y.acc == null ? '–' : `${y.acc.toFixed(1)} %`, 'Ø Genauigkeit'],
    [`${Math.round(y.minutes / 60).toLocaleString('de-DE')} h`, 'am Brett'],
    [y.train.xp ? y.train.xp.toLocaleString('de-DE') : String(y.winStreak), y.train.xp ? 'Trainings-XP' : 'Siege in Folge'],
  ];
  tiles.forEach(([v, l], i) => {
    const x = 80 + (i % 2) * 470, yy = 520 + Math.floor(i / 2) * 190;
    rrect(g, x, yy, 450, 165, 28, '#ffffff0c', '#ffffff18');
    text(g, v, x + 32, yy + 88, { size: 62, weight: 800, max: 390 });
    text(g, l, x + 32, yy + 135, { size: 26, color: '#8b95a7', max: 390 });
  });
  const op = y.openings.white[0] || y.openings.black[0];
  if (op) text(g, `Lieblingseröffnung: ${op.name}`, 80, 1140, { size: 32, weight: 600, max: 920 });
  if (y.bestWin) text(g, `Bester Sieg: gegen ${y.bestWin.opp} (${y.bestWin.rating})`, 80, 1190, { size: 32, weight: 600, max: 920 });
  footer(g);
  return c;
}

/** Bild teilen oder speichern. Gibt 'shared' | 'saved' | 'cancel' zurück. */
export async function shareCanvas(canvas, name = 'afterchess.png', title = 'Afterchess') {
  const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ files: [file], title }); return 'shared'; } catch (e) { if (e?.name === 'AbortError') return 'cancel'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'saved';
}

/** Vorschau-Dialog mit Bild und Teilen-Knopf */
export function previewCard(canvas, { name, title, onShared } = {}) {
  const el = document.createElement('div');
  el.className = 'rw-modal';
  el.innerHTML = `<div class="rw-modal-card"><img alt="${title || 'Karte'}" src="${canvas.toDataURL('image/png')}"><div class="rw-modal-act"><button class="btn primary" data-share>Teilen / Speichern</button><button class="btn ghost" data-close>Schließen</button></div></div>`;
  document.body.appendChild(el);
  const close = () => el.remove();
  el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-close]')) close(); });
  el.querySelector('[data-share]').addEventListener('click', async () => {
    const r = await shareCanvas(canvas, name, title);
    if (r !== 'cancel') onShared?.(r);
  });
}
