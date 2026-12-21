// Gemeinsame Regeln für den Abgleich zwischen Geräten (Worker und App nutzen
// dieselbe Datei). Für Fortschritts-Daten werden beide Stände zusammengeführt,
// damit nichts verloren geht, wenn auf zwei Geräten gleichzeitig geübt wurde.
// Alles andere gilt „der neueste Stand gewinnt“.

// Welche Daten abgeglichen werden. localStorage-Schlüssel (ohne Präfix):
export const SYNC_LS = ['train', 'oplearn', 'path', 'lessons', 'recent', 'ccUser', 'statsUser', 'statsN', 'statsTc', 'statsDepth', 'trainerCards', 'trainerHist', 'engine', 'depth', 'pieces', 'arrow', 'sources', 'puz', 'rep', 'repcards', 'repSide'];
// IndexedDB-Präfixe: Fehler-Merkmale je Partie (füllen Training und Fortschritt)
// und bereits bezahlte Haiku-Erklärungen. Engine-Bewertungen bleiben lokal
// (groß, lassen sich jederzeit neu berechnen).
export const SYNC_IDB = ['tags|', 'explain|'];

// Schlüssel im Sync-Format: „ls:train“ oder „idb:tags|abc“
export const isSyncKey = k => typeof k === 'string' && (
  k.startsWith('ls:') ? SYNC_LS.includes(k.slice(3)) : k.startsWith('idb:') && SYNC_IDB.some(p => k.startsWith('idb:' + p)));

const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : null;

// Wiederholungs-Karten (Training, Eröffnungen): Vereinigung, bei Konflikt gewinnt
// der Eintrag, der öfter geübt wurde, dann der zuletzt geübte.
function mergeCards(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    const u = out[k];
    if (!obj(u)) { out[k] = v; continue; }
    if (!obj(v)) continue;
    const su = (u.seen || 0) + (u.hits || 0), sv = (v.seen || 0) + (v.hits || 0);
    if (sv > su || sv === su && (v.last || v.due || 0) > (u.last || u.due || 0)) out[k] = v;
  }
  return out;
}

function mergePath(a, b) {
  const done = { ...(a.done || {}) };
  for (const [k, v] of Object.entries(b.done || {})) done[k] = Math.max(done[k] || 0, v || 0);
  const newer = (b.last || '') > (a.last || '') ? b : a;
  return {
    ...a, ...b,
    done,
    xp: Math.max(a.xp || 0, b.xp || 0),
    streak: newer.streak || 0, last: newer.last || '', dayCount: newer.dayCount || 0,
    seenIntro: { ...(a.seenIntro || {}), ...(b.seenIntro || {}) },
  };
}

function mergeRecent(a, b) {
  const m = new Map();
  for (const r of [...a, ...b]) if (r?.id) { const p = m.get(r.id); if (!p || (r.ts || 0) >= (p.ts || 0)) m.set(r.id, p?.acc && !r.acc ? { ...r, acc: p.acc } : r); }
  return [...m.values()].sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 20);
}

// a = bisheriger Stand, b = neuer Stand. Ergebnis: zusammengeführter Wert.
export function mergeValue(key, a, b) {
  if (a === undefined || a === null) return b;
  if (b === undefined || b === null) return a;
  switch (key) {
    case 'ls:train': case 'ls:oplearn': case 'ls:trainerCards': case 'ls:repcards': return obj(a) && obj(b) ? mergeCards(a, b) : b;
    case 'ls:path': return obj(a) && obj(b) ? mergePath(a, b) : b;
    case 'ls:recent': return Array.isArray(a) && Array.isArray(b) ? mergeRecent(a, b) : b;
    default: return b;
  }
}
export const MERGEABLE = new Set(['ls:trainerCards', 'ls:train', 'ls:oplearn', 'ls:path', 'ls:recent']);
