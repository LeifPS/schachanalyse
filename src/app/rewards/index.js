// Motivation: XP, Level, Tagesziel, Serie, Fähigkeiten und Abzeichen.
// Hört auf Änderungen am Speicher (store.onStoreChange) und vergibt XP für alles,
// was in den anderen Bereichen geübt wird, ohne dass diese davon wissen müssen.
//
//   initRewards({ show })   einmal beim Start
//   rewards.state()         aktueller Stand
//   rewards.stats()         Kennzahlen für Abzeichen
//   on('afterchess:xp')     Ereignis nach jeder Vergabe (detail: { xp, events })
import { lsGet, idbList, onStoreChange } from '../store.js';
import * as st from './state.js';
import {
  counters, diffXp, seedXp, levelOf, titleOf, stats as calcStats, badgeTiers, newTiers, specialsFor,
  goalReached, rollover, liveStreak, dayKey, daysBetween, BADGES, SPECIALS, TIERS,
} from './logic.js';
import { toast, celebrate } from './toast.js';

const WATCH = new Set(['ls:puz', 'ls:train', 'ls:oplearn', 'ls:repcards', 'ls:trainerHist', 'ls:path', 'ls:daily', 'ls:playRecord', 'ls:playGames', 'ls:recent']);
const R = { ids: null, dirty: false, timer: 0, listeners: [] };

function readData() {
  return {
    puz: lsGet('puz', {}), train: lsGet('train', {}), oplearn: lsGet('oplearn', {}), repcards: lsGet('repcards', {}),
    trainerHist: lsGet('trainerHist', {}), path: lsGet('path', {}), daily: lsGet('daily', {}),
    playRecord: lsGet('playRecord', {}), playGames: lsGet('playGames', []), recent: lsGet('recent', []),
    analysed: R.ids ? R.ids.size : (st.getSnap()?.analysed || 0), today: dayKey(),
  };
}
export const currentCounters = () => counters(readData());
export const state = () => st.get();
export const stats = () => calcStats(currentCounters(), st.get());

/** XP vergeben. events: [{ key, n, xp, skill, label }]. opts.seed = ohne Tageswertung */
export function award(events, { seed = false, quiet = false } = {}) {
  const total = events.reduce((a, e) => a + e.xp, 0);
  if (!total) return;
  let s = st.get();
  const now = Date.now(), today = dayKey(now);
  const lvBefore = levelOf(s.xp).level;
  const tiersBefore = Object.fromEntries(Object.entries(s.badges).map(([k, v]) => [k, v.t]));
  s.xp += total;
  for (const e of events) if (e.skill) s.skills[e.skill] = (s.skills[e.skill] || 0) + e.xp;
  let goalHit = false;
  let gap = 0;
  if (!seed) {
    gap = s.lastActive ? daysBetween(s.lastActive, today) : 0;
    Object.assign(s, rollover(s, today));
    const d = (s.days[today] ||= { xp: 0, sk: {} });
    const before = d.xp;
    d.xp += total;
    for (const e of events) if (e.skill) d.sk[e.skill] = (d.sk[e.skill] || 0) + e.xp;
    if (before < s.goal && d.xp >= s.goal) { Object.assign(s, goalReached(s, today)); goalHit = true; }
    s.lastActive = today;
    st.trimDays(s);
    for (const e of events) s.log.unshift({ ts: now, label: e.label, xp: e.xp, n: e.n });
    s.log = s.log.slice(0, 60);
  } else {
    s.log.unshift({ ts: now, label: 'Startguthaben für bisheriges Training', xp: total, n: 1 });
  }
  // Abzeichen
  const tiers = badgeTiers(calcStats(currentCounters(), s));
  const fresh = newTiers(tiersBefore, tiers);
  for (const f of fresh) s.badges[f.id] = { t: f.tier, ts: now };
  const specials = seed ? [] : specialsFor({ when: now, s, today, gap });
  for (const id of specials) s.specials[id] = now;
  st.save();

  const lvAfter = levelOf(s.xp).level;
  if (!quiet && !seed) {
    toast(`+${total} XP`, events.length === 1 ? events[0].label : `${events.length} Erfolge`);
    if (goalHit) celebrate({ kind: 'goal', title: 'Tagesziel erreicht!', text: `${s.streak} ${s.streak === 1 ? 'Tag' : 'Tage'} in Serie${s.streak % 7 === 0 ? ' · Serien-Schutz verdient' : ''}`, icon: 'flame' });
    if (lvAfter > lvBefore) { const t = titleOf(lvAfter); celebrate({ kind: 'level', title: `Level ${lvAfter}!`, text: `Rang: ${t.name}`, icon: t.icon }); }
    for (const f of fresh) { const b = BADGES.find(x => x.id === f.id); celebrate({ kind: 'badge', title: `${b.name} · ${TIERS[f.tier - 1].name}`, text: `${b.t[f.tier - 1].toLocaleString('de-DE')} ${b.unit}`, icon: b.glyph, color: TIERS[f.tier - 1].color }); }
    for (const id of specials) { const b = SPECIALS.find(x => x.id === id); celebrate({ kind: 'badge', title: b.name, text: b.desc, icon: b.glyph, color: '#8b7cff' }); }
  }
  emit({ xp: total, events, goalHit, levelUp: lvAfter > lvBefore, badges: fresh, specials });
}

