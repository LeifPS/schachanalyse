// Personalisierte Trainingslogik ohne DOM: Schwächen gewichten, passende Aufgaben
// und Eröffnungslinien wählen, Tagesplan bauen. Läuft im Browser und unter `node --test`.

/** Welche eigenen Fehler-Motive (tags.js) zu welchem Aufgaben-Thema (puzzles.json) gehören. */
export const THEME_MOTIFS = {
  hangingPiece: { haengend: 1, figur_verpasst: 1, gegnerfehler: 0.5 },
  fork: { gabel_erlaubt: 1, gabel_verpasst: 1 },
  pin: { fesselung_verpasst: 1 },
  skewer: { fesselung_verpasst: 0.6 },
  discoveredAttack: { figur_verpasst: 0.3, sonst: 0.15 },
  deflection: { matt_verpasst: 0.3, figur_verpasst: 0.3, sonst: 0.15 },
  backRankMate: { grundreihe: 1, matt_erlaubt: 0.3 },
  mateIn2: { matt_verpasst: 1, matt_erlaubt: 0.7 },
};

export const THEME_NAMES = {
  hangingPiece: 'Hängende Figuren', fork: 'Gabeln', pin: 'Fesselungen', skewer: 'Spieße',
  discoveredAttack: 'Abzugsangriffe', deflection: 'Ablenkung', backRankMate: 'Grundreihenmatt', mateIn2: 'Matt in 2',
};

// Ohne eigene Daten: Grundlagen zuerst, je nach Spielstärke.
const DEFAULT_ORDER = {
  low: ['hangingPiece', 'mateIn2', 'fork', 'backRankMate', 'pin', 'skewer', 'discoveredAttack', 'deflection'],
  high: ['fork', 'pin', 'discoveredAttack', 'deflection', 'skewer', 'mateIn2', 'hangingPiece', 'backRankMate'],
};

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/**
 * Themen nach persönlicher Schwäche ordnen.
 * Gewicht = Anteil des Gewinnchancen-Verlusts, der auf die Motive des Themas fällt,
 * plus ein kleiner Grundwert, damit nichts ganz verschwindet.
 * @returns {Array<{id:string, score:number, n:number, share:number}>}
 */
export function rankThemes(profile) {
  const motifs = profile?.motifs || {};
  const total = Object.values(motifs).reduce((a, m) => a + (m.loss || 0), 0);
  const base = DEFAULT_ORDER[(profile?.rating ?? 1000) < 1400 ? 'low' : 'high'];
  return Object.keys(THEME_MOTIFS).map(id => {
    let loss = 0, n = 0;
    for (const [m, w] of Object.entries(THEME_MOTIFS[id])) { loss += (motifs[m]?.loss || 0) * w; n += Math.round((motifs[m]?.n || 0) * w); }
    const share = total ? loss / total : 0;
    const prior = (base.length - base.indexOf(id)) / base.length * 0.04; // 0.005 … 0.04
    return { id, score: +(share + prior).toFixed(4), n, share: +share.toFixed(3) };
  }).sort((a, b) => b.score - a.score);
}

/** Startwert für die Aufgaben-Schwierigkeit aus der chess.com-Wertung. */
export function targetRating(profile) {
  const r = profile?.rating;
  if (!r) return 1000;
  // chess.com-Wertungen unter ~1000 sind eher großzügig, Aufgaben aus der Lichess-Datenbank eher hart.
  return clamp(Math.round(r * 0.9 + 120), 650, 2050);
}

/** Elo-artiges Nachführen der Trainings-Wertung nach einer Aufgabe. */
export function updateRating(tr, puzzleRating, solved, firstTry = true) {
  const exp = 1 / (1 + 10 ** ((puzzleRating - tr) / 400));
  const score = solved ? (firstTry ? 1 : 0.5) : 0;
  return Math.round(clamp(tr + 32 * (score - exp), 400, 2600));
}

/**
 * Aufgaben eines Themas wählen: noch nicht gesehene, nahe an der Zielschwierigkeit,
 * aufsteigend sortiert (Aufwärmen zuerst). Reicht der Vorrat nicht, die am längsten nicht gesehenen.
 * @param {Array} list  Einträge [id, fen, moves, rating] aus puzzles.json
 * @param {Object<string, number>} seen  id → Zeitpunkt zuletzt gesehen
 */
