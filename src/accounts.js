// Konten und Geräte-Abgleich. Speicher: Cloudflare D1 (Binding „DB“).
// Ohne Binding antworten alle Endpunkte mit 503 und die App bleibt im Gastmodus.
//
//   GET  /api/account            → { enabled, user | null }
//   POST /api/account/register   { name, password, ccUser? } → { token, user }
//   POST /api/account/login      { name, password }          → { token, user }
//   POST /api/account/logout
//   POST /api/account/chesscom   { ccUser }                  → { user }   (neuer Prüfcode)
//   POST /api/account/chesscom/verify                        → { user }
//   POST /api/account/password   { password, newPassword }
//   POST /api/account/delete     { password }
//   POST /api/sync               { since, changes: [{ k, v }] } → { rev, changes: [{ k, v, rev }], more }
import { SCHEMA } from './schema.js';
import { isSyncKey, mergeValue, MERGEABLE } from './sync-merge.js';

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: HEADERS });
const fail = (status, error, message) => json({ error, message }, status);

const DAY = 864e5;
const SESSION_DAYS = 180;
const ITER = 100000; // Höchstwert für PBKDF2 in Workers
const NAME_RE = /^[A-Za-z0-9_-]{3,24}$/;
const CC_RE = /^[A-Za-z0-9_-]{2,40}$/;
export const LIMITS = { changes: 200, value: 300 * 1024, keys: 20000, page: 500, body: 2 * 1024 * 1024 };
const UA = 'Afterchess/1.0 (leifps.de; contact: leifps@icloud.com)';

// ---------- Hilfen ----------
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const randomB64 = n => b64(crypto.getRandomValues(new Uint8Array(n)).buffer).replace(/[+/=]/g, c => ({ '+': '-', '/': '_', '=': '' })[c]);
async function sha256(s) { return b64(await crypto.subtle.digest('SHA-256', enc.encode(s))); }

