// Darstellung: Figurensets und Brettfarben (im Browser gespeichert)
import { lsGet, lsSet } from '../store.js';

// Frei lizenzierte Figurensets (aus lichess-org/lila, siehe README)
export const PIECES = [
  { id: 'staunty', name: 'Staunty', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'gioco', name: 'Gioco', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'maestro', name: 'Maestro', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'cardinal', name: 'Cardinal', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'caliente', name: 'Caliente', by: 'avi', lic: 'CC BY-NC-SA 4.0' },
  { id: 'california', name: 'California', by: 'Jerry S.', lic: 'CC BY-NC-SA 4.0' },
  { id: 'chessnut', name: 'Chessnut', by: 'Alexis Luengas', lic: 'Apache 2.0' },
  { id: 'cburnett', name: 'Klassisch', by: 'Colin M. L. Burnett', lic: 'GPL 2+' },
];
export const pieceSet = () => PIECES.find(p => p.id === lsGet('pieces', 'staunty')) || PIECES[0];

// Brettfarben: [hell, dunkel]. „Mitternacht“ ist das Afterchess-Standardbrett.
export const BOARDS = [
  { id: 'midnight', name: 'Mitternacht', light: '#dfe4ea', dark: '#6f87a6' },
  { id: 'walnut', name: 'Nussbaum', light: '#ecd9b9', dark: '#a87a55' },
  { id: 'sage', name: 'Salbei', light: '#e8ecd8', dark: '#7e9a6e' },
  { id: 'slate', name: 'Schiefer', light: '#c9ccd1', dark: '#6b717b' },
  { id: 'coral', name: 'Koralle', light: '#f1e3d6', dark: '#c9826b' },
  { id: 'ice', name: 'Eis', light: '#eef4f8', dark: '#8fb3c9' },
];
export const boardTheme = () => BOARDS.find(b => b.id === lsGet('board', 'midnight')) || BOARDS[0];

export function applyPrefs() {
  document.body.dataset.pieces = pieceSet().id;
  const b = boardTheme();
  const root = document.documentElement.style;
  root.setProperty('--light', b.light);
  root.setProperty('--dark', b.dark);
}
export function setPref(key, val) { lsSet(key, val); applyPrefs(); }
