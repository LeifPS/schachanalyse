// Die Gegner: wer spielt wie stark und in welchem Stil. Reine Logik ohne DOM,
// damit Auswahl und Zugwahl testbar bleiben.

// Maia-Netze gibt es für 1100 bis 1900 (je 100 Punkte). Darunter nehmen wir
// das 1100er-Netz und streuen zusätzlich typische Anfängerfehler ein, darüber
// prüft Stockfish die menschlichen Kandidaten oder spielt mit begrenzter Stärke.
export const MAIA_LEVELS = [1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900];

// kind: 'maia' (menschenähnlich), 'hybrid' (Maia-Kandidaten, Stockfish verhindert grobe Fehler),
//       'engine' (Stockfish mit UCI_Elo), 'max' (volle Stärke)
// style: Vorlieben, die Maias Zugwahl verschieben
export const BOTS = [
  { id: 'mila', avatar: 'mila', name: 'Mila', elo: 400, kind: 'maia', net: 1100, blunder: 0.22, temp: 1.35, color: '#7cc576', bio: 'Hat gerade die Gangarten gelernt. Lässt gern mal eine Figur stehen.' },
  { id: 'ben', avatar: 'ben', name: 'Ben', elo: 600, kind: 'maia', net: 1100, blunder: 0.13, temp: 1.25, color: '#6fb3d9', bio: 'Spielt jeden Tag in der Pause. Greift schnell an, verteidigt selten.', style: 'attack' },
  { id: 'jule', avatar: 'jule', name: 'Jule', elo: 800, kind: 'maia', net: 1100, blunder: 0.07, temp: 1.15, color: '#e6a85c', bio: 'Vereinsjugend. Kennt die Grundregeln der Eröffnung.' },
  { id: 'karim', avatar: 'karim', name: 'Karim', elo: 1000, kind: 'maia', net: 1100, blunder: 0.03, temp: 1.05, color: '#c98bdb', bio: 'Online-Blitzer. Sieht einzügige Taktik, übersieht manchmal zweizügige.' },
  { id: 'paul', avatar: 'paul', name: 'Paul', elo: 1100, kind: 'maia', net: 1100, color: '#5aa9a0', bio: 'Spielt wie ein typischer 1100er auf Lichess. Trainiert mit echten Partien.' },
  { id: 'sophie', avatar: 'sophie', name: 'Sophie', elo: 1200, kind: 'maia', net: 1200, color: '#e07a7a', bio: 'Solide Eröffnungen, im Mittelspiel noch unsicher.' },
  { id: 'emir', avatar: 'emir', name: 'Emir', elo: 1300, kind: 'maia', net: 1300, color: '#8fa7e8', bio: 'Liebt offene Stellungen und schnelle Entwicklung.', style: 'attack' },
  { id: 'hanna', avatar: 'hanna', name: 'Hanna', elo: 1400, kind: 'maia', net: 1400, color: '#d6b656', bio: 'Tauscht gern ab und gewinnt dann das Endspiel.', style: 'solid' },
  { id: 'felix', avatar: 'felix', name: 'Felix', elo: 1500, kind: 'maia', net: 1500, color: '#6cc3a8', bio: 'Der klassische Vereinsspieler. Gute Technik, wenig Risiko.' },
  { id: 'nora', avatar: 'nora', name: 'Nora', elo: 1600, kind: 'maia', net: 1600, color: '#e48fb4', bio: 'Spielt scharf und sucht Komplikationen.', style: 'attack' },
  { id: 'viktor', avatar: 'viktor', name: 'Viktor', elo: 1700, kind: 'maia', net: 1700, color: '#9b8ee0', bio: 'Positionsspieler. Stellt dir langsam die Luft ab.', style: 'solid' },
  { id: 'clara', avatar: 'clara', name: 'Clara', elo: 1800, kind: 'maia', net: 1800, color: '#e5925e', bio: 'Starke Turnierspielerin, rechnet sauber.' },
  { id: 'max', avatar: 'max', name: 'Max', elo: 1900, kind: 'maia', net: 1900, color: '#5f9fe0', bio: 'Fast Experte. Macht kaum noch einfache Fehler.' },
  { id: 'kaya', avatar: 'kaya', name: 'Kaya', elo: 2100, kind: 'hybrid', net: 1900, guard: 160, color: '#47b5c9', bio: 'Experte mit menschlichem Stil. Patzt fast nie, spielt aber wie ein Mensch.' },
  { id: 'brandt', avatar: 'brandt', name: 'Dr. Brandt', elo: 2300, kind: 'hybrid', net: 1900, guard: 70, color: '#b0a17a', bio: 'Fernschach-Veteran. Menschliche Pläne, fast fehlerfrei.', style: 'solid' },
  { id: 'iwanowa', avatar: 'iwanowa', name: 'Iwanowa', elo: 2500, kind: 'engine', uciElo: 2500, color: '#c46a6a', bio: 'Internationale Meisterin (erfunden). Rechnet wie eine Maschine.' },
  { id: 'orakel', avatar: 'orakel', name: 'Orakel', elo: 2800, kind: 'engine', uciElo: 2800, color: '#7f8cb0', bio: 'Weltklasse-Niveau. Viel Glück.' },
  { id: 'stockfish', avatar: 'stockfish', name: 'Stockfish 19', elo: 3500, kind: 'max', color: '#4a4f5c', bio: 'Die stärkste Engine der Welt in deinem Browser. Nicht zu schlagen.' },
];