async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${ITER}$${b64(salt.buffer)}$${b64(await pbkdf2(password, salt, ITER))}`;
}
export async function checkPassword(password, stored) {
  const [iter, salt, hash] = String(stored).split('$');
  const got = new Uint8Array(await pbkdf2(password, unb64(salt), +iter));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let d = 0;
  for (let i = 0; i < got.length; i++) d |= got[i] ^ want[i];
  return d === 0;
}

let ready = null; // Tabellen einmal je Isolate anlegen
function ensureSchema(db) {
  if (!ready) ready = db.batch(SCHEMA.map(s => db.prepare(s))).catch(e => { ready = null; throw e; });
  return ready;
}
export const _resetSchemaFlag = () => { ready = null; };

const publicUser = u => ({ name: u.name, ccUser: u.cc_user || null, ccVerified: !!u.cc_verified, ccCode: u.cc_verified ? null : u.cc_code || null, created: u.created });

async function readBody(req) {
  const len = +req.headers.get('Content-Length') || 0;
  if (len > LIMITS.body) throw Object.assign(new Error('zu_gross'), { status: 413 });
  const text = await req.text();
  if (text.length > LIMITS.body) throw Object.assign(new Error('zu_gross'), { status: 413 });
  try { return text ? JSON.parse(text) : {}; } catch { throw Object.assign(new Error('ungueltig'), { status: 400 }); }
}

// Einfache Bremse gegen Durchprobieren: höchstens `max` Fehlversuche je Zeitfenster
async function throttled(db, k, max) {
  const r = await db.prepare('SELECT n, until FROM throttle WHERE k = ?').bind(k).first();
  return !!r && r.until > Date.now() && r.n >= max;
}
async function bump(db, k, windowMs) {
  const now = Date.now();
  await db.prepare(`INSERT INTO throttle (k, n, until) VALUES (?, 1, ?)
    ON CONFLICT(k) DO UPDATE SET n = CASE WHEN until > ? THEN n + 1 ELSE 1 END, until = CASE WHEN until > ? THEN until ELSE ? END`)
    .bind(k, now + windowMs, now, now, now + windowMs).run();
}

async function newSession(db, userId) {
  const token = randomB64(32);
  await db.prepare('DELETE FROM sessions WHERE user_id = ? AND expires < ?').bind(userId, Date.now()).run();
  await db.prepare('INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)').bind(await sha256(token), userId, Date.now() + SESSION_DAYS * DAY).run();
  return token;
}

async function currentUser(req, db) {
  const m = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  const th = await sha256(m[1]);
  const u = await db.prepare('SELECT u.*, s.token AS session FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?').bind(th, Date.now()).first();
  return u || null;
}

const newCode = () => 'afterchess-' + randomB64(6).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6).padEnd(6, '7');

// ---------- Router ----------
export async function handleAccount(req, env, url) {
  const db = env.DB;
  const path = url.pathname;
  if (!db) {
    if (path === '/api/account' && req.method === 'GET') return json({ enabled: false, user: null });
    return fail(503, 'aus', 'Konten sind auf diesem Server noch nicht eingerichtet.');
  }
  // Schreibende Anfragen nur von der eigenen Seite
  if (req.method !== 'GET') {
    const site = req.headers.get('Sec-Fetch-Site');
    if (site && site !== 'same-origin') return fail(403, 'verboten', 'Nicht erlaubt.');
  }
  try {
    await ensureSchema(db);
    if (path === '/api/account' && req.method === 'GET') {
      const u = await currentUser(req, db);
      return json({ enabled: true, user: u ? publicUser(u) : null });
    }
    if (req.method !== 'POST') return fail(405, 'methode', 'Nur POST.');
    const body = await readBody(req);
    switch (path) {
      case '/api/account/register': return await register(req, db, body);
      case '/api/account/login': return await login(db, body);
    }
    const u = await currentUser(req, db);
    if (!u) return fail(401, 'abgemeldet', 'Bitte melde dich an.');
    switch (path) {
      case '/api/account/logout':
        await db.prepare('DELETE FROM sessions WHERE token = ?').bind(u.session).run();
        return json({ ok: true });
      case '/api/account/chesscom': return await linkChesscom(db, u, body);
      case '/api/account/chesscom/verify': return await verifyChesscom(db, u);
      case '/api/account/password': return await changePassword(db, u, body);
      case '/api/account/delete': return await deleteAccount(db, u, body);
      case '/api/sync': return await sync(db, u, body);
    }
    return fail(404, 'unbekannt', 'Unbekannter Endpunkt.');
  } catch (e) {
    if (e.status) return fail(e.status, e.message, e.status === 413 ? 'Anfrage zu groß.' : 'Ungültige Anfrage.');
    console.error('Konto-Fehler', e);
    return fail(500, 'server', 'Interner Fehler beim Konto-Speicher.');
  }
}

async function register(req, db, { name, password, ccUser }) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) return fail(400, 'name', 'Der Name braucht 3 bis 24 Zeichen: Buchstaben, Ziffern, _ oder -.');
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) return fail(400, 'passwort', 'Das Passwort braucht mindestens 8 Zeichen.');
  if (ccUser != null && ccUser !== '' && (typeof ccUser !== 'string' || !CC_RE.test(ccUser))) return fail(400, 'cc', 'Ungültiger chess.com-Name.');
  const ip = await sha256('reg|' + (req.headers.get('CF-Connecting-IP') || 'lokal'));
  if (await throttled(db, 'reg:' + ip, 10)) return fail(429, 'bremse', 'Zu viele neue Konten von hier. Bitte später noch einmal.');
  if (await db.prepare('SELECT 1 FROM users WHERE name = ?').bind(name).first()) return fail(409, 'vergeben', 'Dieser Name ist schon vergeben.');
  const cc = ccUser ? ccUser.toLowerCase() : null;
  const r = await db.prepare('INSERT INTO users (name, pass, cc_user, cc_code, created) VALUES (?, ?, ?, ?, ?) RETURNING *')
    .bind(name, await hashPassword(password), cc, cc ? newCode() : null, Date.now()).first();
  await bump(db, 'reg:' + ip, 3600e3);
  return json({ token: await newSession(db, r.id), user: publicUser(r) });
}

async function login(db, { name, password }) {
  if (typeof name !== 'string' || typeof password !== 'string' || name.length > 40 || password.length > 200) return fail(400, 'ungueltig', 'Name und Passwort fehlen.');
  const tk = 'login:' + name.toLowerCase();
  if (await throttled(db, tk, 10)) return fail(429, 'bremse', 'Zu viele Fehlversuche. Bitte warte 15 Minuten.');
  const u = await db.prepare('SELECT * FROM users WHERE name = ?').bind(name).first();
  if (!u || !(await checkPassword(password, u.pass))) {
    await bump(db, tk, 15 * 60e3);
    return fail(401, 'falsch', 'Name oder Passwort stimmt nicht.');
  }
  await db.prepare('DELETE FROM throttle WHERE k = ?').bind(tk).run();
  return json({ token: await newSession(db, u.id), user: publicUser(u) });
}

async function linkChesscom(db, u, { ccUser }) {
  const cc = typeof ccUser === 'string' ? ccUser.trim().toLowerCase() : '';
  if (cc && !CC_RE.test(cc)) return fail(400, 'cc', 'Ungültiger chess.com-Name.');
  const r = await db.prepare('UPDATE users SET cc_user = ?, cc_verified = 0, cc_code = ? WHERE id = ? RETURNING *')
    .bind(cc || null, cc ? newCode() : null, u.id).first();
  return json({ user: publicUser(r) });
}

// Bestätigung: Der Prüfcode muss kurz im öffentlichen chess.com-Profil stehen
// (Feld „Ort“ oder „Name“). Danach kann er wieder entfernt werden.
async function verifyChesscom(db, u) {
  if (!u.cc_user || !u.cc_code) return fail(400, 'cc', 'Kein chess.com-Name verknüpft.');
  if (u.cc_verified) return json({ user: publicUser(u) });
  const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(u.cc_user)}`, { headers: { 'User-Agent': UA, Accept: 'application/json' }, cf: { cacheTtl: 0 } });
  if (r.status === 404) return fail(404, 'cc_unbekannt', 'Diesen chess.com-Namen gibt es nicht.');
  if (!r.ok) return fail(503, 'cc_aus', 'chess.com antwortet gerade nicht.');
  const p = await r.json();
  const hay = `${p.location || ''} ${p.name || ''}`.toLowerCase();
  if (!hay.includes(u.cc_code)) return json({ error: 'cc_code', message: `Der Code ${u.cc_code} steht noch nicht in deinem chess.com-Profil. Änderungen brauchen dort manchmal ein paar Minuten.` }, 409);
  const out = await db.prepare('UPDATE users SET cc_verified = 1 WHERE id = ? RETURNING *').bind(u.id).first();
  return json({ user: publicUser(out) });
}

