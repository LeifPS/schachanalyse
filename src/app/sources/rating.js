// Lichess- und chess.com-Wertungen liegen auf verschiedenen Skalen. Damit das Profil
// beide Quellen zusammen auswerten kann, rechnen wir Lichess-Wertungen ungefähr auf
// die chess.com-Skala um. Stützpunkte: grobe Mittelwerte aus öffentlich verglichenen
// Konten (ChessGoals-Umfrage, Lichess-Blogs zu Umrechnungen). Bewusst einfach und
// stückweise linear; für einzelne Spieler kann es ±150 daneben liegen.
const TABLE = {
  // [lichess, chess.com]
  bullet: [[600, 250], [1000, 550], [1500, 1050], [2000, 1650], [2500, 2350], [3000, 3000]],
  blitz: [[600, 200], [1000, 550], [1500, 1100], [2000, 1700], [2500, 2350], [3000, 3000]],
  rapid: [[600, 250], [1000, 650], [1500, 1150], [2000, 1700], [2500, 2300], [3000, 2800]],
  daily: [[600, 400], [1000, 750], [1500, 1250], [2000, 1750], [2500, 2250], [3000, 2700]],
};

export function lichessToChesscom(rating, tc = 'blitz') {
  if (rating == null || !Number.isFinite(+rating)) return null;
  const t = TABLE[tc] || TABLE.blitz;
  const r = +rating;
  if (r <= t[0][0]) return Math.round(t[0][1] - (t[0][0] - r));
  for (let i = 1; i < t.length; i++) {
    const [x0, y0] = t[i - 1], [x1, y1] = t[i];
    if (r <= x1) return Math.round(y0 + (r - x0) / (x1 - x0) * (y1 - y0));
  }
  const [x, y] = t[t.length - 1];
  return Math.round(y + (r - x));
}
