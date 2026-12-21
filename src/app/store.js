// Speicher: kleine Metadaten in localStorage, Analysen in IndexedDB
const LS = 'schachanalyse:';
export function lsGet(k, def) { try { const v = localStorage.getItem(LS + k); return v == null ? def : JSON.parse(v); } catch { return def; } }
export function lsSet(k, v, quiet) { try { localStorage.setItem(LS + k, JSON.stringify(v)); } catch {} if (!quiet) syncHook?.('ls:' + k); emit('ls:' + k, quiet); }

// Weitere Zuhörer (z. B. rewards/ für XP): fn(schlüssel, quiet)
const listeners = [];
export function onStoreChange(fn) { listeners.push(fn); }
function emit(k, quiet) { for (const fn of listeners) try { fn(k, !!quiet); } catch {} }

// Geräte-Abgleich (sync.js) erfährt hier von jeder Änderung; `quiet` = vom Abgleich selbst geschrieben
let syncHook = null;
export function setSyncHook(fn) { syncHook = fn; }

let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('schachanalyse', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('analyses');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
export async function idbGet(key) {
  try {
    const d = await db();
    return await new Promise((res, rej) => { const q = d.transaction('analyses').objectStore('analyses').get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  } catch { return undefined; }
}
export async function idbSet(key, val, quiet) {
  try {
    const d = await db();
    await new Promise((res, rej) => { const t = d.transaction('analyses', 'readwrite'); t.objectStore('analyses').put(val, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
  } catch { return; }
  if (!quiet) syncHook?.('idb:' + key);
  emit('idb:' + key, quiet);
}

// Alle Einträge, deren Schlüssel mit `prefix` beginnt: [[key, value], …]
export async function idbList(prefix) {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const out = [];
      const q = d.transaction('analyses').objectStore('analyses').openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'));
      q.onsuccess = () => { const c = q.result; if (c) { out.push([c.key, c.value]); c.continue(); } else res(out); };
      q.onerror = () => rej(q.error);
    });
  } catch { return []; }
}

// Kurzer Hash für Partie-IDs
export function hash(s) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Beste vorhandene Analyse einer Partie finden – egal ob aus der Einzelanalyse
// oder der Statistik, egal welche Tiefe oder Engine (tiefste zuerst)
export async function findAnalysis(id, minDepth = 0) {
  for (const d of [26, 22, 20, 18, 16, 14, 12]) {
    if (d < minDepth) break;
    for (const k of ['full', 'lite']) {
      const c = await idbGet(`${id}|${k}|${d}`);
      if (c?.evals?.length) return c;
    }
  }
  return null;
}

// Einmaliges Zurücksetzen nach Änderungen an der Bewertung: alte Analysen löschen,
// die Partien bleiben in „Zuletzt analysiert“, aber ohne alte Werte
export const DATA_VERSION = 2;
export async function migrate() {
  if (lsGet('dataVersion', 1) >= DATA_VERSION) return;
  try {
    const d = await db();
    await new Promise((res, rej) => { const t = d.transaction('analyses', 'readwrite'); t.objectStore('analyses').clear(); t.oncomplete = res; t.onerror = () => rej(t.error); });
  } catch {}
  lsSet('recent', lsGet('recent', []).map(r => ({ ...r, acc: null })));
  lsSet('dataVersion', DATA_VERSION);
}