async function changePassword(db, u, { password, newPassword }) {
  if (typeof password !== 'string' || !(await checkPassword(password, u.pass))) return fail(401, 'falsch', 'Das bisherige Passwort stimmt nicht.');
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 200) return fail(400, 'passwort', 'Das neue Passwort braucht mindestens 8 Zeichen.');
  await db.batch([
    db.prepare('UPDATE users SET pass = ? WHERE id = ?').bind(await hashPassword(newPassword), u.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').bind(u.id, u.session),
  ]);
  return json({ ok: true });
}

async function deleteAccount(db, u, { password }) {
  if (typeof password !== 'string' || !(await checkPassword(password, u.pass))) return fail(401, 'falsch', 'Das Passwort stimmt nicht.');
  await db.batch([
    db.prepare('DELETE FROM data WHERE user_id = ?').bind(u.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
    db.prepare('DELETE FROM users WHERE id = ?').bind(u.id),
  ]);
  return json({ ok: true });
}

// Abgleich: Erst die Änderungen des Geräts speichern (Fortschritt wird mit dem
// Server-Stand zusammengeführt), dann alles liefern, was seit `since` neu ist.
async function sync(db, u, { since = 0, changes = [] }) {
  since = Math.max(0, Math.floor(+since || 0));
  if (!Array.isArray(changes) || changes.length > LIMITS.changes) return fail(400, 'ungueltig', `Höchstens ${LIMITS.changes} Änderungen je Anfrage.`);
  const items = new Map();
  for (const c of changes) {
    if (!c || !isSyncKey(c.k) || c.v === undefined) return fail(400, 'schluessel', 'Ungültiger Schlüssel: ' + String(c?.k).slice(0, 60));
    items.set(c.k, c.v); // spätere Änderung am selben Schlüssel gewinnt
  }
  if (items.size) {
    const keys = [...items.keys()];
    const old = new Map();
    const merge = keys.filter(k => MERGEABLE.has(k));
    if (merge.length) {
      const rows = (await db.prepare(`SELECT k, v FROM data WHERE user_id = ? AND k IN (${merge.map(() => '?').join(',')})`).bind(u.id, ...merge).all()).results;
      for (const r of rows) old.set(r.k, JSON.parse(r.v));
    }
    const { n } = await db.prepare('SELECT COUNT(*) AS n FROM data WHERE user_id = ?').bind(u.id).first();
    if (n + keys.length > LIMITS.keys) {
      const known = (await db.prepare(`SELECT COUNT(*) AS n FROM data WHERE user_id = ? AND k IN (${keys.map(() => '?').join(',')})`).bind(u.id, ...keys).first()).n;
      if (n + keys.length - known > LIMITS.keys) return fail(413, 'voll', 'Der Speicher deines Kontos ist voll.');
    }
    const stmts = [db.prepare('UPDATE users SET rev = rev + ? WHERE id = ?').bind(keys.length, u.id)];
    keys.forEach((k, i) => {
      const v = JSON.stringify(old.has(k) ? mergeValue(k, old.get(k), items.get(k)) : items.get(k));
      if (v.length > LIMITS.value) throw Object.assign(new Error('zu_gross'), { status: 413 });
      stmts.push(db.prepare(`INSERT INTO data (user_id, k, v, rev) VALUES (?, ?, ?, (SELECT rev FROM users WHERE id = ?) - ?)
        ON CONFLICT(user_id, k) DO UPDATE SET v = excluded.v, rev = excluded.rev`).bind(u.id, k, v, u.id, keys.length - 1 - i));
    });
    await db.batch(stmts); // eine Transaktion: Zähler und Daten passen immer zusammen
  }
  const rows = (await db.prepare('SELECT k, v, rev FROM data WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?').bind(u.id, since, LIMITS.page + 1).all()).results;
  const more = rows.length > LIMITS.page;
  const page = rows.slice(0, LIMITS.page);
  const rev = page.length ? page[page.length - 1].rev : since;
  return json({ rev, more, changes: page.map(r => ({ k: r.k, v: JSON.parse(r.v), rev: r.rev })) });
}
