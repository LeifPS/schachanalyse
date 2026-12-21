// Konto und Geräte-Abgleich. Ohne Anmeldung (Gastmodus) bleibt alles wie bisher
// nur in diesem Browser. Mit Konto werden Training, Lernpfad, Eröffnungen,
// zuletzt analysierte Partien, Fehler-Merkmale und Einstellungen über den Worker
// (Cloudflare D1) auf alle Geräte verteilt.
import { $, $$, esc, timeAgo } from './ui.js';
import { lsGet, lsSet, idbGet, idbSet, idbList, setSyncHook } from './store.js';
import { SYNC_LS, SYNC_IDB, isSyncKey, mergeValue, MERGEABLE } from '../sync-merge.js';

const AUTH = 'schachanalyse:auth'; // { token, user } – wird nicht abgeglichen
const BATCH_BYTES = 1.2 * 1024 * 1024;
const BATCH_N = 200;

const A = {
  enabled: false,
  auth: readAuth(),
  st: lsGet('sync', { rev: 0, dirty: {}, last: 0 }),
  busy: null, timer: 0, error: '', pendingReload: false,
};

function readAuth() { try { return JSON.parse(localStorage.getItem(AUTH)) || null; } catch { return null; } }
function writeAuth(a) { try { a ? localStorage.setItem(AUTH, JSON.stringify(a)) : localStorage.removeItem(AUTH); } catch {} A.auth = a; }
const saveSt = () => lsSet('sync', A.st, true);

/** Angemeldetes Konto oder null: { name, ccUser, ccVerified, ccCode } */
export const account = () => A.auth?.user || null;

