// Ranked-Modus: sichtbare Ränge (Stufe, Division, Rangpunkte) über einer verborgenen Wertung (MMR).
// Reine Logik ohne Browser (testbar mit node --test). Die Embleme zeichnet art.js.
//
// Idee wie in Videospielen: Die MMR ist eine normale Elo gegen die Bots. Sichtbar ist dagegen
// ein Rang aus Stufe (Holz … Legende), Division (III, II, I) und 0–99 Rangpunkten (RP).
// Liegt die MMR über dem sichtbaren Rang, gibt ein Sieg mehr RP und eine Niederlage kostet weniger,
// so wandert der Rang zur echten Stärke, ohne bei jeder Partie zu springen.

export const TIERS = [
  { id: 'holz', name: 'Holz', mmr: 0, divs: 3, color: '#b07a45', piece: 'pawn', motto: 'Die ersten Züge' },
  { id: 'bronze', name: 'Bronze', mmr: 700, divs: 3, color: '#c9824f', piece: 'knight', motto: 'Springt schon mal über Hindernisse' },
  { id: 'silber', name: 'Silber', mmr: 1000, divs: 3, color: '#c3cdd9', piece: 'bishop', motto: 'Sieht die langen Diagonalen' },
  { id: 'gold', name: 'Gold', mmr: 1300, divs: 3, color: '#f2b53a', piece: 'rook', motto: 'Solide wie ein Turm' },
  { id: 'platin', name: 'Platin', mmr: 1600, divs: 3, color: '#5fd3c6', piece: 'queen', motto: 'Beherrscht das ganze Brett' },
  { id: 'diamant', name: 'Diamant', mmr: 1900, divs: 3, color: '#6aa8ff', piece: 'king', motto: 'Rechnet klar und kalt' },
  { id: 'elite', name: 'Elite', mmr: 2200, divs: 1, color: '#a77bff', piece: 'king', motto: 'Die besten Vereinsspieler' },
  { id: 'champion', name: 'Champion', mmr: 2450, divs: 0, color: '#ff5d6c', piece: 'king', motto: 'Titelträger-Niveau' },
  { id: 'legende', name: 'Legende', mmr: 2700, divs: 0, color: '#ffd76a', piece: 'king', motto: 'Für die Geschichtsbücher' },
];
export const TIER = Object.fromEntries(TIERS.map((t, i) => [t.id, { ...t, index: i }]));
export const ROMAN = ['', 'I', 'II', 'III'];

export const PLACEMENT_GAMES = 5;
export const PLACEMENT_CAP = 'platin'; // höchstens Platin I nach den Platzierungspartien
export const LEGEND_RP = 500; // Champion ab so vielen RP wird zur Legende
export const SHIELD_GAMES = 3; // Abstiegsschutz nach einem Stufenaufstieg

// Rangleiter: jede Division ist eine Stufe zu 100 RP. Champion und Legende sind offen.
// Division 3 = III (unten), 1 = I (oben); 0 = keine Divisionen.
export const STEPS = TIERS.flatMap(t => t.divs ? Array.from({ length: t.divs }, (_, i) => ({ tier: t.id, div: t.divs - i })) : [{ tier: t.id, div: 0 }]);
const stepIndex = (tier, div) => STEPS.findIndex(s => s.tier === tier && s.div === div);
const CHAMP = stepIndex('champion', 0);

/** Rang als eine Zahl auf der Leiter (100 je Division), für Vergleiche und Fortschrittsbalken */
export function ladder(rank) {
  if (rank.tier === 'legende') return CHAMP * 100 + LEGEND_RP + rank.rp;
  return stepIndex(rank.tier, rank.div) * 100 + rank.rp;
}

/** Wo der Rang bei dieser MMR „hingehört“ (gleiche Skala wie ladder) */
export function ladderForMmr(mmr) {
  let i = 0;
  while (i < TIERS.length - 1 && mmr >= TIERS[i + 1].mmr) i++;
  const t = TIERS[i];
  if (t.id === 'legende') return CHAMP * 100 + LEGEND_RP + (mmr - t.mmr);
  const next = TIERS[i + 1];
  const span = t.id === 'champion' ? LEGEND_RP : Math.max(1, t.divs) * 100;
  const into = (mmr - t.mmr) / (next.mmr - t.mmr) * span;
  return stepIndex(t.id, t.divs || 0) * 100 + into;
}

