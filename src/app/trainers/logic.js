// Trainer-Logik ohne DOM: Wiederholung, Runden zusammenstellen, Ausspielen bewerten,
// Trainer-Wertung und Verlauf. Läuft im Browser und unter `node --test`.
import { winProb, flip, moveAccuracy } from '../classify.js';
import { KINDS } from './extract.js';

export const DAY = 86400000;
export const GAPS = [DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
export const SESSION = { advantage: 5, defense: 5, blunder: 8, intuition: 10, time: 8, mix: 10 };
export const PLAYOUT_MOVES = 8; // so viele eigene Züge beim Ausspielen

const nextMidnight = now => { const d = new Date(now); d.setHours(24, 0, 0, 0); return +d; };

/** Karte nach einer Antwort fortschreiben (Leitner: richtig → längere Pause, falsch → morgen) */
export function grade(card, ok, firstTry = true, now = Date.now()) {
  const c = card || { box: 0, due: 0, seen: 0, ok: 0 };
  const box = ok && firstTry ? Math.min(c.box + 1, GAPS.length - 1) : 0;
  return { box, due: ok && firstTry ? now + GAPS[box] : nextMidnight(now), seen: c.seen + 1, ok: c.ok + (ok ? 1 : 0), last: now };
}

/**
 * Runde zusammenstellen: zuerst Fälliges, was zuletzt falsch war, dann Neues nach Wichtigkeit.
 * Keine zwei Aufgaben aus derselben Stellung, höchstens zwei aus derselben Partie.
 */
export function pickSession(list, cards, n, now = Date.now(), { any = false } = {}) {
  const st = e => cards[e.id];
  const due = e => !st(e) || st(e).due <= now;
  const wrongLast = e => (st(e) && st(e).seen > 0 && st(e).box === 0 ? 1 : 0);
  const pool = list.filter(e => any || due(e));
  pool.sort((a, b) => wrongLast(b) - wrongLast(a) || (st(a) ? 1 : 0) - (st(b) ? 1 : 0) || b.prio - a.prio);
  const fens = new Set(), games = {}, out = [];
  for (const e of pool) {
    if (fens.has(e.fen) || (games[e.gid] || 0) >= 2) continue;
    fens.add(e.fen); games[e.gid] = (games[e.gid] || 0) + 1;
    out.push(e);
    if (out.length >= n) break;
  }
  return out;
}

/**
 * 360-Mix: Anteile je Trainer nach Schwäche (niedrige Quote → mehr Aufgaben).
 * @param {Object} byType  { advantage: [...], ... } schon gefilterte Listen
 * @param {Object} scores  { advantage: 0..1 | null, ... } Trefferquote
 */
export function pickMix(byType, cards, scores, n = SESSION.mix, now = Date.now(), rnd = Math.random) {
  const kinds = KINDS.filter(k => byType[k]?.length);
  if (!kinds.length) return [];
  const weight = k => 1.4 - (scores[k] ?? 0.5); // 0.4 … 1.4
  const total = kinds.reduce((a, k) => a + weight(k), 0);
  const want = Object.fromEntries(kinds.map(k => [k, Math.max(1, Math.round(n * weight(k) / total))]));
  const picked = [];
  for (const k of kinds) picked.push(...pickSession(byType[k], cards, want[k], now));
  // auffüllen, falls einzelne Trainer zu wenig hatten
  if (picked.length < n) {
    const have = new Set(picked.map(e => e.id));
    for (const k of kinds) for (const e of pickSession(byType[k], cards, n, now, { any: true })) {
      if (picked.length >= n) break;
      if (!have.has(e.id)) { picked.push(e); have.add(e.id); }
    }
  }
  // mischen, aber nicht zwei Ausspiel-Aufgaben direkt hintereinander, wenn es sich vermeiden lässt
  const out = [];
  const rest = picked.slice(0, n).sort(() => rnd() - 0.5);
  while (rest.length) {
    const prevPlay = out.length && ['advantage', 'defense'].includes(out[out.length - 1].type);
    let j = prevPlay ? rest.findIndex(e => !['advantage', 'defense'].includes(e.type)) : 0;
    if (j < 0) j = 0;
    out.push(rest.splice(j, 1)[0]);
  }
  return out;
}

// ---------- Ausspielen gegen die Engine ----------

/**
 * Einen Zug beim Ausspielen bewerten.
 * `before`, `after`: Engine-Score (aus Sicht der Seite am Zug) vor bzw. nach meinem Zug.
 * Gibt Gewinnchancen aus meiner Sicht und die Zuggenauigkeit (0..100) zurück.
 */
export function moveStep(before, after) {
  const wb = winProb(before), wa = winProb(flip(after));
  const acc = moveAccuracy(wb * 100, wa * 100);
  return { wb: +wb.toFixed(3), wa: +wa.toFixed(3), loss: +Math.max(0, wb - wa).toFixed(3), acc: +acc.toFixed(1) };
}

/**
 * Ergebnis einer Ausspiel-Aufgabe.
 * @param {'advantage'|'defense'} type
 * @param {number} w0  Gewinnchance am Anfang (meine Sicht)
 * @param {number} w1  Gewinnchance am Ende (meine Sicht)
 * @param {{end?:'mate_win'|'mate_loss'|'draw'|null, steps?:Array}} o
 */
export function judgePlayout(type, w0, w1, { end = null, steps = [] } = {}) {
  const acc = steps.length ? +(steps.reduce((a, s) => a + s.acc, 0) / steps.length).toFixed(1) : null;
  const worst = steps.reduce((m, s) => Math.max(m, s.loss), 0);
  let ok, text;
  if (end === 'mate_win') { ok = true; text = 'Matt gesetzt. Besser kann man einen Vorteil nicht verwerten.'; }
  else if (end === 'mate_loss') { ok = false; text = 'Matt. Hier lohnt sich ein Blick auf die Lösung.'; }
  else if (type === 'advantage') {
    const need = Math.min(w0, 0.85) - 0.07;
    ok = end !== 'draw' && w1 >= need;
    text = end === 'draw'
      ? 'Remis aus einer gewonnenen Stellung. Der Vorteil ist weg.'
      : ok ? (w1 > w0 + 0.03 ? 'Vorteil ausgebaut. Genau so.' : 'Vorteil gehalten.') : 'Der Vorteil ist zu großen Teilen verloren gegangen.';
  } else {
    const need = w0 - 0.08;
    ok = end === 'draw' || w1 >= need;
    text = end === 'draw' ? 'Remis gerettet. Starke Verteidigung.' : ok ? (w1 > w0 + 0.05 ? 'Nicht nur gehalten, sogar verbessert.' : 'Stellung gehalten.') : 'Die Stellung ist weiter gekippt.';
  }
  return { ok, text, acc, worst: +worst.toFixed(3), w0: +w0.toFixed(3), w1: +w1.toFixed(3) };
}

/** Wurde ein Zug als „sicher“ akzeptiert? (Verlust an Gewinnchance gegen den besten Zug) */
export const SAFE_LOSS = 0.05;
export const isSafe = loss => loss <= SAFE_LOSS;

// ---------- Verlauf und Trainer-Wertung ----------

/** Ergebnis in den Verlauf schreiben (höchstens 200 je Trainer) */
export function record(hist, type, ok, now = Date.now()) {
  const h = { ...hist };
  h[type] = [...(h[type] || []), [now, ok ? 1 : 0]].slice(-200);
  return h;
}

/**
 * Trainer-Wertung 0..100 aus den letzten 30 Versuchen (geglättet: zwei angenommene
 * Fehlversuche und ein Treffer am Anfang, damit 1/1 nicht gleich 100 ist) und
 * Trend gegen die 30 davor. null bei weniger als 3 Versuchen.
 */
export function trainerScore(entries = []) {
  if (entries.length < 3) return { score: null, trend: null, n: entries.length };
  const rate = arr => (arr.reduce((a, e) => a + e[1], 0) + 1) / (arr.length + 3);
  const last = entries.slice(-30), prev = entries.slice(-60, -30);
  const score = Math.round(rate(last) * 100);
  const trend = prev.length >= 5 ? score - Math.round(rate(prev) * 100) : null;
  return { score, trend, n: entries.length };
}

/** Trefferquote je Trainer (0..1 oder null) für den 360-Mix */
export function rates(hist) {
  const out = {};
  for (const k of KINDS) { const s = trainerScore(hist[k]); out[k] = s.score == null ? null : s.score / 100; }
  return out;
}

/** Schwächster Trainer mit genug Aufgaben (für die Empfehlung oben) */
export function recommend(counts, hist) {
  const r = rates(hist);
  const avail = KINDS.filter(k => counts[k] > 0);
  if (!avail.length) return null;
  // Noch nie geübt hat Vorrang, dann die niedrigste Quote
  return avail.sort((a, b) => (r[a] == null ? -1 : r[a]) - (r[b] == null ? -1 : r[b]) || counts[b] - counts[a])[0];
}

/** Tage in Folge mit mindestens einer Trainer-Runde (bis heute oder gestern) */
export function streak(hist, now = Date.now()) {
  const days = new Set();
  for (const k of Object.keys(hist)) for (const [ts] of hist[k] || []) days.add(new Date(ts).toDateString());
  let d = new Date(now), n = 0;
  if (!days.has(d.toDateString())) d = new Date(+d - DAY);
  while (days.has(d.toDateString())) { n++; d = new Date(+d - DAY); }
  return n;
}
