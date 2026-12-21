// Gezeichnete Rang-Embleme (SVG) für den Ranked-Modus. Keine Bilder, alles aus Pfaden.
// Je höher die Stufe, desto mehr kommt dazu: Form, Flügel, Lorbeer, Edelstein, Krone, Strahlen.
// rankEmblem('laeufer', 2) → SVG-Text für Läufer II. Stufe I/II/III = ein, zwei, drei Rauten unter dem Emblem.
import { TIER } from './ranks.js';

let uid = 0;

// Farben je Rang: hell, mittel, dunkel, Rand
const PAL = {
  bauer: ['#f3c193', '#c47a45', '#6e3a18', '#40200c'],
  springer: ['#ffffff', '#b8c4d2', '#5f6b7c', '#2c3440'],
  laeufer: ['#fff1b0', '#f2b53a', '#9a5f08', '#4d2e02'],
  turm: ['#e4fffb', '#4fd1c5', '#16706a', '#0b3a37'],
  dame: ['#f1e8ff', '#a77bff', '#5428b0', '#26105a'],
  koenig: ['#fffbe6', '#ffd76a', '#6b3cc9', '#3a1a4a'],
};

// Figuren als gefüllte Silhouetten im Feld 0..40 (Mitte 20, Fuß bei 37)
const PIECE = {
  pawn: 'M20 4.5a6.2 6.2 0 0 1 3.9 11 L26.5 18.5 H13.5 L16.1 15.5 A6.2 6.2 0 0 1 20 4.5Z M15.5 20.5 H24.5 C24.5 26 27 29.5 29.5 32.5 H10.5 C13 29.5 15.5 26 15.5 20.5Z M8.5 33.5 H31.5 V37 H8.5Z',
  knight: 'M11.5 32.5 C11 26.5 14.5 23 18.5 20 C15.5 21 12.8 22 10.8 24.4 L8.2 21.2 C8.4 14.6 13.4 8.2 20.6 7.2 L22.6 3.6 L24.8 7.6 C30 9.8 32.4 15.6 31.4 22.2 C30.8 26.6 28.8 29.6 28.6 32.5Z M8.5 33.5 H31.5 V37 H8.5Z',
  bishop: 'M20 2.2a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 1 1 0-4.6Z M20 7.6 C25.6 11 27.6 15.4 25.4 20 H14.6 C12.4 15.4 14.4 11 20 7.6Z M14.4 21.4 H25.6 V24 H14.4Z M15.8 25.2 H24.2 C24.4 28.4 26 30.6 27.4 32.5 H12.6 C14 30.6 15.6 28.4 15.8 25.2Z M8.5 33.5 H31.5 V37 H8.5Z',
  rook: 'M10.5 4.5 H15 V8 H17.8 V4.5 H22.2 V8 H25 V4.5 H29.5 V13 L27 15.5 H13 L10.5 13Z M14 17 H26 L27.4 30 H12.6Z M10.5 30.8 H29.5 V33 H10.5Z M8.5 33.5 H31.5 V37 H8.5Z',
  queen: 'M7.6 9.6 L14 22 H26 L32.4 9.6 L25 16.2 L20 6 L15 16.2Z M14.2 23.4 H25.8 L27.6 32.5 H12.4Z M8.5 33.5 H31.5 V37 H8.5Z M7.6 6.4a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4Z M32.4 6.4a2.2 2.2 0 1 1 0 4.4a2.2 2.2 0 1 1 0-4.4Z M20 2.4a2.3 2.3 0 1 1 0 4.6a2.3 2.3 0 1 1 0-4.6Z',
  king: 'M18.8 1.8 H21.2 V5 H24 V7.4 H21.2 V10.6 H18.8 V7.4 H16 V5 H18.8Z M20 11.4 C27.6 11.4 29.6 15.4 26.6 21.6 H13.4 C10.4 15.4 12.4 11.4 20 11.4Z M13.6 23 H26.4 L27.8 32.5 H12.2Z M8.5 33.5 H31.5 V37 H8.5Z',
};

