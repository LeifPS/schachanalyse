// Schlüssel einer Stellung für das Eröffnungsbuch. Rein, ohne Abhängigkeiten:
// wird von der App und von scripts/gen-book.mjs gleich benutzt.
//
// Schlüssel = Figurenstellung, Zugrecht, Rochaderechte, en-passant-Feld (nur wenn
// überhaupt ein Bauer schlagen könnte). Zugzähler zählen nicht, damit Zugumstellungen
// in derselben Stellung landen.

export function bookKey(fen) {
  const [board, turn = 'w', castle = '-', ep = '-'] = String(fen).trim().split(/\s+/);
  return `${board} ${turn} ${normCastle(castle)} ${epUsable(board, turn, ep) ? ep : '-'}`;
}

function normCastle(c) {
  if (!c || c === '-') return '-';
  const s = ['K', 'Q', 'k', 'q'].filter(x => c.includes(x)).join('');
  return s || '-';
}

// en passant zählt nur, wenn ein Bauer der ziehenden Seite daneben steht
function epUsable(board, turn, ep) {
  if (!/^[a-h][36]$/.test(ep)) return false;
  const rows = board.split('/');
  const file = ep.charCodeAt(0) - 97;
  // Weiß am Zug: geschlagener Bauer steht auf Reihe 5 (rows[3]); Schwarz am Zug: Reihe 4 (rows[4])
  const row = expand(rows[turn === 'w' ? 3 : 4] || '');
  const pawn = turn === 'w' ? 'P' : 'p';
  return row[file - 1] === pawn || row[file + 1] === pawn;
}
function expand(r) { return r.replace(/\d/g, d => '.'.repeat(+d)); }

// 53-Bit-Hash (cyrb53): id als Base36, shard = 0 … SHARDS-1
export const SHARDS = 2048;
export function posHash(key) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < key.length; i++) { const c = key.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const n = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return { id: n.toString(36), shard: (h1 >>> 0) % SHARDS };
}

// Wertungsbänder (Lichess-Wertung, Durchschnitt beider Spieler)
export const BANDS = [
  { id: 0, min: 0, max: 1200, label: 'bis 1200' },
  { id: 1, min: 1200, max: 1500, label: '1200–1500' },
  { id: 2, min: 1500, max: 1800, label: '1500–1800' },
  { id: 3, min: 1800, max: 2100, label: '1800–2100' },
  { id: 4, min: 2100, max: 9999, label: '2100+' },
];
export function bandOfLichess(r) {
  for (const b of BANDS) if (r < b.max) return b.id;
  return BANDS.length - 1;
}
// chess.com-Wertungen liegen im Mittelbereich deutlich unter Lichess.
// Stützpunkte grob nach öffentlichen Vergleichstabellen (Blitz/Schnellschach).
const CC2LI = [[400, 850], [800, 1150], [1200, 1450], [1600, 1750], [2000, 2050], [2400, 2400], [2800, 2750]];
export function chesscomToLichess(r) {
  if (r <= CC2LI[0][0]) return CC2LI[0][1] - (CC2LI[0][0] - r);
  for (let i = 1; i < CC2LI.length; i++) {
    const [a, la] = CC2LI[i - 1], [b, lb] = CC2LI[i];
    if (r <= b) return Math.round(la + (lb - la) * (r - a) / (b - a));
  }
  return r - 50;
}
// band(rating, 'chesscom' | 'lichess') -> Band-Index
export function bandFor(rating, source = 'chesscom') {
  if (rating == null || !isFinite(rating)) return null;
  return bandOfLichess(source === 'lichess' ? rating : chesscomToLichess(rating));
}