async function api(path, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (A.auth?.token) headers.Authorization = 'Bearer ' + A.auth.token;
  const r = await fetch(path, body === undefined ? { headers } : { method: 'POST', headers, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401 && A.auth && !path.endsWith('/login')) { dropLogin(); }
  if (!r.ok) throw Object.assign(new Error(data.message || `Server antwortet mit ${r.status}`), { status: r.status, data });
  return data;
}

// ---------- Änderungen merken ----------
function markDirty(k) {
  if (!A.auth || !isSyncKey(k)) return;
  A.st.dirty[k] = 1;
  saveSt();
  schedule(4000);
}
setSyncHook(markDirty);

function schedule(ms) {
  clearTimeout(A.timer);
  A.timer = setTimeout(() => syncNow().catch(() => {}), ms);
}

async function readLocal(k) {
  if (k.startsWith('ls:')) return lsGet(k.slice(3), undefined);
  return idbGet(k.slice(4));
}
async function writeLocal(k, v) {
  if (k.startsWith('ls:')) lsSet(k.slice(3), v, true);
  else await idbSet(k.slice(4), v, true);
}

// ---------- Abgleich ----------
export function syncNow() {
  if (!A.auth) return Promise.resolve(false);
  if (!A.busy) A.busy = run().finally(() => { A.busy = null; render(); });
  return A.busy;
}

async function run() {
  const changed = new Set();
  A.error = '';
  render();
  try {
    for (let round = 0; round < 200; round++) {
      // Paket schnüren
      const keys = Object.keys(A.st.dirty);
      const send = [];
      let bytes = 0;
      for (const k of keys) {
        if (send.length >= BATCH_N || bytes > BATCH_BYTES) break;
        const v = await readLocal(k);
        delete A.st.dirty[k];
        if (v === undefined) continue;
        bytes += JSON.stringify(v).length;
        send.push({ k, v });
      }
      let res;
      try { res = await api('/api/sync', { since: A.st.rev, changes: send }); }
      catch (e) { for (const c of send) A.st.dirty[c.k] = 1; saveSt(); throw e; }
      for (const c of res.changes) {
        let v = c.v;
        if (A.st.dirty[c.k]) {
          // Während des Abgleichs lokal erneut geändert: lokal behalten (Fortschritt zusammenführen)
          if (!MERGEABLE.has(c.k)) continue;
          v = mergeValue(c.k, v, await readLocal(c.k));
        }
        const before = c.k.startsWith('ls:') ? JSON.stringify(await readLocal(c.k)) : null;
        await writeLocal(c.k, v);
        if (before !== null && before !== JSON.stringify(v)) changed.add(c.k);
        if (c.k.startsWith('idb:') && !send.some(s => s.k === c.k)) changed.add(c.k);
      }
      A.st.rev = res.rev;
      A.st.last = Date.now();
      saveSt();
      if (!res.more && !Object.keys(A.st.dirty).length) break;
    }
  } catch (e) {
    A.error = e.message;
    if (A.auth) schedule(60e3); // später erneut versuchen
    throw e;
  }
  if (changed.size) {
    A.pendingReload = true;
    document.dispatchEvent(new CustomEvent('afterchess:synced', { detail: [...changed] }));
  }
  return changed.size > 0;
}

// Alles Vorhandene zum ersten Abgleich vormerken (z. B. Gast-Daten nach der Anmeldung)
async function markAll() {
  for (const k of SYNC_LS) if (localStorage.getItem('schachanalyse:' + k) != null) A.st.dirty['ls:' + k] = 1;
  for (const p of SYNC_IDB) for (const [k] of await idbList(p)) A.st.dirty['idb:' + k] = 1;
  saveSt();
}

async function startSession(data) {
  writeAuth({ token: data.token, user: data.user });
  A.st = { rev: 0, dirty: {}, last: 0 };
  await markAll();
  applyChesscom(data.user);
  const changed = await syncNow().catch(() => false);
  announce();
  if (changed) location.reload(); // frisch laden, damit alle Ansichten den zusammengeführten Stand zeigen
}

function dropLogin() {
  writeAuth(null);
  A.st = { rev: 0, dirty: {}, last: 0 };
  saveSt();
  announce();
}

// Verknüpften chess.com-Namen übernehmen, falls hier noch keiner eingetragen ist
function applyChesscom(user) {
  if (!user?.ccUser) return;
  if (!lsGet('statsUser', '')) lsSet('statsUser', user.ccUser);
  if (!lsGet('ccUser', '')) lsSet('ccUser', user.ccUser);
}

function announce() {
  render();
  document.dispatchEvent(new CustomEvent('afterchess:account', { detail: account() }));
}

// ---------- Oberfläche ----------
function chip() {
  const c = $('#acctChip');
  if (!c) return;
  c.hidden = !A.enabled && !A.auth;
  const u = account();
  c.classList.toggle('on', !!u);
  c.classList.toggle('err', !!A.error);
  c.classList.toggle('busy', !!A.busy);
  $('#acctName').textContent = u ? u.name : 'Anmelden';
  for (const m of $$('[data-account]')) { m.hidden = c.hidden; m.classList.toggle('on', !!u); }
  c.title = u ? (A.error ? 'Abgleich fehlgeschlagen: ' + A.error : A.st.last ? 'Abgeglichen ' + timeAgo(A.st.last) : 'Konto') : 'Konto anlegen oder anmelden';
}

let mode = 'login', msg = '';
function render() {
  chip();
  const box = $('#acctBody');
  if (!box || !$('#account').open) return;
  const u = account();
  box.innerHTML = u ? loggedIn(u) : loggedOut();
  wire(u);
}

function loggedOut() {
  const cc = lsGet('statsUser', lsGet('ccUser', ''));
  if (!A.enabled) return `<h2>Konto</h2><p class="muted">Konten sind auf diesem Server noch nicht eingerichtet. Alles funktioniert weiter im Gastmodus, deine Daten bleiben in diesem Browser.</p>`;
  return `<h2>Konto</h2>
    <p class="muted small">Mit einem Konto werden Training, Lernpfad, Eröffnungen, deine analysierten Partien und Einstellungen auf allen Geräten abgeglichen. Ohne Konto bleibt alles nur in diesem Browser.</p>
    <div class="seg"><button type="button" class="${mode === 'login' ? 'on' : ''}" data-mode="login">Anmelden</button><button type="button" class="${mode === 'register' ? 'on' : ''}" data-mode="register">Konto erstellen</button></div>
    <form id="acctForm" class="acctform">
      <label>Name<input name="name" autocomplete="username" autocapitalize="off" spellcheck="false" required minlength="3" maxlength="24" pattern="[A-Za-z0-9_\\-]+" value="${mode === 'register' ? esc(cc) : ''}"></label>
      <label>Passwort<input name="password" type="password" autocomplete="${mode === 'register' ? 'new-password' : 'current-password'}" required minlength="${mode === 'register' ? 8 : 1}"></label>
      ${mode === 'register' ? `<label><span>chess.com-Name <span class="muted">(optional)</span></span><input name="ccUser" autocapitalize="off" spellcheck="false" value="${esc(cc)}"></label>
        <p class="muted small">Es gibt keine E-Mail und damit auch keine Passwort-Wiederherstellung. Merk dir dein Passwort gut.</p>` : ''}
      <div class="error small" id="acctErr">${esc(msg)}</div>
      <div class="row end"><button class="btn primary" type="submit">${mode === 'register' ? 'Konto erstellen' : 'Anmelden'}</button></div>
    </form>`;
}

function loggedIn(u) {
  const dirty = Object.keys(A.st.dirty).length;
  const state = A.busy ? 'Wird abgeglichen …' : A.error ? 'Fehler: ' + A.error : A.st.last ? `Zuletzt abgeglichen ${timeAgo(A.st.last)}` + (dirty ? ` · ${dirty} Änderung(en) offen` : '') : 'Noch nicht abgeglichen';
  const cc = u.ccUser
    ? u.ccVerified
      ? `<p><b>${esc(u.ccUser)}</b> <span class="okbadge">bestätigt</span></p>`
      : `<p><b>${esc(u.ccUser)}</b> <span class="muted">(nicht bestätigt)</span></p>
         <p class="muted small">Damit klar ist, dass das dein chess.com-Konto ist: Trag den Code <code>${esc(u.ccCode || '')}</code> kurz in deinem chess.com-Profil unter „Ort“ ein, speichere und drück dann auf Prüfen. Danach kannst du ihn wieder löschen.</p>
         <div class="row"><button type="button" class="btn ghost" id="ccVerify">Prüfen</button></div>`
    : '<p class="muted small">Noch kein chess.com-Name verknüpft.</p>';
  return `<h2>Konto: ${esc(u.name)}</h2>
    <p class="muted small">${esc(state)}</p>
    <div class="row"><button type="button" class="btn ghost" id="syncGo" ${A.busy ? 'disabled' : ''}>Jetzt abgleichen</button><button type="button" class="btn ghost" id="acctOut">Abmelden</button></div>
    <h2>chess.com</h2>
    ${cc}
    <form class="row" id="ccForm2"><input name="ccUser" placeholder="chess.com-Name" autocapitalize="off" spellcheck="false" value="${esc(u.ccUser || '')}"><button class="btn ghost" type="submit">${u.ccUser ? 'Ändern' : 'Verknüpfen'}</button></form>
    <div class="error small" id="acctErr">${esc(msg)}</div>
    <details class="acctmore"><summary>Passwort ändern</summary>
      <form id="pwForm" class="acctform"><label>Bisheriges Passwort<input name="password" type="password" autocomplete="current-password" required></label>
      <label>Neues Passwort<input name="newPassword" type="password" autocomplete="new-password" minlength="8" required></label>
      <div class="row end"><button class="btn ghost" type="submit">Ändern</button></div></form></details>
    <details class="acctmore"><summary>Konto löschen</summary>
      <form id="delForm" class="acctform"><p class="muted small">Löscht das Konto und alle Daten auf dem Server. Was in diesem Browser gespeichert ist, bleibt erhalten.</p>
      <label>Passwort<input name="password" type="password" autocomplete="current-password" required></label>
      <div class="row end"><button class="btn danger" type="submit">Endgültig löschen</button></div></form></details>`;
}

function formData(f) { return Object.fromEntries(new FormData(f).entries()); }
async function act(fn) {
  msg = '';
  try { await fn(); } catch (e) { msg = e.message; }
  render();
}

function wire(u) {
  const box = $('#acctBody');
  box.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; msg = ''; render(); });
  const f = $('#acctForm');
  if (f) f.onsubmit = e => {
    e.preventDefault();
    const d = formData(f);
    act(async () => {
      const data = await api(mode === 'register' ? '/api/account/register' : '/api/account/login', d);
      await startSession(data);
    });
  };
  if (!u) return;
  $('#syncGo').onclick = () => act(syncNow);
  $('#acctOut').onclick = () => act(async () => { await api('/api/account/logout', {}).catch(() => {}); dropLogin(); });
  const v = $('#ccVerify');
  if (v) v.onclick = () => act(async () => { const d = await api('/api/account/chesscom/verify', {}); setUser(d.user); });
  $('#ccForm2').onsubmit = e => { e.preventDefault(); const d = formData(e.target); act(async () => { const r = await api('/api/account/chesscom', d); setUser(r.user); applyChesscom(r.user); }); };
  $('#pwForm').onsubmit = e => { e.preventDefault(); const d = formData(e.target); act(async () => { await api('/api/account/password', d); msg = 'Passwort geändert. Andere Geräte wurden abgemeldet.'; }); };
  $('#delForm').onsubmit = e => { e.preventDefault(); const d = formData(e.target); act(async () => { await api('/api/account/delete', d); dropLogin(); }); };
}