// Grundformen, Mitte (60, 58). Jeder Rang hat seine eigene Form.
const SHAPE = {
  disc: 'M60 26a32 32 0 1 1 0 64a32 32 0 1 1 0-64Z',
  shield: 'M60 22 L89 31 V57 C89 76 77 89 60 97 C43 89 31 76 31 57 V31Z',
  hex: 'M60 21 L92 39.5 V76.5 L60 95 L28 76.5 V39.5Z',
  tower: 'M30 22 H40 V29 H50 V22 H70 V29 H80 V22 H90 V58 C90 77 77 90 60 98 C43 90 30 77 30 58Z',
  crystal: 'M60 18 L90 38 L84 78 L60 98 L36 78 L30 38Z',
  crest: 'M60 16 L72 24 L91 26 V58 C91 78 77 91 60 99 C43 91 29 78 29 58 V26 L48 24Z',
  star: 'M60 14 L71 30 L90 28 L86 48 L96 60 L84 72 L86 92 L68 88 L60 102 L52 88 L34 92 L36 72 L24 60 L34 48 L30 28 L49 30Z',
};
const FORM = { bauer: 'disc', springer: 'shield', laeufer: 'hex', turm: 'tower', dame: 'crystal', koenig: 'crest' };

// Was jede Stufe zusätzlich bekommt: I schlicht, II mit Schmuck, III mit mehr Schmuck und Edelstein.
// Wie bei Rocket League sieht man die Stufe am Logo, nicht nur an der Zahl.
const DECOR = {
  bauer: [{ grain: true }, { grain: true, rivets: true, laurel: 1 }, { grain: true, rivets: true, laurel: 2, gem: 1 }],
  springer: [{ rivets: true }, { rivets: true, wings: 1 }, { wings: 2, gem: 1, facets: true }],
  laeufer: [{}, { laurel: 1, gem: 1 }, { laurel: 2, wings: 1, gem: 2 }],
  turm: [{ rivets: true }, { wings: 2, rivets: true }, { wings: 3, gem: 2, rays: 1 }],
  dame: [{ facets: true }, { facets: true, wings: 2, gem: 1 }, { facets: true, wings: 3, laurel: 2, gem: 2, rays: 2 }],
  koenig: [{ wings: 3, crown: true, rays: 3, aura: true, burst: true }],
};
const decorFor = (tier, div) => { const l = DECOR[tier] || [{}]; return l[Math.max(0, Math.min(l.length - 1, (div || 1) - 1))]; };

/** Ein Blatt/eine Feder entlang der x-Achse, Länge l, Breite w */
const leaf = (l, w) => `M0 0 Q${l * 0.45} ${-w} ${l} 0 Q${l * 0.45} ${w} 0 0Z`;

function wings(level, fill, edge) {
  const n = [0, 4, 5, 7][level], len = [0, 22, 29, 36][level];
  let side = '';
  for (let i = n - 1; i >= 0; i--) { // untere Federn zuerst, obere liegen darüber
    const t = n > 1 ? i / (n - 1) : 0;
    const a = 208 - t * 46; // oben steil nach links oben, unten flach
    const l = len * (1 - t * 0.45);
    side += `<path d="${leaf(l, 5.8 - t * 1.4)}" transform="translate(${(32 + t * 3).toFixed(1)} ${(38 + t * 26).toFixed(1)}) rotate(${a.toFixed(0)})" fill="${fill}" stroke="${edge}" stroke-width="1.3" stroke-linejoin="round"/>`;
  }
  return `<g>${side}</g><g transform="translate(120 0) scale(-1 1)">${side}</g>`;
}

function laurel(level, fill, edge) {
  const n = level === 2 ? 7 : 6, r = 43;
  const pt = th => [60 + Math.cos(th * Math.PI / 180) * r, 58 + Math.sin(th * Math.PI / 180) * r];
  const [x0, y0] = pt(100), [x1, y1] = pt(205);
  let side = `<path d="M${x0.toFixed(1)} ${y0.toFixed(1)} A${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}" fill="none" stroke="${edge}" stroke-width="2.2" stroke-linecap="round"/>`;
  for (let i = 0; i < n; i++) {
    const th = 108 + i * (92 / (n - 1)), [x, y] = pt(th), dir = th + 90;
    for (const tilt of [-32, 32]) side += `<path d="${leaf(11, 3.6)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(dir + tilt).toFixed(0)})" fill="${fill}" stroke="${edge}" stroke-width="1"/>`;
  }
  return `<g>${side}</g><g transform="translate(120 0) scale(-1 1)">${side}</g>`;
}