export const STYLE_NAMES = { attack: 'Angreifer', solid: 'Abwickler' };

export const botById = id => BOTS.find(b => b.id === id) || null;

/** Maia-Netz, das einer Wertung am nächsten kommt. */
export function netFor(elo) {
  if (elo <= 1100) return 1100;
  if (elo >= 1900) return 1900;
  return Math.round(elo / 100) * 100;
}

/**
 * Bot für eine beliebige Wertung (z. B. „Dein Zwilling“ oder adaptiver Gegner).
 * Unter 1100 mit eingestreuten Fehlern, darüber Maia, über 1900 Hybrid, ab 2400 Engine.
 */
export function botForElo(elo, extra = {}) {
  elo = Math.max(250, Math.min(3500, Math.round(elo)));
  let b;
  if (elo < 1100) {
    const t = (1100 - elo) / 700; // 0 bei 1100, 1 bei 400
    b = { kind: 'maia', net: 1100, blunder: +(0.01 + 0.21 * t * t).toFixed(3), temp: +(1 + 0.35 * t).toFixed(2) };
  } else if (elo <= 1950) b = { kind: 'maia', net: netFor(elo) };
  else if (elo < 2400) b = { kind: 'hybrid', net: 1900, guard: Math.round(Math.max(40, 220 - (elo - 1950) * 0.4)) };
  else if (elo < 3200) b = { kind: 'engine', uciElo: elo };
  else b = { kind: 'max' };
  return { id: `elo-${elo}`, name: `Gegner ${elo}`, elo, color: '#7a8699', bio: '', ...b, ...extra };
}

// ---------- Zugwahl ----------

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Stil als kleine Verschiebung der Maia-Logits
export function styleBonus(style, m, ctx = {}) {
  if (!style) return 0;
  const mv = m.move;
  const check = m.san.includes('+') || m.san.includes('#');
  if (style === 'attack') {
    let b = 0;
    if (check) b += 0.7;
    if (mv?.captured) b += 0.25;
    // Figuren Richtung gegnerischer König
    if (ctx.enemyKing && mv) {
      const d = sq => Math.max(Math.abs(sq.charCodeAt(0) - ctx.enemyKing.charCodeAt(0)), Math.abs(+sq[1] - +ctx.enemyKing[1]));
      if (d(mv.to) < d(mv.from)) b += 0.25;
    }
    if (mv?.flags?.includes('k') || mv?.flags?.includes('q')) b -= 0.2; // lieber angreifen als rochieren
    return b;
  }
  if (style === 'solid') {
    let b = 0;
    // Gleichwertiger Abtausch
    if (mv?.captured && Math.abs(VAL[mv.captured] - VAL[mv.piece]) <= 0.5) b += 0.45;
    if (mv?.flags?.includes('k') || mv?.flags?.includes('q')) b += 0.4;
    if (check && !mv?.captured) b -= 0.2;
    if (mv?.piece === 'p' && 'fgh'.includes(mv.from[0]) && !mv.captured) b -= 0.25; // Königsflügel nicht aufreißen
    return b;
  }
  return 0;
}

