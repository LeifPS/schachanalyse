// Insights: Kennzahlen je Partie und je Spieler in sechs Kategorien.
// Reine Logik ohne DOM, damit dieselbe Rechnung im Browser (eigene Partien) und
// im Skript scripts/gen-benchmarks.mjs (Vergleichswerte aus der Lichess-Datenbank) läuft.
// Nur so sind die Perzentile fair: beide Seiten werden exakt gleich gemessen.

// Gewinnchance aus Zentibauern, dieselbe Kurve wie classify.js und Lichess
export const wpOf = cp => 1 / (1 + Math.exp(-0.00368208 * cp));

export const BLUNDER = 0.20;     // Verlust an Gewinnchance, ab dem ein Zug als Patzer zählt
export const MISTAKE = 0.10;
export const WINNING = 0.80;     // ab hier gilt eine Stellung als gewonnen (≈ +3,8)
export const LOSING = 0.20;
export const OPEN_MOVES = 12;    // Eröffnung = die ersten 12 eigenen Züge
export const END_NPM = 26;       // Endspiel ab so wenig Figurenmaterial (wie phaseOf)

// Die Kennzahlen. better: 'low' = kleiner ist besser. min: wie viele Beobachtungen
// ein Spieler braucht, bevor wir den Wert zeigen.
export const METRICS = {
  openLoss:   { cat: 'open', name: 'Verlust je Eröffnungszug', unit: '%', better: 'low', min: 40, fmt: v => (v * 100).toFixed(1) + ' %' },
  openEdge:   { cat: 'open', name: 'Stand nach Zug 12', unit: '%', better: 'high', min: 5, fmt: v => (v >= 0 ? '+' : '') + (v * 100).toFixed(0) + ' %' },
  blunders:   { cat: 'tac', name: 'Patzer je 40 Züge', better: 'low', min: 80, fmt: v => (v * 40).toFixed(2) },
  punish:     { cat: 'tac', name: 'Gegnerpatzer bestraft', better: 'high', min: 6, fmt: v => Math.round(v * 100) + ' %' },
  endLoss:    { cat: 'end', name: 'Verlust je Endspielzug', better: 'low', min: 30, fmt: v => (v * 100).toFixed(1) + ' %' },
  endConv:    { cat: 'end', name: 'Punkte aus besseren Endspielen', better: 'high', min: 4, fmt: v => Math.round(v * 100) + ' %' },
  convert:    { cat: 'conv', name: 'Punkte aus Gewinnstellungen', better: 'high', min: 5, fmt: v => Math.round(v * 100) + ' %' },
  convLoss:   { cat: 'conv', name: 'Verlust je Zug im Vorteil', better: 'low', min: 30, fmt: v => (v * 100).toFixed(1) + ' %' },
  save:       { cat: 'def', name: 'Punkte aus Verluststellungen', better: 'high', min: 5, fmt: v => Math.round(v * 100) + ' %' },
  defLoss:    { cat: 'def', name: 'Verlust je Zug im Nachteil', better: 'low', min: 30, fmt: v => (v * 100).toFixed(1) + ' %' },
  timeouts:   { cat: 'time', name: 'Niederlagen auf Zeit', better: 'low', min: 8, fmt: v => Math.round(v * 100) + ' %' },
  trouble:    { cat: 'time', name: 'Partien mit Zeitnot', better: 'low', min: 8, fmt: v => Math.round(v * 100) + ' %' },
  rushLoss:   { cat: 'time', name: 'Verlust je Zug in Zeitnot', better: 'low', min: 15, fmt: v => (v * 100).toFixed(1) + ' %' },
};

export const CATS = {
  open: { name: 'Eröffnung', icon: '📖', text: 'Wie gut du aus der Eröffnung kommst.', metrics: ['openLoss', 'openEdge'] },
  tac:  { name: 'Taktik', icon: '⚡', text: 'Patzer vermeiden und Fehler des Gegners bestrafen.', metrics: ['blunders', 'punish'] },
  end:  { name: 'Endspiel', icon: '♔', text: 'Genauigkeit im Endspiel und bessere Endspiele gewinnen.', metrics: ['endLoss', 'endConv'] },
  conv: { name: 'Vorteil verwerten', icon: '🎯', text: 'Gewonnene Stellungen auch wirklich gewinnen.', metrics: ['convert', 'convLoss'] },
  def:  { name: 'Verteidigung', icon: '🛡', text: 'Schlechte Stellungen zäh verteidigen und retten.', metrics: ['save', 'defLoss'] },
  time: { name: 'Zeitmanagement', icon: '⏱', text: 'Die Uhr im Griff behalten.', metrics: ['timeouts', 'trouble', 'rushLoss'] },
};
export const CAT_ORDER = ['open', 'tac', 'end', 'conv', 'def', 'time'];

// Zeitklasse wie bei chess.com: geschätzte Dauer = Basis + 40 × Inkrement
export function timeClassOf(tc) {
  if (!tc || !(tc.base > 0)) return null;
  const est = tc.base + 40 * (tc.inc || 0);
  if (est < 180) return 'bullet';
  if (est < 600) return 'blitz';
  return 'rapid';
}