function rays(level, color, id, animate) {
  const n = [0, 12, 16, 20][level], r = [0, 52, 56, 58][level];
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = a + Math.PI / n * 0.35;
    d += `M60 58 L${(60 + Math.cos(a) * r).toFixed(1)} ${(58 + Math.sin(a) * r).toFixed(1)} L${(60 + Math.cos(b) * r).toFixed(1)} ${(58 + Math.sin(b) * r).toFixed(1)}Z`;
  }
  const spin = animate ? `<animateTransform attributeName="transform" type="rotate" from="0 60 58" to="360 60 58" dur="${level === 3 ? 24 : 40}s" repeatCount="indefinite"/>` : '';
  return `<defs><radialGradient id="${id}r"><stop offset=".35" stop-color="${color}" stop-opacity=".8"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs>
    <g><path d="${d}" fill="url(#${id}r)">${spin}</path></g>`;
}

function crown(p, id) {
  return `<g><path d="M43 26 L45 9 L52.5 17 L60 5 L67.5 17 L75 9 L77 26Z" fill="url(#${id}m)" stroke="${p[3]}" stroke-width="1.6" stroke-linejoin="round"/>
    <circle cx="45" cy="9" r="2.4" fill="${p[0]}"/><circle cx="60" cy="5" r="2.8" fill="${p[0]}"/><circle cx="75" cy="9" r="2.4" fill="${p[0]}"/>
    <path d="M47 22.5 H73" stroke="${p[3]}" stroke-width="1.2" opacity=".6"/></g>`;
}

function gem(level, p, y = 22) {
  const s = level === 2 ? 1.25 : 1;
  return `<g transform="translate(60 ${y}) scale(${s})"><path d="M0 -8 L7 0 L0 9 L-7 0Z" fill="${p[0]}" stroke="${p[3]}" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M0 -8 L0 9 M-7 0 H7" stroke="${p[1]}" stroke-width=".9" opacity=".8"/></g>`;
}

function pips(div, p) {
  if (!div) return '';
  const n = div; // I → 1, II → 2, III → 3
  let g = '';
  for (let i = 0; i < n; i++) {
    const x = 60 + (i - (n - 1) / 2) * 12;
    g += `<path d="M${x} 104 l4.5 4.5 -4.5 4.5 -4.5 -4.5Z" fill="${p[0]}" stroke="${p[3]}" stroke-width="1.4" stroke-linejoin="round"/>`;
  }
  return g;
}

