// Zeugnis (Report Card) und „Das nimmst du mit“ (Takeaways) für eine Partie.
// Sieben Bereiche wie bei chess.com und Aimchess: Eröffnung, Taktik, Strategie,
// Endspiel, Vorteil verwerten, Verteidigung, Zeit. Reine Logik ohne DOM.
import { moveAccuracy } from '../classify.js';
import { MOTIVES, spentTimes, timeControl } from '../tags.js';
import { numbered } from './why.js';

const TACTICAL = new Set(['matt_verpasst', 'matt_erlaubt', 'grundreihe', 'haengend', 'figur_verpasst', 'gabel_erlaubt', 'gabel_verpasst', 'fesselung_verpasst']);
export const AREAS = {
  open: { name: 'Eröffnung', hint: 'Genauigkeit in den ersten Zügen nach der Theorie' },
  tactics: { name: 'Taktik', hint: 'Taktische Fehler (Figuren, Gabeln, Matt) gegen gefundene Schläge' },
  strategy: { name: 'Strategie', hint: 'Genauigkeit im Mittelspiel ohne taktische Fehler' },
  end: { name: 'Endspiel', hint: 'Genauigkeit im Endspiel' },
  convert: { name: 'Vorteil verwerten', hint: 'Wie genau du in besseren Stellungen spielst' },
  defend: { name: 'Verteidigung', hint: 'Wie zäh du in schlechteren Stellungen spielst' },
  time: { name: 'Zeit', hint: 'Hastige Fehler und Zeitnot' },
};
export const AREA_ORDER = ['open', 'tactics', 'strategy', 'end', 'convert', 'defend', 'time'];

// Punkte (0..100) in Note und Farbe (Zugklassen-Farben wiederverwendet)
export function grade(score) {
  if (score == null) return null;
  if (score >= 90) return { cls: 'S', word: 'Sehr gut' };
  if (score >= 78) return { cls: 'A', word: 'Gut' };
  if (score >= 65) return { cls: 'B', word: 'Solide' };
  if (score >= 50) return { cls: 'C', word: 'Ausbaufähig' };
  if (score >= 35) return { cls: 'D', word: 'Schwach' };
  return { cls: 'F', word: 'Baustelle' };
}

const mean = a => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
// Genauigkeitsdurchschnitt auf ungefähr chess.com-Skala bringen (wie gameAccuracy)
const scale = m => (m == null ? null : Math.max(0, Math.min(100, 100 - 2.56 * Math.pow(100 - m, 0.88))));