// Ab wann ist man in Zeitnot? 10 % der Grundzeit, mindestens 10 Sekunden
export const troubleLimit = tc => Math.max(10, tc.base * 0.1);

/**
 * Rohzahlen einer Partie aus Sicht einer Seite.
 * rec = {
 *   wins: Gewinnchance für Weiß je Stellung (Länge = Halbzüge + 1, Startstellung zuerst; null = unbekannt),
 *   side: 'w' | 'b', firstColor: Farbe am Zug in der Startstellung (meist 'w'),
 *   npm: Figurenmaterial je Stellung (für die Endspiel-Erkennung, optional),
 *   clocks: verbleibende Sekunden nach jedem Halbzug (optional), tc: { base, inc } (optional),
 *   score: 1 | 0.5 | 0 für `side`, timeout: true, wenn `side` auf Zeit verloren hat
 * }
 * Ergebnis: Summen, die sich über viele Partien addieren lassen (siehe addCounts).
 */
export function gameCounts(rec) {
  const { wins, side, score } = rec;
  const n = wins.length - 1;
  const first = rec.firstColor || 'w';
  const c = emptyCounts();
  c.games = 1;
  const mover = i => ((i % 2 === 0) === (first === 'w') ? 'w' : 'b');
  const mine = s => (s == null ? null : side === 'w' ? s : 1 - s);
  const tl = rec.tc && rec.clocks ? troubleLimit(rec.tc) : null;
  let myMoves = 0, wasWinning = false, wasLosing = false, betterEnd = false, inTrouble = false;
  for (let i = 0; i < n; i++) {
    const b = mine(wins[i]), a = mine(wins[i + 1]);
    if (b == null || a == null) continue;
    if (mover(i) !== side) {
      // Zug des Gegners: Patzer? Dann prüfen, ob ich ihn mit meinem nächsten Zug bestrafe
      const oppLoss = a - b;
      if (oppLoss >= BLUNDER && a >= 0.5 && i + 2 <= n && wins[i + 2] != null) {
        c.oppBlunders++;
        if (a - mine(wins[i + 2]) < MISTAKE) c.punished++;
      }
      continue;
    }
    myMoves++;
    const loss = Math.max(0, b - a);
    c.moves++; c.lossSum += loss;
    if (loss >= BLUNDER) c.blunders++;
    if (myMoves <= OPEN_MOVES) { c.openMoves++; c.openLoss += loss; }
    if (myMoves === OPEN_MOVES) { c.edgeN++; c.edgeSum += a - (side === 'w' ? 0.53 : 0.47); }
    const end = rec.npm && rec.npm[i] != null && rec.npm[i] <= END_NPM;
    if (end) {
      c.endMoves++; c.endLoss += loss;
      if (b >= 0.65) betterEnd = true;
    }
    if (b >= WINNING) { wasWinning = true; c.advMoves++; c.advLoss += loss; }
    if (b <= LOSING) { wasLosing = true; c.disMoves++; c.disLoss += loss; }
    if (tl != null) {
      // Uhr vor meinem Zug = meine Uhr nach meinem letzten Zug
      const before = i >= 2 ? rec.clocks[i - 2] : rec.tc.base;
      if (before != null && before <= tl) { inTrouble = true; c.rushMoves++; c.rushLoss += loss; }
    }
  }
  if (score != null) {
    if (wasWinning) { c.winGames++; c.winPts += score; }
    if (wasLosing) { c.loseGames++; c.losePts += score; }
    if (betterEnd) { c.endGames++; c.endPts += score; }
  }
  if (rec.tc && rec.clocks) {
    c.clockGames++;
    if (inTrouble) c.troubleGames++;
    if (rec.timeout) c.timeouts++;
  }
  return c;
}

export function emptyCounts() {
  return {
    games: 0, moves: 0, lossSum: 0, blunders: 0, oppBlunders: 0, punished: 0,
    openMoves: 0, openLoss: 0, edgeN: 0, edgeSum: 0, endMoves: 0, endLoss: 0, endGames: 0, endPts: 0,
    advMoves: 0, advLoss: 0, winGames: 0, winPts: 0, disMoves: 0, disLoss: 0, loseGames: 0, losePts: 0,
    clockGames: 0, troubleGames: 0, timeouts: 0, rushMoves: 0, rushLoss: 0,
  };
}
export function addCounts(a, b) {
  for (const k in b) a[k] = (a[k] || 0) + b[k];
  return a;
}

// Aus Summen werden Kennzahlen: { wert, n } je Metrik (n = Zahl der Beobachtungen)
export function metricsOf(c) {
  const r = (num, den) => ({ v: den ? num / den : null, n: den });
  return {
    openLoss: r(c.openLoss, c.openMoves),
    openEdge: r(c.edgeSum, c.edgeN),
    blunders: r(c.blunders, c.moves),
    punish: r(c.punished, c.oppBlunders),
    endLoss: r(c.endLoss, c.endMoves),
    endConv: r(c.endPts, c.endGames),
    convert: r(c.winPts, c.winGames),
    convLoss: r(c.advLoss, c.advMoves),
    save: r(c.losePts, c.loseGames),
    defLoss: r(c.disLoss, c.disMoves),
    timeouts: r(c.timeouts, c.clockGames),
    trouble: r(c.troubleGames, c.clockGames),
    rushLoss: r(c.rushLoss, c.rushMoves),
  };
}

