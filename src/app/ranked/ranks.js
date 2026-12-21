// Ranked-Modus: sichtbare Ränge (Rang, Stufe, Rangpunkte) über einer verborgenen Wertung (MMR).
// Reine Logik ohne Browser (testbar mit node --test). Die Embleme zeichnet art.js.
//
// Sechs Ränge nach den Figuren: Bauer, Springer, Läufer, Turm, Dame je mit den Stufen I, II, III
// (I unten, III oben), König als höchster Rang ohne Stufen. Die MMR ist eine normale Elo gegen die Bots.
// Liegt die MMR über dem sichtbaren Rang, gibt ein Sieg mehr RP und eine Niederlage kostet weniger,
// so wandert der Rang zur echten Stärke, ohne bei jeder Partie zu springen.

export const TIERS = [
  { id: 'bauer', name: 'Bauer', mmr: 0, divs: 3, color: '#c98a52', piece: 'pawn', motto: 'Jeder fängt in der zweiten Reihe an' },
  { id: 'springer', name: 'Springer', mmr: 800, divs: 3, color: '#c3cdd9', piece: 'knight', motto: 'Springt schon über Hindernisse' },
  { id: 'laeufer', name: 'Läufer', mmr: 1200, divs: 3, color: '#f2b53a', piece: 'bishop', motto: 'Sieht die langen Diagonalen' },
  { id: 'turm', name: 'Turm', mmr: 1600, divs: 3, color: '#4fd1c5', piece: 'rook', motto: 'Solide und schwer zu knacken' },
  { id: 'dame', name: 'Dame', mmr: 2000, divs: 3, color: '#a77bff', piece: 'queen', motto: 'Beherrscht das ganze Brett' },
  { id: 'koenig', name: 'König', mmr: 2400, divs: 0, color: '#ffd76a', piece: 'king', motto: 'Die Spitze. Hier wird nicht mehr gezählt, nur noch gesammelt' },
];
export const TIER = Object.fromEntries(TIERS.map((t, i) => [t.id, { ...t, index: i }]));
export const ROMAN = ['', 'I', 'II', 'III'];

export const PLACEMENT_GAMES = 5;
export const PLACEMENT_CAP = 'turm'; // höchstens Turm I nach den Platzierungspartien
export const SHIELD_GAMES = 3; // Abstiegsschutz nach einem Rangaufstieg

// Leiter: jede Stufe hat 100 RP. Stufe 1 = I (unten) … 3 = III (oben); König hat Stufe 0 und ist offen.
export const STEPS = TIERS.flatMap(t => t.divs ? Array.from({ length: t.divs }, (_, i) => ({ tier: t.id, div: i + 1 })) : [{ tier: t.id, div: 0 }]);
const stepIndex = (tier, div) => STEPS.findIndex(s => s.tier === tier && s.div === div);
const TOP = STEPS.length - 1;

/** Rang als eine Zahl auf der Leiter (100 je Stufe), für Vergleiche und Fortschrittsbalken */
export const ladder = rank => stepIndex(rank.tier, rank.div) * 100 + rank.rp;

/** Wo der Rang bei dieser MMR „hingehört“ (gleiche Skala wie ladder) */
export function ladderForMmr(mmr) {
  let i = 0;
  while (i < TIERS.length - 1 && mmr >= TIERS[i + 1].mmr) i++;
  const t = TIERS[i];
  if (!t.divs) return TOP * 100 + (mmr - t.mmr) / 2;
  return stepIndex(t.id, 1) * 100 + (mmr - t.mmr) / (TIERS[i + 1].mmr - t.mmr) * t.divs * 100;
}

/** Rang zu einem Leiterwert (für die Platzierung) */
export function rankAt(value) {
  const v = Math.max(0, Math.round(value));
  if (v >= TOP * 100) return { tier: STEPS[TOP].tier, div: 0, rp: v - TOP * 100 };
  const s = STEPS[Math.floor(v / 100)];
  return { tier: s.tier, div: s.div, rp: v % 100 };
}

export function rankName(rank) {
  const t = TIER[rank.tier];
  return t.divs ? `${t.name} ${ROMAN[rank.div]}` : t.name;
}