// tags: Fehler-Tags dieser Partie (tagGame), side: 'w' | 'b'
export function reportCard(game, rv, side, tags = []) {
  if (!rv?.classes || !side) return null;
  const color = side === 'w' ? 'white' : 'black';
  const idx = game.plies.map((_, i) => i).filter(i => game.plies[i].color === side);
  const cls = i => rv.classes[i];
  const wins = rv.winsWhite || [];
  const myW = i => (wins[i] == null ? null : side === 'w' ? wins[i] : 1 - wins[i]);
  const myTags = (tags || []).filter(t => t.color === color);
  const areas = {};
  const put = (k, score, n, detail) => { areas[k] = { key: k, ...AREAS[k], score: score == null ? null : Math.round(score), n, detail, grade: grade(score) }; };

  // Eröffnung: Züge in der Eröffnungsphase außerhalb des Buchs
  const open = idx.filter(i => rv.phases[i] === 'open');
  const openOut = open.filter(i => cls(i).cls !== 'book');
  const booked = open.length - openOut.length;
  put('open', open.length ? (openOut.length ? scale(mean(openOut.map(i => cls(i).acc))) : 100) : null, open.length,
    booked ? `${booked} Theoriezug${booked === 1 ? '' : 'e'}` : '');

  // Taktik: taktische Fehler kosten, gefundene Großartig/Brillant bringen Punkte
  const tacErr = myTags.filter(t => TACTICAL.has(t.motif));
  const found = idx.filter(i => ['SS', 'SSS'].includes(cls(i).cls)).length;
  const tacLoss = tacErr.reduce((s, t) => s + Math.min(0.5, t.loss), 0);
  const outOfBook = idx.filter(i => cls(i).cls !== 'book').length;
  put('tactics', outOfBook >= 3 || found ? Math.max(0, Math.min(100, 100 - tacLoss * 140 - tacErr.length * 4 + found * 6)) : null, tacErr.length,
    tacErr.length ? `${tacErr.length} taktische${tacErr.length === 1 ? 'r' : ''} Fehler` : found ? `${found} starke${found === 1 ? 'r' : ''} Zug gefunden` : 'Keine taktischen Fehler');

  // Strategie: Mittelspielzüge ohne taktische Fehler
  const tacIdx = new Set(tacErr.map(t => t.i));
  const mid = idx.filter(i => rv.phases[i] === 'mid' && !tacIdx.has(i));
  put('strategy', mid.length >= 3 ? scale(mean(mid.map(i => cls(i).acc))) : null, mid.length, '');

  // Endspiel
  const end = idx.filter(i => rv.phases[i] === 'end');
  put('end', end.length >= 3 ? scale(mean(end.map(i => cls(i).acc))) : null, end.length, end.length ? '' : 'Kein Endspiel');

  // Vorteil verwerten: Züge in klar besseren Stellungen (≥ 70 %), Verteidigung: ≤ 30 %
  const better = idx.filter(i => myW(i) != null && myW(i) >= 0.7 && myW(i) < 0.995);
  const worse = idx.filter(i => myW(i) != null && myW(i) <= 0.3 && myW(i) > 0.005);
  const peak = Math.max(0, ...idx.map(myW).filter(v => v != null));
  const res = game.result === '1/2-1/2' ? 0.5 : game.result === '1-0' ? (side === 'w' ? 1 : 0) : game.result === '0-1' ? (side === 'b' ? 1 : 0) : null;
  let conv = better.length >= 2 ? scale(mean(better.map(i => cls(i).acc))) : null;
  if (conv != null && peak >= 0.9 && res != null && res < 1) conv = Math.min(conv, res === 0.5 ? 55 : 35);
  put('convert', conv, better.length, better.length >= 2 ? (peak >= 0.9 && res != null && res < 1 ? 'Gewonnene Stellung nicht verwertet' : '') : 'Kaum Vorteil gehabt');
  const low = Math.min(1, ...idx.map(myW).filter(v => v != null));
  let def = worse.length >= 2 ? scale(mean(worse.map(i => cls(i).acc))) : null;
  if (def != null && low <= 0.15 && res != null && res > 0) def = Math.max(def, res === 1 ? 95 : 85);
  put('defend', def, worse.length, worse.length >= 2 ? (low <= 0.15 && res > 0 ? 'Schlechte Stellung gerettet' : '') : 'Kaum unter Druck');

  // Zeit: hastige Fehler und Fehler in Zeitnot
  const tc = timeControl(game.headers);
  const times = tc ? spentTimes(game) : [];
  const hasClock = times.some(t => t.spent != null);
  if (hasClock) {
    const hasty = myTags.filter(t => t.flags?.includes('hastig') && ['D', 'F', 'V'].includes(t.cls)).length;
    const crunch = myTags.filter(t => t.flags?.includes('zeitnot')).length;
    const lastLeft = [...idx].reverse().map(i => times[i]?.left).find(v => v != null);
    const flagged = lastLeft != null && lastLeft <= 1 && res === 0;
    const score = Math.max(0, 100 - hasty * 18 - crunch * 12 - (flagged ? 40 : 0));
    const bits = [];
    if (hasty) bits.push(`${hasty}× zu schnell gepatzt`);
    if (crunch) bits.push(`${crunch} Fehler in Zeitnot`);
    if (flagged) bits.push('Zeit überschritten');
    put('time', score, idx.length, bits.join(' · ') || 'Zeit gut eingeteilt');
  } else put('time', null, 0, 'Keine Uhrzeiten in der Partie');

  const list = AREA_ORDER.map(k => areas[k]);
  const rated = list.filter(a => a.score != null);
  return { areas: list, best: rated.slice().sort((a, b) => b.score - a.score)[0] || null, worst: rated.slice().sort((a, b) => a.score - b.score)[0] || null };
}

