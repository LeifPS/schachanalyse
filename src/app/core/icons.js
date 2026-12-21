// Eigene Symbole statt Emojis: kleine Strich-Icons im Stil der Navigations-Icons.
// sym('flame') liefert ein Inline-SVG, das sich an Schriftgröße und Textfarbe anpasst.

const S = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';
const arrow = deg => `<g transform="rotate(${deg} 12 12)"><path ${S} d="M12 20V5M6.5 10.5 12 5l5.5 5.5"/></g>`;

const P = {
  flame: `<path ${S} d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.3-5.3 3.6-7.6.3 1.9 1.2 3 2.3 3.6.2-3 1.6-5.6 3.9-7.3-.4 2.6.5 4.3 1.8 6 1.2 1.6 1.9 3.3 1.9 5.3 0 3.6-3 6.2-7 6.2z"/><path ${S} d="M12 21c-1.5 0-2.6-1.1-2.6-2.6 0-1.5 1.2-2.5 1.9-3.8.5.9 1.1 1.3 1.8 1.6.6.7.9 1.4.9 2.2 0 1.5-.9 2.6-2 2.6z"/>`,
  bolt: `<path ${S} d="M13.5 2.5 5 13.5h6l-1 8 8.5-11h-6z"/>`,
  star: `<path ${S} d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>`,
  sparkle: `<path ${S} d="M12 3.5c.7 5 3.5 7.8 8.5 8.5-5 .7-7.8 3.5-8.5 8.5-.7-5-3.5-7.8-8.5-8.5 5-.7 7.8-3.5 8.5-8.5z"/>`,
  play: `<path ${F} d="M8 5.2v13.6c0 .8.9 1.3 1.6.9l10.4-6.8c.6-.4.6-1.3 0-1.7L9.6 4.3C8.9 3.9 8 4.4 8 5.2z"/>`,
  back: `<path ${S} stroke-width="2.2" d="M15 5.5 8.5 12l6.5 6.5"/>`,
  forward: `<path ${S} stroke-width="2.2" d="M9 5.5 15.5 12 9 18.5"/>`,
  first: `<path ${S} stroke-width="2.2" d="M17.5 5.5 11 12l6.5 6.5M7 5.5v13"/>`,
  heart: `<path ${F} d="M12 20.3S3.8 15.4 3.8 9.6A4.4 4.4 0 0 1 12 7.2a4.4 4.4 0 0 1 8.2 2.4c0 5.8-8.2 10.7-8.2 10.7z"/>`,
  timer: `<circle ${S} cx="12" cy="13" r="7.5"/><path ${S} d="M12 9v4l2.5 2.5M9.5 2.8h5"/>`,
  book: `<path ${S} d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13"/>`,
  target: `<circle ${S} cx="12" cy="12" r="8.5"/><circle ${S} cx="12" cy="12" r="4.5"/><circle ${F} cx="12" cy="12" r="1.3"/>`,
  shield: `<path ${S} d="M12 3.5 19 6v5.5c0 4.3-2.9 7.6-7 9-4.1-1.4-7-4.7-7-9V6z"/><path ${S} d="m9 12 2 2 4-4"/>`,
  chart: `<path ${S} stroke-width="2.2" d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>`,
  trend: `<path ${S} d="M3.5 17 9 11.5l3.5 3.5 8-8M15 7h5.5v5.5"/>`,
  help: `<circle ${S} cx="12" cy="12" r="8.5"/><path ${S} d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.7"/><circle ${F} cx="12" cy="16.9" r="1.05"/>`,
  bulb: `<path ${S} d="M9.5 18h5M10.5 21h3M8.5 14.5C7 13.3 6 11.6 6 9.6 6 6.3 8.7 3.5 12 3.5s6 2.8 6 6.1c0 2-1 3.7-2.5 4.9-.6.5-1 1.2-1 2v.5h-5v-.5c0-.8-.4-1.5-1-2z"/>`,
  retry: `<path ${S} d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4"/>`,
  check: `<path ${S} stroke-width="2.4" d="m5 12.5 4.5 4.5L19 7.5"/>`,
  // Taktik-Motive
  hanging: `<circle ${S} cx="12" cy="12" r="7.5"/><circle ${F} cx="12" cy="12" r="3"/>`,
  fork: `<path ${S} d="M12 21v-8.5M12 12.5 6 5.5M12 12.5l6-7M4.2 8.2 6 5.5l3 .6M19.8 8.2 18 5.5l-3 .6"/>`,
  pin: `<path ${S} d="M9 3.5h6M10 3.5v6l-3 3.5h10l-3-3.5v-6M12 13v7.5"/>`,
  skewer: `<circle ${S} cx="9" cy="12" r="2.5"/><circle ${S} cx="15.5" cy="12" r="2.5"/><path ${S} d="M2.5 12h4M11.5 12h1.5M18 12h3.5M19 9l2.5 3-2.5 3"/>`,
  discover: `<path ${S} d="m4 18 6-6-6-6M12 18l6-6-6-6"/>`,
  deflect: `<path ${S} d="M4 6h8a4 4 0 0 1 4 4v9.5M12.5 16l3.5 3.5 3.5-3.5"/>`,
  backrank: `<path ${S} d="M3.5 19.5h17M6.5 15.5v.01M12 15.5v.01M17.5 15.5v.01" stroke-width="2.6"/><path ${S} d="M3.5 11.5h17"/>`,
  bridge: `<path ${S} d="M3 17h18M3 11c3 0 6-3 9-3s6 3 9 3M6 10.5V17M12 8v9M18 10.5V17"/>`,
  key: `<circle ${S} cx="8" cy="12" r="3.5"/><path ${S} d="M11.5 12h9M17 12v3M20.5 12v2.5"/>`,
  square: `<rect ${S} x="5" y="5" width="14" height="14" rx="1.5" stroke-dasharray="3 2.6"/>`,
  // Pfeile
  up: arrow(0), upright: arrow(45), left: arrow(270), down: arrow(180),
  updown: `<path ${S} d="M12 4v16M8 8l4-4 4 4M8 16l4 4 4-4"/>`,
  upup: `<path ${S} d="M12 20V9M7 13l5-5 5 5M7 8l5-5 5 5"/>`,
  // Figuren
  pawn: `<circle ${S} cx="12" cy="7.5" r="3"/><path ${S} d="M9.5 11.5h5M10.3 11.5c0 3-1.5 5.2-3.3 7h10c-1.8-1.8-3.3-4-3.3-7M6 20.5h12"/>`,
  rook: `<path ${S} d="M7 4.5h2v2h2v-2h2v2h2v-2h2V9H7zM8.5 9l-.7 8h8.4l-.7-8M6 20.5h12V17H6z"/>`,
  knight: `<path ${S} d="M8 20.5h10c0-4.5-.5-8.5-2-11.5-1.3-2.6-3.6-4.2-6-4.5L9 6.5 6 9.5 5.5 12 8 13l3-2c-.2 3-2.2 5.2-3 7.5z"/><circle ${F} cx="9.6" cy="8.6" r=".9"/>`,
  bishop: `<circle ${S} cx="12" cy="4" r="1.3"/><path ${S} d="M12 5.5c-2.6 1.8-4 4-4 6.3 0 1.9 1.4 3.2 4 3.2s4-1.3 4-3.2c0-2.3-1.4-4.5-4-6.3zM12 9v3M10.5 10.5h3M9.5 15l-1 3h7l-1-3M6 20.5h12"/>`,
  queen: `<path ${S} d="M6.5 17.5 5 8.5l4 3.5 3-6.5 3 6.5 4-3.5-1.5 9zM6 20.5h12"/><circle ${F} cx="5" cy="7" r="1.3"/><circle ${F} cx="12" cy="4" r="1.3"/><circle ${F} cx="19" cy="7" r="1.3"/>`,
  king: `<path ${S} d="M12 2.5v5M9.5 5h5M7 17.5l-1.5-6c-.5-2.5 2-3.5 3.5-2l3 3 3-3c1.5-1.5 4-.5 3.5 2l-1.5 6zM6 20.5h12"/>`,
};

// Alte Zeichen (z. B. aus Lektions-Daten) auf eigene Symbole abbilden
const GLYPH = {
  '♙': 'pawn', '♟': 'pawn', '♖': 'rook', '♜': 'rook', '♘': 'knight', '♞': 'knight', '♗': 'bishop', '♝': 'bishop',
  '♕': 'queen', '♛': 'queen', '♔': 'king', '♚': 'king', '⚡': 'bolt', '🛡': 'shield', '🌉': 'bridge', '⚿': 'key',
  '⬚': 'square', '▭': 'backrank', '⇕': 'updown', '⇣': 'down', '↗': 'upright', '⇠': 'left', '⇡': 'up', '⇑': 'upup',
  '★': 'star', '✦': 'sparkle', '↺': 'retry', '🔥': 'flame', '🎯': 'target', '📖': 'book', '⏱': 'timer', '📊': 'chart', '💡': 'bulb',
};

export const hasSym = name => !!(P[name] || P[GLYPH[name]]);

/** Inline-SVG-Symbol. name: Symbolname (oder bekanntes Altzeichen). */
export function sym(name, cls = '') {
  const body = P[name] || P[GLYPH[name]] || P.sparkle;
  return `<svg class="sym${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

