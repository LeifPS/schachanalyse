// Gezeichnete Symbole (24×24, Linien) für Erfolge, Rückblick und Karten. Keine Emojis.
// icon(id) → SVG-Text für HTML, drawIcon(ctx, id, …) → dasselbe auf ein Canvas.
const P = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z M15.5 15.5 20 20',
  swords: 'M5 4l10 10 M5 4h4 M5 4v4 M19 4 9 14 M19 4h-4 M19 4v4 M13 16l2.5 2.5 M11 16l-2.5 2.5 M16 15l3.5 3.5 M8 15l-3.5 3.5',
  chart: 'M4 20h16 M5 15l4-4 3 3 6-7 M14 7h4v4',
  bolt: 'M13 3 5 13.5h6L10 21l9-11h-6z',
  sun: 'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8z M12 2v2.5 M12 19.5V22 M4.9 4.9l1.8 1.8 M17.3 17.3l1.8 1.8 M2 12h2.5 M19.5 12H22 M4.9 19.1l1.8-1.8 M17.3 6.7l1.8-1.8',
  flame: 'M12 3c1 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.3 1.2-4 2.6-5.2.3 1.8 1.1 2.8 2.2 3.2C11.1 9 11 6 12 3z',
  levelup: 'M6 13l6-6 6 6 M6 19l6-6 6 6',
  rotate: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3 M4.5 3.5v4h4',
  knight: 'M8 20h9.5 M9 20c-.2-3.3 1.2-5.6 3.6-7.4-1.7-.3-3 .2-4.3 1.6L6.5 12.4C7.8 8.6 10.4 5.8 14 5l1-2 1.2 2.6c2.2 1.6 3 4.6 2.2 8.4-.5 2.4-1.4 4-1.4 6',
  tree: 'M12 21v-8 M12 13 6.5 8.5 M12 13l5.5-4.5 M12 13V5 M6.5 8.5a1.6 1.6 0 1 0 0 .1z M17.5 8.5a1.6 1.6 0 1 0 0 .1z M12 4.5a1.6 1.6 0 1 0 0 .1z M8 21h8',
  rook: 'M7 20h10 M8.3 20l.9-8.5h5.6l.9 8.5 M7.5 11.5h9 M7.5 11.5V5h2v2h1.8V5h1.4v2h1.8V5h2v6.5',
  compass: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M15.5 8.5l-2 5-5 2 2-5z',
  bot: 'M6.5 8.5h11v10h-11z M10 13h.01 M14 13h.01 M10 16h4 M12 8.5V5.5 M12 4.5h.01 M4 13h2.5 M17.5 13H20',
  sword: 'M19.5 4.5 9.5 14.5 M19.5 4.5h-4 M19.5 4.5v4 M7.5 12.5l4 4 M8.5 15.5 4.5 19.5',
  target: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10z M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  crown: 'M4 18.5h16 M4.5 18.5 3.5 8l4.8 3.6L12 5l3.7 6.6L20.5 8l-1 10.5',
  spark: 'M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2z',
  rocket: 'M12 3c3 2 5 6.2 4 11l-4 3-4-3c-1-4.8 1-9 4-11z M12 9.5a1 1 0 1 0 0 .1z M8 14l-3 2 1 3.5 3-1.5 M16 14l3 2-1 3.5-3-1.5',
  moon: 'M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z',
  sunrise: 'M3 18h18 M7 18a5 5 0 0 1 10 0 M12 4v5 M9.5 6.5 12 4l2.5 2.5 M4.6 11.6l1.6 1.6 M19.4 11.6l-1.6 1.6',
  calendar: 'M4 6h16v14H4z M4 10.5h16 M8 3v4.5 M16 3v4.5 M8.5 14.5h2 M13.5 14.5h2',
  comeback: 'M9 14 4 9l5-5 M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  gem: 'M6.5 4h11l3.5 5-9 11L3 9z M3 9h18 M9.5 4 12 20 M14.5 4 12 20',
  double: 'M9 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z M15 6.5a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11z',
  film: 'M4 5h16v14H4z M8 5v14 M16 5v14 M4 9.5h4 M4 14.5h4 M16 9.5h4 M16 14.5h4',
  share: 'M12 3v12 M7.5 7.5 12 3l4.5 4.5 M5 12.5V20h14v-7.5',
  shield: 'M12 3l7 3v5.5c0 4.5-3 7.8-7 9.5-4-1.7-7-5-7-9.5V6z',
  trophy: 'M8 4h8v5.5a4 4 0 0 1-8 0z M8 6H5a3 3 0 0 0 3 4 M16 6h3a3 3 0 0 1-3 4 M12 13.5v3.5 M8.5 21h7 M10 17h4l.5 4h-5z',
  infinity: 'M4 12c0-2.8 3-4 5-2l6 4c2 2 5 .8 5-2s-3-4-5-2l-6 4c-2 2-5 .8-5-2z',
  bulb: 'M9.5 18h5 M10.5 21h3 M12 3a6 6 0 0 0-3.8 10.6c.8.7 1.3 1.6 1.3 2.4h5c0-.8.5-1.7 1.3-2.4A6 6 0 0 0 12 3z',
  books: 'M4 19.5v-14h4.5v14z M8.5 19.5v-14H13v14z M13.5 6.5l4.4-1 2.6 13.4-4.4 1z',
  arrowUp: 'M12 19V5 M6 11l6-6 6 6',
  arrowDown: 'M12 5v14 M6 13l6 6 6-6',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z',
};
export const ICON_IDS = Object.keys(P);

/** Inline-SVG; color = Strichfarbe (Standard: aktuelle Textfarbe) */
export function icon(id, { size = 20, cls = '', color = 'currentColor', width = 1.8 } = {}) {
  const d = P[id] || P.star;
  return `<svg class="rw-ic ${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
/** Für SVG-Einbettung in ein größeres SVG (z. B. Medaillen): Pfad zentriert auf (cx, cy) mit Größe s */
export function iconGroup(id, cx, cy, s, color = '#fff', width = 1.8) {
  const k = s / 24;
  return `<g transform="translate(${cx - s / 2} ${cy - s / 2}) scale(${k})"><path d="${P[id] || P.star}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
}
/** Auf ein Canvas zeichnen (Mitte x, y; Kantenlänge size) */
export function drawIcon(g, id, x, y, size, color = '#fff', width = 1.8) {
  g.save();
  g.translate(x - size / 2, y - size / 2);
  g.scale(size / 24, size / 24);
  g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round';
  g.stroke(new Path2D(P[id] || P.star));
  g.restore();
}

/** Symbol für Ränge und Feiern: Figuren-Buchstabe (P, N, B, R, Q, K) als Bild des gewählten Figurensatzes, sonst Linien-Symbol */
export function symbol(id, size = 20, color) {
  if (/^[PNBRQK]$/.test(id || '')) {
    let set = 'staunty';
    try { set = document.body.dataset.pieces || set; } catch {}
    return `<img class="rw-ic rw-piece" src="/pieces/${set}/w${id}.svg" width="${size}" height="${size}" alt="">`;
  }
  return icon(id, { size, color });
}