/** Einmaliges Abzeichen von außen (z. B. Jahresrückblick angesehen, Karte geteilt) */
export function unlockSpecial(id) {
  const s = st.get();
  if (s.specials[id]) return;
  s.specials[id] = Date.now();
  st.save();
  const b = SPECIALS.find(x => x.id === id);
  if (b) celebrate({ kind: 'badge', title: b.name, text: b.desc, icon: b.glyph, color: '#8b7cff' });
  emit({ xp: 0, events: [], specials: [id] });
}

export function setGoal(xp) {
  const s = st.get();
  s.goal = xp;
  st.save();
  emit({ xp: 0, events: [] });
}

/** Für die Anzeige: Level, Tagesziel, Serie */
export function summary() {
  const s = st.get(), today = dayKey();
  const lv = levelOf(s.xp);
  const todayXp = s.days[today]?.xp || 0;
  return { ...lv, title: titleOf(lv.level), xp: s.xp, todayXp, goal: s.goal, goalPct: Math.min(1, todayXp / s.goal), streak: liveStreak(s, today), best: s.best, freeze: s.freeze || 0, done: todayXp >= s.goal };
}

export function onRewards(fn) { R.listeners.push(fn); }
function emit(detail) {
  for (const fn of R.listeners) try { fn(detail); } catch {}
  document.dispatchEvent(new CustomEvent('afterchess:xp', { detail }));
}

// ---------- Speicher beobachten ----------
function flush(quiet) {
  clearTimeout(R.timer); R.timer = 0;
  const wasDirty = R.dirty;
  R.dirty = false;
  const next = currentCounters();
  const prev = st.getSnap();
  if (wasDirty && !quiet && prev) award(diffXp(prev, next));
  st.setSnap(next);
}

function onChange(k, quiet) {
  if (k === 'ls:rewards') { if (quiet) { st.reload(); emit({ xp: 0, events: [] }); } return; }
  let hit = WATCH.has(k);
  if (k.startsWith('idb:tags|')) {
    const id = k.slice(9);
    if (R.ids && !R.ids.has(id)) { R.ids.add(id); hit = true; }
  }
  if (!hit) return;
  if (quiet) {
    // Aus dem Abgleich: eigene offene Änderungen zuerst verbuchen, dann nur den Schnappschuss nachziehen
    if (R.dirty) flush(false);
    st.setSnap(currentCounters());
    return;
  }
  R.dirty = true;
  if (!R.timer) R.timer = setTimeout(() => flush(false), 250);
}

export async function initRewards() {
  onStoreChange(onChange);
  // Analysierte Partien zählen (einmal, danach über Ereignisse)
  try { R.ids = new Set((await idbList('tags|')).map(([k]) => k.slice(5))); } catch { R.ids = new Set(); }
  const s = st.get();
  const c = currentCounters();
  if (!s.seeded) {
    s.seeded = true;
    award(seedXp(c), { seed: true });
    if (!s.xp) st.save();
  } else {
    // Was seit dem letzten Besuch (z. B. vor dieser Version) dazukam
    const prev = st.getSnap();
    if (prev) award(diffXp(prev, c), { quiet: true });
  }
  st.setSnap(c);
  emit({ xp: 0, events: [] });
}