// Kleiner deterministischer Zufall für Tests (mulberry32)
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * Wählt aus Maia-Kandidaten einen Zug wie ein Mensch dieser Stärke.
 * cands: movesWithPolicy() (absteigend, mit p und logit)
 * Gibt { cand, reason } zurück; reason = 'policy' | 'blunder' | 'only'
 */
export function pickHumanMove(cands, bot, { random = Math.random, ctx = {} } = {}) {
  if (!cands.length) return null;
  if (cands.length === 1) return { cand: cands[0], reason: 'only' };
  // Anfänger: ab und zu ein zufälliger Zug, wie eine übersehene Figur
  if (bot.blunder && random() < bot.blunder) {
    const pool = cands.slice(Math.min(2, cands.length - 1));
    return { cand: pool[Math.floor(random() * pool.length)], reason: 'blunder' };
  }
  const temp = bot.temp || 1;
  const scored = cands.map(c => ({ c, s: (c.logit + styleBonus(bot.style, c, ctx)) / temp }));
  const max = Math.max(...scored.map(x => x.s));
  let sum = 0;
  for (const x of scored) { x.w = Math.exp(x.s - max); sum += x.w; }
  scored.sort((a, b) => b.w - a.w);
  // Nukleus: nur die Züge, die zusammen 90 % ausmachen, und keine unter 2 %
  const keep = [];
  let acc = 0;
  for (const x of scored) {
    const p = x.w / sum;
    if (keep.length && (acc >= 0.9 || p < 0.02)) break;
    keep.push(x); acc += p;
  }
  const tot = keep.reduce((a, x) => a + x.w, 0);
  let r = random() * tot;
  for (const x of keep) { r -= x.w; if (r <= 0) return { cand: x.c, reason: 'policy' }; }
  return { cand: keep[0].c, reason: 'policy' };
}

/**
 * Menschliche Bedenkzeit in ms: klare Züge schnell, schwierige länger,
 * in Zeitnot schneller. clockMs = Restzeit des Bots (oder null ohne Uhr).
 */
export function thinkTime(cands, { clockMs = null, ply = 0, random = Math.random, bot = {} } = {}) {
  const top = cands[0]?.p ?? 1;
  let base;
  if (cands.length <= 1) base = 350;
  else if (ply < 8) base = 450 + random() * 700; // Eröffnung geht schnell
  else if (top > 0.8) base = 500 + random() * 600;
  else if (top > 0.5) base = 900 + random() * 1300;
  else base = 1500 + random() * 2500;
  if (bot.kind === 'max' || bot.kind === 'engine') base = Math.min(base, 1600);
  if (clockMs != null) {
    const budget = clockMs / 25;
    base = Math.min(base, budget);
    if (clockMs < 10000) base = Math.min(base, 300 + random() * 400);
  }
  return Math.max(150, Math.round(base));
}

/** Leichte Wertungsschätzung aus Ergebnissen gegen Bots (Performance, gekappt). */
export function performance(games) {
  const g = games.filter(x => x.elo && x.score != null).slice(-20);
  if (!g.length) return null;
  const avg = g.reduce((a, x) => a + x.elo, 0) / g.length;
  const score = g.reduce((a, x) => a + x.score, 0) / g.length;
  const p = Math.min(0.97, Math.max(0.03, score));
  return Math.round(avg + 400 * Math.log10(p / (1 - p)));
}

/** Adaptiver Gegner: nach Sieg stärker, nach Niederlage schwächer. */
export function adaptElo(elo, score) {
  const step = score === 1 ? 60 : score === 0 ? -60 : 0;
  return Math.max(300, Math.min(2400, elo + step));
}

/** Nächster sinnvoller Gegner auf der Leiter: der schwächste, den du noch nicht geschlagen hast. */
export function nextBot(record) {
  return BOTS.find(b => !(record[b.id]?.w > 0)) || BOTS[BOTS.length - 1];
}