// ---------- Vergleich mit den Referenzwerten ----------

// Wertungs-Umrechnung chess.com → Lichess (grobe Näherung aus veröffentlichten
// Vergleichen von Spielern mit Konten auf beiden Seiten; Lichess liegt unten deutlich höher).
const CC2LI = {
  bullet: [[100, 700], [400, 900], [800, 1150], [1000, 1300], [1500, 1650], [2000, 2050], [2500, 2480], [3200, 3150]],
  blitz:  [[100, 750], [400, 950], [800, 1200], [1000, 1350], [1200, 1480], [1500, 1700], [1800, 1920], [2000, 2080], [2300, 2330], [2600, 2600], [3200, 3150]],
  rapid:  [[100, 900], [400, 1100], [800, 1350], [1050, 1550], [1250, 1665], [1550, 1850], [1750, 1970], [2050, 2150], [2275, 2310], [2600, 2600], [3200, 3150]],
};
export function toLichess(rating, tc, site = 'chess.com') {
  if (rating == null) return null;
  if (site === 'lichess') return rating;
  const t = CC2LI[tc] || CC2LI.blitz;
  if (rating <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    const [x1, y1] = t[i], [x0, y0] = t[i - 1];
    if (rating <= x1) return Math.round(y0 + (y1 - y0) * (rating - x0) / (x1 - x0));
  }
  return t[t.length - 1][1];
}

// Wertungsband (Lichess-Skala, 100er-Schritte)
export const bandOf = r => Math.max(600, Math.min(2700, Math.floor(r / 100) * 100));

// Benchmarks: { version, source, bands: { [tc]: { [band]: { players, [metric]: [q0, q5, …, q100] } } } }
// Die nächstgelegene Gruppe mit Daten finden (erst gleiches Band, dann Nachbarn).
export function peerGroup(bench, tc, rating) {
  const t = bench?.bands?.[tc] || bench?.bands?.blitz;
  if (!t || rating == null) return null;
  const b = bandOf(rating);
  const keys = Object.keys(t).map(Number).sort((x, y) => Math.abs(x - b) - Math.abs(y - b));
  return keys.length ? { band: keys[0], ...t[keys[0]] } : null;
}

// Perzentil eines Werts in einer Quantil-Liste (gleichmäßig verteilte Stützstellen 0..100)
export function percentileIn(q, v) {
  if (!q?.length || v == null) return null;
  const step = 100 / (q.length - 1);
  if (v <= q[0]) return 0;
  if (v >= q[q.length - 1]) return 100;
  // erst die Spanne gleicher Werte (Bindungen) finden, dann in der Mitte einordnen
  let lo = 0;
  while (lo < q.length - 1 && q[lo + 1] < v) lo++;
  let hi = lo + 1;
  while (hi < q.length - 1 && q[hi] === v) hi++;
  if (q[lo + 1] === v) {
    // v fällt auf Stützstellen: Mitte der Spanne
    let a = lo + 1, b = a;
    while (b + 1 < q.length && q[b + 1] === v) b++;
    return ((a + b) / 2) * step;
  }
  const f = (v - q[lo]) / (q[lo + 1] - q[lo]);
  return (lo + f) * step;
}

// „Besser als X % deiner Gruppe“ – bei 'low' ist ein kleiner Wert gut
export function scoreOf(metric, q, v) {
  const p = percentileIn(q, v);
  if (p == null) return null;
  return METRICS[metric].better === 'low' ? 100 - p : p;
}

// Ergebnis je Kategorie: Mittel der Kennzahl-Perzentile, die genug Daten haben
export function compare(counts, group) {
  const m = metricsOf(counts);
  const metrics = {};
  for (const [k, def] of Object.entries(METRICS)) {
    const { v, n } = m[k];
    const q = group?.[k];
    const enough = v != null && n >= def.min;
    metrics[k] = {
      v, n, enough,
      peer: q ? q[Math.floor(q.length / 2)] : null,
      score: enough && q ? scoreOf(k, q, v) : null,
    };
  }
  const cats = {};
  for (const id of CAT_ORDER) {
    const s = CATS[id].metrics.map(k => metrics[k].score).filter(x => x != null);
    cats[id] = { score: s.length ? s.reduce((a, b) => a + b, 0) / s.length : null, metrics: CATS[id].metrics };
  }
  return { metrics, cats };
}

export const levelOf = s => s == null ? null : s >= 75 ? 'top' : s >= 55 ? 'gut' : s >= 40 ? 'mittel' : s >= 20 ? 'schwach' : 'baustelle';
export const LEVEL_TEXT = { top: 'Stärke', gut: 'Überdurchschnittlich', mittel: 'Durchschnitt', schwach: 'Unterdurchschnittlich', baustelle: 'Größte Baustelle' };