function setUser(user) { writeAuth({ ...A.auth, user }); announce(); }

// ---------- Start ----------
export function initAccount() {
  const open = () => { msg = ''; $('#account').showModal(); render(); };
  $('#acctChip').onclick = open;
  $$('[data-account]').forEach(b => b.onclick = open);
  // Hinweis, wenn ein anderes Gerät etwas geändert hat, das schon angezeigt wird
  document.addEventListener('afterchess:synced', e => {
    if (!e.detail.some(k => k.startsWith('ls:') || k.startsWith('idb:tags|'))) return;
    const bar = $('#syncBar');
    if (bar) bar.hidden = false;
  });
  const sb = $('#syncReload');
  if (sb) sb.onclick = () => location.reload();
  chip();
  api('/api/account').then(d => {
    A.enabled = !!d.enabled;
    if (A.auth && d.user) setUser(d.user);
    else if (A.auth && !d.user) dropLogin();
    chip();
    if (A.auth) syncNow().catch(() => {});
  }).catch(() => { A.enabled = false; chip(); });
  document.addEventListener('visibilitychange', () => {
    if (!A.auth) return;
    if (document.visibilityState === 'visible') schedule(500);
    else if (Object.keys(A.st.dirty).length) syncNow().catch(() => {});
  });
  setInterval(() => { if (A.auth && document.visibilityState === 'visible') syncNow().catch(() => {}); }, 5 * 60e3);
}