export function pickPuzzles(list, target, seen = {}, n = 5) {
  const fresh = list.filter(p => !seen[p[0]]);
  const near = (a, b) => Math.abs(a[3] - target) - Math.abs(b[3] - target);
  let pick = fresh.slice().sort(near).slice(0, n);
  if (pick.length < n) {
    const old = list.filter(p => seen[p[0]]).sort((a, b) => seen[a[0]] - seen[b[0]] || near(a, b));
    pick = pick.concat(old.slice(0, n - pick.length));
  }
  return pick.sort((a, b) => a[3] - b[3]);
}

/** Gemischte Herausforderung aus mehreren Themen. */
export function pickMixed(themes, ids, target, seen, n = 3, rnd = Math.random) {
  const out = [];
  const used = new Set();
  for (let k = 0; out.length < n && k < n * 4; k++) {
    const id = ids[Math.floor(rnd() * ids.length)];
    const p = pickPuzzles((themes[id] || []).filter(x => !used.has(x[0])), target, seen, 1)[0];
    if (p) { used.add(p[0]); out.push([...p, id]); }
  }
  return out.sort((a, b) => a[3] - b[3]);
}

// ---------- Eröffnungen ----------
export const lineKey = (l, side) => `${l[0]}|${l[1]}|${side}`;
const famOf = n => String(n).split(':')[0].trim();
const plies = l => l[2].split(' ').length;

// Wenn noch keine eigenen Partien da sind: ein solides Repertoire als Vorschlag.
const STARTER = [
  { fam: 'Italienische Partie', side: 'w' }, { fam: 'Sizilianische Verteidigung', side: 'b' },
  { fam: 'Damengambit abgelehnt', side: 'b' }, { fam: 'London System', side: 'w' },
];

/**
 * Eröffnungsfamilien nach Übungsbedarf: oft gespielt, teure Eröffnungszüge, schlechte Ergebnisse.
 * @returns {Array<{fam, side, n, score, openLoss, need}>}
 */
export function rankRepertoire(profile) {
  return (profile?.repertoire || []).map(e => ({
    ...e, need: +(Math.sqrt(e.n) * (0.02 + e.openLoss) * (1.5 - e.score)).toFixed(4),
  })).sort((a, b) => b.need - a.need);
}

/**
 * Die nächste Eröffnungslinie zum Üben.
 * 1) eine fällige Linie aus dem eigenen Repertoire, 2) eine neue, kurze Linie aus der
 * Familie mit dem größten Übungsbedarf, 3) ein Starter-Repertoire.
 * @param {Array} lines  [eco, name, sans] aus lines.json
 * @param {Object<string, {box:number, due:number}>} prog  Fortschritt aus dem Eröffnungs-Trainer
 * @returns {{line:Array, side:'w'|'b', reason:string, due:boolean}|null}
 */
export function pickOpeningLine(lines, profile, prog = {}, now = Date.now()) {
  const byFam = new Map();
  for (const l of lines) { const f = famOf(l[1]); if (!byFam.has(f)) byFam.set(f, []); byFam.get(f).push(l); }
  const rep = rankRepertoire(profile);
  const mine = new Set(rep.map(e => e.fam + '|' + e.side));
  // 1) fällig
  const dueLines = [];
  for (const [f, ls] of byFam) for (const side of ['w', 'b']) {
    if (rep.length && !mine.has(f + '|' + side)) continue;
    for (const l of ls) { const p = prog[lineKey(l, side)]; if (p && p.due <= now) dueLines.push({ l, side, p }); }
  }
  if (dueLines.length) {
    dueLines.sort((a, b) => a.p.box - b.p.box || a.p.due - b.p.due);
    const d = dueLines[0];
    return { line: d.l, side: d.side, due: true, reason: 'Fällige Wiederholung aus deinem Repertoire.' };
  }
  // 2) neu aus dem eigenen Repertoire / 3) Starter
  const cands = rep.length ? rep : STARTER.map(s => ({ ...s, n: 0, score: 0.5, openLoss: 0 }));
  for (const e of cands) {
    const ls = (byFam.get(e.fam) || []).filter(l => !prog[lineKey(l, e.side)] && plies(l) >= 3);
    if (!ls.length) continue;
    // kurze Linien zuerst; bei gleicher Länge die mit mehr Unterlinien (Hauptlinie)
    ls.sort((a, b) => plies(a) - plies(b));
    const reason = !rep.length ? 'Vorschlag für dein Repertoire, bis Partien analysiert sind.'
      : e.score < 0.45 ? `Du spielst sie oft (${e.n}×), holst aber nur ${Math.round(e.score * 100)} % der Punkte.`
      : e.openLoss > 0.04 ? `Hier verlierst du in der Eröffnung am meisten (Ø ${(e.openLoss * 100).toFixed(1)} % pro Zug).`
      : `Deine häufigste Eröffnung (${e.n} Partien), jetzt eine Stufe tiefer.`;
    return { line: ls[0], side: e.side, due: false, reason };
  }
  return null;
}