/** Rang zu einem Leiterwert (für die Platzierung) */
export function rankAt(value) {
  const v = Math.max(0, Math.round(value));
  if (v >= CHAMP * 100 + LEGEND_RP) return { tier: 'legende', div: 0, rp: v - CHAMP * 100 - LEGEND_RP };
  if (v >= CHAMP * 100) return { tier: 'champion', div: 0, rp: v - CHAMP * 100 };
  const s = STEPS[Math.min(Math.floor(v / 100), CHAMP - 1)];
  return { tier: s.tier, div: s.div, rp: Math.min(99, v - stepIndex(s.tier, s.div) * 100) };
}

export function rankName(rank) {
  const t = TIER[rank.tier];
  return rank.div && t.divs > 1 ? `${t.name} ${ROMAN[rank.div]}` : t.name;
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
 * (event: placed | promoted | promo | promo-failed | divup | divdown | demoted | shielded | legend | null).
 */
export function applyResult(prev, oppMmr, score, extra = {}) {
  const s = { ...prev, rank: prev.rank && { ...prev.rank } };
  const k = s.games < PLACEMENT_GAMES ? 40 : 24;
  s.mmr = Math.round(s.mmr + k * (score - expected(s.mmr, oppMmr)));
  s.games++;
  s.streak = score === 1 ? s.streak + 1 : 0;
  if (!s.placed) {
    if (s.games < PLACEMENT_GAMES) return { state: s, event: null, delta: null };
    const cap = stepIndex(PLACEMENT_CAP, 1) * 100;
    s.rank = rankAt(Math.min(ladderForMmr(s.mmr), cap));
    s.placed = true; s.peak = { ...s.rank };
    return { state: s, event: 'placed', delta: null };
  }
  const delta = rpDelta(prev, oppMmr, score, extra);
  let event = null;
  const r = s.rank;
  const t = TIER[r.tier];
  if (s.promo) { // Aufstiegspartie: Sieg = nächste Stufe, Remis = nochmal, Niederlage = zurück auf 80 RP
    if (score === 1) {
      const next = TIERS[t.index + 1];
      s.rank = { tier: next.id, div: next.divs || 0, rp: 10 };
      s.promo = null; s.shield = SHIELD_GAMES; event = 'promoted';
    } else if (score === 0) { r.rp = 80; s.promo = null; event = 'promo-failed'; }
    else event = 'promo';
  } else {
    r.rp += delta.total;
    if (r.tier === 'champion' && r.rp >= LEGEND_RP) {
      s.rank = { tier: 'legende', div: 0, rp: r.rp - LEGEND_RP }; s.shield = SHIELD_GAMES; event = 'legend';
    } else if (r.rp >= 100 && t.divs && r.div > 1) {
      r.div--; r.rp -= 100; event = 'divup';
    } else if (r.rp >= 100 && t.divs && r.div === 1) {
      r.rp = 100; s.promo = true; event = 'promo';
    } else if (r.rp < 0) {
      if (r.tier === 'legende') { s.rank = { tier: 'champion', div: 0, rp: LEGEND_RP + r.rp }; event = 'demoted'; }
      else if (t.divs && r.div < t.divs) { r.div++; r.rp = 75; event = 'divdown'; }
      else if (t.index === 0) r.rp = 0;
      else if (s.shield > 0) { r.rp = 0; event = 'shielded'; }
      else {
        const prevT = TIERS[t.index - 1];
        s.rank = { tier: prevT.id, div: prevT.divs ? 1 : 0, rp: 75 }; event = 'demoted';
      }
    }
    if (s.shield > 0 && event !== 'promoted' && event !== 'legend') s.shield--;
  }
  if (!s.peak || ladder(s.rank) > ladder(s.peak)) s.peak = { ...s.rank };
  return { state: s, event, delta };
}