/** Emblem als SVG-Text. div: 1, 2, 3 für I, II, III (0 beim König). */
export function rankEmblem(tier, div = 0, { size = 96, animate = true, title = '' } = {}) {
  const id = 'rk' + (++uid);
  const p = PAL[tier] || PAL.bauer;
  const d = decorFor(tier, div);
  const shape = SHAPE[FORM[tier]];
  const piece = PIECE[TIER[tier]?.piece || 'pawn'];
  const legend = tier === 'koenig';
  const metal = legend
    ? `<linearGradient id="${id}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6c8"/><stop offset=".3" stop-color="#ffd76a"/><stop offset=".55" stop-color="#ff8fb8"/><stop offset=".8" stop-color="#9b8bff"/><stop offset="1" stop-color="#5fe0ff"/>${animate ? '<animateTransform attributeName="gradientTransform" type="rotate" values="0 .5 .5;360 .5 .5" dur="9s" repeatCount="indefinite"/>' : ''}</linearGradient>`
    : `<linearGradient id="${id}m" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${p[0]}"/><stop offset=".45" stop-color="${p[1]}"/><stop offset="1" stop-color="${p[2]}"/></linearGradient>`;
  const inner = `<radialGradient id="${id}i" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="${p[2]}"/><stop offset="1" stop-color="#0b0e14"/></radialGradient>`;
  const piecePaint = `<linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="${p[0]}"/></linearGradient>`;
  const shine = `<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></linearGradient>`;
  const clip = `<clipPath id="${id}c"><path d="${shape}"/></clipPath>`;

  const parts = [];
  if (d.aura) parts.push(`<circle cx="60" cy="58" r="50" fill="url(#${id}m)" opacity=".22">${animate ? '<animate attributeName="r" values="46;54;46" dur="3.2s" repeatCount="indefinite"/>' : ''}</circle>`);
  if (d.burst) parts.push(`<path d="${SHAPE.star}" transform="translate(60 58) scale(1.32) translate(-60 -58)" fill="url(#${id}m)" stroke="${p[3]}" stroke-width="1.6" stroke-linejoin="round" opacity=".9"/>`);
  if (d.rays) parts.push(rays(d.rays, legend ? '#ffe39a' : p[1], id, animate));
  if (d.wings) parts.push(wings(d.wings, `url(#${id}m)`, p[3]));
  if (d.laurel) parts.push(laurel(d.laurel, legend ? '#ffd76a' : d.laurel === 2 ? '#f2b53a' : p[1], p[3]));
  // Hauptform mit Rand, dunkler Innenfläche und Glanz
  parts.push(`<path d="${shape}" fill="url(#${id}m)" stroke="${div === 3 || legend ? p[0] : p[3]}" stroke-width="${div === 3 || legend ? 3 : 2.4}" stroke-linejoin="round"/>`);
  parts.push(`<path d="${shape}" transform="translate(60 58) scale(.8) translate(-60 -58)" fill="url(#${id}i)" stroke="${p[3]}" stroke-width="1.5" stroke-linejoin="round"/>`);
  if (d.grain) parts.push(`<g clip-path="url(#${id}c)" fill="none" stroke="${p[2]}" stroke-width="1.1" opacity=".55"><path d="M30 40 C45 36 52 46 66 40 S84 34 92 38"/><path d="M28 80 C42 76 50 84 64 80 S84 74 92 78"/><path d="M40 90 C52 86 62 94 78 88"/></g>`);
  if (d.rivets) parts.push([[38, 36], [82, 36], [60, 92]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.1" fill="${p[0]}" stroke="${p[3]}" stroke-width="1"/>`).join(''));
  if (d.facets) parts.push(`<path d="M60 18 L60 30 M30 38 L40.5 42 M90 38 L79.5 42 M36 78 L44 74 M84 78 L76 74 M60 98 L60 86" stroke="${p[0]}" stroke-width="1.4" opacity=".75"/>`);
  parts.push(`<path d="${shape}" fill="url(#${id}s)" clip-path="url(#${id}c)" transform="translate(0 -1)" opacity=".9" style="mix-blend-mode:screen"/>`);
  // Figur
  parts.push(`<g transform="translate(60 58) scale(1.32) translate(-20 -20)"><path d="${piece}" fill="url(#${id}p)" stroke="${p[3]}" stroke-width="1.6" stroke-linejoin="round"/></g>`);
  if (d.star) parts.push(`<path d="M60 74.5 l2 4 4.4.6 -3.2 3 .8 4.4 -4 -2.1 -4 2.1 .8 -4.4 -3.2 -3 4.4 -.6Z" fill="${p[0]}" stroke="${p[3]}" stroke-width="1"/>`);
  if (d.gem) parts.push(gem(d.gem, p, d.crown ? 91 : FORM[tier] === 'crest' ? 20 : 22));
  if (d.crown) parts.push(crown(p, id));
  if (legend && animate) parts.push(`<g fill="#fff">${[[30, 24, 0], [92, 30, 1.1], [98, 84, .5], [22, 86, 1.7]].map(([x, y, b]) => `<path d="M${x} ${y - 5} L${x + 1.3} ${y - 1.3} L${x + 5} ${y} L${x + 1.3} ${y + 1.3} L${x} ${y + 5} L${x - 1.3} ${y + 1.3} L${x - 5} ${y} L${x - 1.3} ${y - 1.3}Z" opacity="0"><animate attributeName="opacity" values="0;1;0" dur="2.4s" begin="${b}s" repeatCount="indefinite"/></path>`).join('')}</g>`);
  parts.push(pips(div, p));

  const label = title || (TIER[tier]?.name ?? tier);
  return `<svg class="rk-emblem rk-${tier}" viewBox="0 -2 120 120" width="${size}" height="${size}" role="img" aria-label="${label}">
    <defs>${metal}${inner}${piecePaint}${shine}${clip}</defs>${parts.join('')}</svg>`;
}