// „Das nimmst du mit“: 2 bis 4 kurze Sätze, die wichtigsten zuerst
export function takeaways(game, rv, side, tags = [], card = null) {
  if (!rv?.classes || !side) return [];
  const color = side === 'w' ? 'white' : 'black';
  const out = [];
  const wins = rv.winsWhite || [];
  const myW = i => (wins[i] == null ? null : side === 'w' ? wins[i] : 1 - wins[i]);
  const myIdx = game.plies.map((_, i) => i).filter(i => game.plies[i].color === side);
  const moveName = i => numbered(game.plies[i].fen, [game.plies[i].san]);
  // 1) Wendepunkt: größter eigener Absturz
  let worst = null;
  for (const i of myIdx) {
    const a = myW(i), b = myW(i + 1);
    if (a == null || b == null) continue;
    if (!worst || a - b > worst.d) worst = { i, d: a - b, a, b };
  }
  if (worst && worst.d >= 0.2) {
    out.push({ kind: 'wende', i: worst.i, text: `Der Wendepunkt war ${moveName(worst.i)}: Deine Gewinnchance fiel von ${Math.round(worst.a * 100)} % auf ${Math.round(worst.b * 100)} %.` });
  }
  // 2) Gewinn verschenkt
  const peakI = myIdx.reduce((p, i) => (myW(i) != null && (p == null || myW(i) > myW(p)) ? i : p), null);
  const res = game.result === '1/2-1/2' ? 0.5 : game.result === '1-0' ? (side === 'w' ? 1 : 0) : game.result === '0-1' ? (side === 'b' ? 1 : 0) : null;
  if (peakI != null && myW(peakI) >= 0.9 && res != null && res < 1) {
    out.push({ kind: 'verschenkt', i: peakI, text: `Vor ${moveName(peakI)} standest du auf Gewinn (${Math.round(myW(peakI) * 100)} %). Hier lohnt sich das Nochmal-Versuchen am meisten.` });
  }
  // 3) Wiederkehrendes Motiv
  const mine = (tags || []).filter(t => t.color === color);
  const byMotif = {};
  for (const t of mine) byMotif[t.motif] = (byMotif[t.motif] || 0) + 1;
  const [mot, n] = Object.entries(byMotif).filter(([k]) => k !== 'sonst').sort((a, b) => b[1] - a[1])[0] || [];
  if (mot && n >= 2) out.push({ kind: 'motiv', motif: mot, text: `${n}× „${MOTIVES[mot].name}“. ${MOTIVE_TIP[mot] || ''}`.trim() });
  // 4) Tempo
  const hasty = mine.filter(t => t.flags?.includes('hastig') && ['D', 'F', 'V'].includes(t.cls));
  if (hasty.length >= 2) out.push({ kind: 'tempo', text: `${hasty.length} deiner Fehler kamen in unter 2 Sekunden. Gerade in kritischen Stellungen kurz innehalten.` });
  // 5) Stärke
  if (card?.best && card.best.score >= 78) out.push({ kind: 'staerke', text: `Stark: ${card.best.name} (${card.best.score} Punkte).` });
  const sb = myIdx.filter(i => ['SS', 'SSS'].includes(rv.classes[i].cls));
  if (sb.length) out.push({ kind: 'fund', i: sb[0], text: `Gut gesehen: ${moveName(sb[0])} war ${rv.classes[sb[0]].cls === 'SSS' ? 'brillant' : 'ein großartiger Zug'}.` });
  if (!out.length) out.push({ kind: 'ruhig', text: 'Eine saubere Partie ohne große Ausreißer.' });
  return out.slice(0, 4);
}

const MOTIVE_TIP = {
  haengend: 'Vor jedem Zug prüfen: Ist danach alles gedeckt?',
  figur_verpasst: 'Schau bei jedem Zug des Gegners, was er ungedeckt lässt.',
  gabel_erlaubt: 'Achte auf Springerfelder, von denen zwei deiner Figuren angegriffen werden.',
  gabel_verpasst: 'Suche Felder, von denen eine Figur zwei Ziele angreift.',
  matt_erlaubt: 'Prüfe vor jedem Zug alle Schachs des Gegners.',
  matt_verpasst: 'Schachs zuerst: Erzwungene Züge zuerst durchrechnen.',
  grundreihe: 'Gib dem König rechtzeitig Luft (h3/h6).',
  fesselung_verpasst: 'Achte auf Figuren, die vor König oder Dame stehen.',
  gegnerfehler: 'Wenn der Gegner einen überraschenden Zug macht: Was lässt er stehen?',
};

// Neue Genauigkeit nach „Nochmal versuchen“: ersetzt die Zuggenauigkeit gelöster Fehler
export function accAfterRetry(game, classes, side, results) {
  const accs = game.plies.map((p, i) => {
    if (p.color !== side) return null;
    const r = results.get(i);
    if (r?.solved) return r.acc ?? 100;
    return classes[i].acc;
  }).filter(v => v != null);
  const m = mean(accs);
  return m == null ? null : scale(m);
}
export const retryAcc = (Wb, Wp) => moveAccuracy(Wb * 100, Wp * 100);