// ---------- Tagesplan ----------
/** Einfacher, reproduzierbarer Zufall pro Tag. */
export function seeded(str) {
  let h = 2166136261;
  for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; };
}

/**
 * Tagesplan aus Profil und Lernstand.
 * @param {Object} o
 * @param {import('./profile.js').TrainingProfile} o.profile
 * @param {string} o.date        YYYY-MM-DD
 * @param {number} o.tr          aktuelle Trainings-Wertung
 * @param {number} o.mistakesDue fällige eigene Fehler im Training
 * @param {{line, side, reason, due}|null} o.opening
 * @returns {{date, focus, blocks: Array<{id, kind, title, why, n?, theme?, target?, opening?}>, tips: string[]}}
 */
export function dailyPlan({ profile, date, tr, mistakesDue = 0, opening = null }) {
  const ranked = rankThemes(profile);
  const rnd = seeded(date + (profile?.username || ''));
  const focus = ranked[0];
  // Zweites Thema: eins der nächsten drei, täglich wechselnd, damit es nicht eintönig wird
  const second = ranked[1 + Math.floor(rnd() * 3)] || ranked[1];
  const hasData = (profile?.games || 0) > 0;
  const blocks = [];
  if (mistakesDue > 0) blocks.push({
    id: 'mistakes', kind: 'mistakes', n: Math.min(mistakesDue, 5), title: 'Deine eigenen Fehler',
    why: mistakesDue === 1 ? 'Eine Stellung aus deinen Partien ist heute zur Wiederholung dran.' : `${mistakesDue} Stellungen aus deinen Partien sind heute zur Wiederholung dran.`,
  });
  blocks.push({
    id: 'focus', kind: 'puzzles', theme: focus.id, n: 6, offset: -80, target: tr - 80, title: `Schwäche: ${THEME_NAMES[focus.id]}`,
    why: hasData && focus.share > 0
      ? `${Math.round(focus.share * 100)} % deiner verlorenen Gewinnchancen gehen auf dieses Muster.`
      : 'Die wichtigste Grundlage für deine Spielstärke.',
  });
  if (opening) blocks.push({
    id: 'opening', kind: 'opening', opening, title: `Eröffnung: ${opening.line[1]}`,
    why: opening.reason,
  });
  blocks.push({
    id: 'second', kind: 'puzzles', theme: second.id, n: 4, offset: 0, target: tr, title: THEME_NAMES[second.id],
    why: hasData && second.share > 0 ? `Dein ${ranked.indexOf(second) + 1}.-häufigstes Fehlermuster.` : 'Zur Abwechslung ein zweites Muster.',
  });
  blocks.push({
    id: 'challenge', kind: 'mixed', themes: ranked.slice(0, 5).map(t => t.id), n: 3, offset: 150, target: tr + 150, title: 'Herausforderung',
    why: 'Drei schwerere Aufgaben, gemischt. Hier wächst deine Wertung.',
  });
  const tips = [];
  if (profile?.hasty != null && profile.hasty >= 0.35) tips.push(`Bei ${Math.round(profile.hasty * 100)} % deiner Fehler hast du unter 2 Sekunden überlegt. Heute bei jeder Aufgabe erst bis drei zählen.`);
  if (profile?.timeTrouble != null && profile.timeTrouble >= 0.25) tips.push(`${Math.round(profile.timeTrouble * 100)} % deiner Fehler passieren in Zeitnot. Spiel die Eröffnung zügiger, um Zeit für die kritischen Momente zu haben.`);
  if (profile?.phases?.end >= 0.35) tips.push('Viele deiner Fehler passieren im Endspiel. Spiel gewonnene Stellungen ruhig zu Ende, statt schnell zu ziehen.');
  if (profile?.phases?.open >= 0.35) tips.push('Viele Fehler schon in der Eröffnung. Der Eröffnungsblock heute hilft genau da.');
  return { date, focus: focus.id, blocks, tips };
}

/** Serie fortschreiben, wenn der Tagesplan erledigt ist. */
export function bumpStreak(st, date) {
  if (st.last === date) return st;
  const y = new Date(Date.parse(date + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
  return { ...st, streak: st.last === y ? (st.streak || 0) + 1 : 1, last: date };
}
