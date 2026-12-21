// Gezeichnete Abzeichen (SVG), Fortschrittsringe und Kalender-Raster.
import { esc } from '../ui.js';
import { TIERS } from './logic.js';

let uid = 0;
/** Medaille: Sechseck mit Farbverlauf je Stufe, Symbol in der Mitte, Sterne für die Stufe */
export function medal(glyph, tier, { size = 72, color = null } = {}) {
  const id = 'rwm' + (++uid);
  const c = color || (tier ? TIERS[tier - 1].color : '#3a4352');
  const lock = !tier && !color;
  const stars = tier ? Array.from({ length: tier }, (_, i) => `<circle cx="${50 + (i - (tier - 1) / 2) * 11}" cy="91" r="3.6" fill="${c}" stroke="#0d1016" stroke-width="1.4"/>`).join('') : '';
  return `<svg class="rw-medal${lock ? ' lock' : ''}" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}" stop-opacity="${lock ? .25 : .95}"/><stop offset="1" stop-color="${c}" stop-opacity="${lock ? .08 : .45}"/></linearGradient>
    <linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
    <path d="M50 4 89 26.5v45L50 94 11 71.5v-45z" fill="url(#${id})" stroke="${c}" stroke-opacity="${lock ? .35 : 1}" stroke-width="3"/>
    <path d="M50 13 81 31v36L50 85 19 67V31z" fill="#0d1016" fill-opacity="${lock ? .55 : .35}"/>
    <path d="M50 4 89 26.5v20L50 30 11 46.5v-20z" fill="url(#${id}s)"/>
    <text x="50" y="52" text-anchor="middle" dominant-baseline="central" font-size="32" ${lock ? 'opacity=".35" filter="grayscale(1)"' : ''}>${esc(glyph)}</text>
    ${stars}
  </svg>`;
}

/** Ring mit Anteil p (0..1) */
export function ring(p, { size = 64, stroke = 7, color = 'var(--accent)', track = '#ffffff14', inner = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return `<span class="rw-ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${(c * Math.max(0, Math.min(1, p))).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg><span class="rw-ring-in">${inner}</span></span>`;
}

/** Kalender der letzten `weeks` Wochen: Kästchen je Tag, Farbe nach XP (Ziel = volle Farbe) */
export function heatmap(days, goal, { weeks = 26, today = new Date() } = {}) {
  const end = new Date(today); end.setHours(0, 0, 0, 0);
  const start = new Date(end); start.setDate(end.getDate() - (weeks * 7 - 1));
  // Wochen beginnen am Montag
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const cells = [];
  const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const months = [];
  for (let d = new Date(start), i = 0; d <= end; d.setDate(d.getDate() + 1), i++) {
    const k = key(d), xp = days[k]?.xp || 0;
    const lv = !xp ? 0 : xp >= goal * 2 ? 4 : xp >= goal ? 3 : xp >= goal / 2 ? 2 : 1;
    const col = Math.floor(i / 7), row = i % 7;
    if (d.getDate() === 1 || i === 0) months.push({ col, name: d.toLocaleDateString('de-DE', { month: 'short' }) });
    cells.push(`<i class="l${lv}" style="grid-column:${col + 1};grid-row:${row + 1}" title="${d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}: ${xp} XP"></i>`);
  }
  const cols = Math.ceil(cells.length / 7);
  return `<div class="rw-heat-wrap"><div class="rw-heat-m" style="grid-template-columns:repeat(${cols},1fr)">${months.map(m => `<span style="grid-column:${m.col + 1}">${esc(m.name)}</span>`).join('')}</div>
    <div class="rw-heat" style="grid-template-columns:repeat(${cols},1fr)">${cells.join('')}</div></div>`;
}