/** Neuer Spieler: MMR-Startwert z. B. aus der chess.com-Wertung, noch ohne Rang */
export function newPlayer(mmr = 1000) {
  return { mmr, games: 0, placed: false, rank: null, promo: null, shield: 0, streak: 0, peak: null };
}

/** Erwartete Punktzahl nach Elo */
export const expected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));

/**
 * RP-Änderung einer Partie. score: 1 Sieg, 0.5 Remis, 0 Niederlage.
 * extra: { accuracy (0–100), brilliant (Anzahl SSS-Züge) } aus der Afterchess-Analyse.
 */
export function rpDelta(state, oppMmr, score, extra = {}) {
  const gap = ladderForMmr(state.mmr) - ladder(state.rank); // > 0: Rang liegt unter der Stärke
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  let d;
  if (score === 1) d = clamp(Math.round(20 + gap / 20), 12, 32);
  else if (score === 0) d = -clamp(Math.round(20 - gap / 20), 10, 30);
  else d = clamp(Math.round((oppMmr - state.mmr) / 40 + gap / 40), -8, 8);
  const bonus = [];
  if (score === 1 && extra.accuracy >= 90) bonus.push(['Präzision', 3]);
  if (extra.brilliant > 0 && score > 0) bonus.push(['Brillanz', 2]);
  if (score === 1 && state.streak >= 2) bonus.push(['Serie', 2]);
  if (score === 0 && extra.accuracy >= 85) bonus.push(['Gut gekämpft', 3]);
  const b = Math.min(5, bonus.reduce((s, x) => s + x[1], 0));
  return { base: d, bonus, total: d + b };
}

/**
 * Ergebnis einer Ranked-Partie eintragen. Gibt einen neuen Zustand und ein Ereignis zurück
 * (event: placed | promoted | promo | promo-failed | divup | divdown | demoted | shielded | null).
 */
export function applyResult(prev, oppMmr, score, extra = {}) {
  const s = { ...prev, rank: prev.rank && { ...prev.rank } };
  const k = s.games < PLACEMENT_GAMES ? 40 : 24;
  s.mmr = Math.round(s.mmr + k * (score - expected(s.mmr, oppMmr)));
  s.games++;
  s.streak = score === 1 ? s.streak + 1 : 0;
  if (!s.placed) {
    if (s.games < PLACEMENT_GAMES) return { state: s, event: null, delta: null };
    s.rank = rankAt(Math.min(ladderForMmr(s.mmr), stepIndex(PLACEMENT_CAP, 1) * 100));
    s.placed = true; s.peak = { ...s.rank };
    return { state: s, event: 'placed', delta: null };
  }
  const delta = rpDelta(prev, oppMmr, score, extra);
  let event = null;
  const r = s.rank;
  const t = TIER[r.tier];
  if (s.promo) { // Aufstiegspartie: Sieg = nächster Rang, Remis = nochmal, Niederlage = zurück auf 80 RP
    if (score === 1) {
      const next = TIERS[t.index + 1];
      s.rank = { tier: next.id, div: next.divs ? 1 : 0, rp: 10 };
      s.promo = null; s.shield = SHIELD_GAMES; event = 'promoted';
    } else if (score === 0) { r.rp = 80; s.promo = null; event = 'promo-failed'; }
    else event = 'promo';
  } else {
    r.rp += delta.total;
    if (r.rp >= 100 && t.divs && r.div < t.divs) { r.div++; r.rp -= 100; event = 'divup'; }
    else if (r.rp >= 100 && t.divs) { r.rp = 100; s.promo = true; event = 'promo'; }
    else if (r.rp < 0) {
      if (t.divs && r.div > 1) { r.div--; r.rp = 75; event = 'divdown'; }
      else if (t.index === 0) r.rp = 0;
      else if (s.shield > 0) { r.rp = 0; event = 'shielded'; }
      else {
        const prevT = TIERS[t.index - 1];
        s.rank = { tier: prevT.id, div: prevT.divs, rp: 75 }; event = 'demoted';
      }
    }
    if (s.shield > 0) s.shield--;
  }
  if (!s.peak || ladder(s.rank) > ladder(s.peak)) s.peak = { ...s.rank };
  return { state: s, event, delta };
}
