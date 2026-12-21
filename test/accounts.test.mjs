import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { d1 } from './d1-shim.mjs';
import { handleAccount, _resetSchemaFlag, LIMITS } from '../src/accounts.js';

let env;
beforeEach(() => { _resetSchemaFlag(); env = { DB: d1() }; });

async function call(path, body, token, method = body === undefined ? 'GET' : 'POST') {
  const headers = { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const req = new Request('https://x.test' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const res = await handleAccount(req, env, new URL(req.url));
  return { status: res.status, body: await res.json() };
}
const reg = (name = 'leif', password = 'geheim123', extra = {}) => call('/api/account/register', { name, password, ...extra });

test('ohne D1 bleibt alles im Gastmodus', async () => {
  env = {};
  assert.deepEqual((await call('/api/account')).body, { enabled: false, user: null });
  assert.equal((await reg()).status, 503);
});

test('Registrieren, Anmelden, Abmelden', async () => {
  const r = await reg('Leif', 'geheim123', { ccUser: 'LeifPS' });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, 'Leif');
  assert.equal(r.body.user.ccUser, 'leifps');
  assert.match(r.body.user.ccCode, /^afterchess-[a-z0-9]{6}$/);
  assert.equal((await reg('leif')).status, 409, 'Name unabhängig von Groß/Klein vergeben');
  assert.equal((await call('/api/account/login', { name: 'leif', password: 'falsch!!' })).status, 401);
  const l = await call('/api/account/login', { name: 'LEIF', password: 'geheim123' });
  assert.equal(l.status, 200);
  assert.equal((await call('/api/account', undefined, l.body.token)).body.user.name, 'Leif');
  assert.equal((await call('/api/account/logout', {}, l.body.token)).status, 200);
  assert.equal((await call('/api/account', undefined, l.body.token)).body.user, null);
  assert.equal((await call('/api/account', undefined, r.body.token)).body.user.name, 'Leif', 'andere Sitzung bleibt');
});

test('Passwort wird nicht im Klartext gespeichert', async () => {
  await reg('leif', 'geheim123');
  const row = env.DB.raw.prepare('SELECT pass FROM users').get();
  assert.ok(!row.pass.includes('geheim123'));
  assert.match(row.pass, /^100000\$/);
});

test('Eingaben werden geprüft', async () => {
  assert.equal((await reg('a', 'geheim123')).status, 400);
  assert.equal((await reg('leif', 'kurz')).status, 400);
  assert.equal((await reg('le if', 'geheim123')).status, 400);
  assert.equal((await reg('leif', 'geheim123', { ccUser: 'x/../y' })).status, 400);
});

test('Fremde Seiten dürfen nicht schreiben', async () => {
  const req = new Request('https://x.test/api/account/register', { method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' }, body: '{}' });
  assert.equal((await handleAccount(req, env, new URL(req.url))).status, 403);
});

test('Login-Bremse nach 10 Fehlversuchen', async () => {
  await reg('leif', 'geheim123');
  for (let i = 0; i < 10; i++) assert.equal((await call('/api/account/login', { name: 'leif', password: 'falsch!!' })).status, 401);
  assert.equal((await call('/api/account/login', { name: 'leif', password: 'geheim123' })).status, 429);
});

test('Sync: hochladen, auf zweitem Gerät abholen, nur Neues', async () => {
  const a = (await reg()).body.token;
  const b = (await call('/api/account/login', { name: 'leif', password: 'geheim123' })).body.token;
  const s1 = await call('/api/sync', { since: 0, changes: [{ k: 'ls:pieces', v: 'gioco' }, { k: 'idb:tags|g1', v: { id: 'g1', tags: [] } }] }, a);
  assert.equal(s1.status, 200);
  assert.equal(s1.body.rev, 2);
  const s2 = await call('/api/sync', { since: 0 }, b);
  assert.deepEqual(s2.body.changes.map(c => c.k).sort(), ['idb:tags|g1', 'ls:pieces']);
  const s3 = await call('/api/sync', { since: s2.body.rev }, b);
  assert.deepEqual(s3.body.changes, []);
  await call('/api/sync', { since: 2, changes: [{ k: 'ls:pieces', v: 'staunty' }] }, a);
  const s4 = await call('/api/sync', { since: s2.body.rev }, b);
  assert.deepEqual(s4.body.changes.map(c => [c.k, c.v]), [['ls:pieces', 'staunty']]);
});

test('Sync: Trainings-Fortschritt von zwei Geräten wird zusammengeführt', async () => {
  const t = (await reg()).body.token;
  await call('/api/sync', { changes: [{ k: 'ls:train', v: { 'g1:3': { box: 2, seen: 4, ok: 3 } } }, { k: 'ls:path', v: { done: { gabel: 2 }, xp: 50, streak: 3, last: '2026-12-20', seenIntro: { a: 1 } } }] }, t);
  await call('/api/sync', { changes: [{ k: 'ls:train', v: { 'g1:3': { box: 0, seen: 1, ok: 0 }, 'g2:5': { box: 1, seen: 1, ok: 1 } } }, { k: 'ls:path', v: { done: { gabel: 1, spiess: 1 }, xp: 20, streak: 1, last: '2026-12-21', seenIntro: { b: 1 } } }] }, t);
  const all = Object.fromEntries((await call('/api/sync', { since: 0 }, t)).body.changes.map(c => [c.k, c.v]));
  assert.deepEqual(all['ls:train'], { 'g1:3': { box: 2, seen: 4, ok: 3 }, 'g2:5': { box: 1, seen: 1, ok: 1 } });
  assert.deepEqual(all['ls:path'].done, { gabel: 2, spiess: 1 });
  assert.equal(all['ls:path'].xp, 50);
  assert.equal(all['ls:path'].last, '2026-12-21');
  assert.equal(all['ls:path'].streak, 1);
  assert.deepEqual(all['ls:path'].seenIntro, { a: 1, b: 1 });
});

test('Sync: fremde Schlüssel und Engine-Bewertungen werden abgelehnt', async () => {
  const t = (await reg()).body.token;
  assert.equal((await call('/api/sync', { changes: [{ k: 'ls:auth', v: 'x' }] }, t)).status, 400);
  assert.equal((await call('/api/sync', { changes: [{ k: 'idb:abc|full|20', v: {} }] }, t)).status, 400);
  assert.equal((await call('/api/sync', { changes: [{ k: 'ls:train', v: {} }] })).status, 401);
});

test('Sync: Seitenweise Abholen', async () => {
  const t = (await reg()).body.token;
  for (let p = 0; p < 3; p++) {
    const changes = Array.from({ length: 200 }, (_, i) => ({ k: `idb:tags|g${p}-${i}`, v: { i } }));
    assert.equal((await call('/api/sync', { changes }, t)).status, 200);
  }
  const s1 = await call('/api/sync', { since: 0 }, t);
  assert.equal(s1.body.changes.length, LIMITS.page);
  assert.equal(s1.body.more, true);
  const s2 = await call('/api/sync', { since: s1.body.rev }, t);
  assert.equal(s2.body.changes.length, 600 - LIMITS.page);
  assert.equal(s2.body.more, false);
});

test('Konten sehen nur ihre eigenen Daten', async () => {
  const a = (await reg('anna', 'geheim123')).body.token;
  const b = (await reg('bert', 'geheim123')).body.token;
  await call('/api/sync', { changes: [{ k: 'ls:pieces', v: 'gioco' }] }, a);
  assert.deepEqual((await call('/api/sync', { since: 0 }, b)).body.changes, []);
});

test('chess.com bestätigen über den Code im Profil', async () => {
  const r = await reg('leif', 'geheim123', { ccUser: 'LeifPS' });
  const code = r.body.user.ccCode;
  const orig = globalThis.fetch;
  let loc = 'Berlin';
  globalThis.fetch = async url => { assert.match(String(url), /\/pub\/player\/leifps$/); return Response.json({ location: loc }); };
  try {
    assert.equal((await call('/api/account/chesscom/verify', {}, r.body.token)).status, 409);
    loc = `Berlin ${code}`;
    const v = await call('/api/account/chesscom/verify', {}, r.body.token);
    assert.equal(v.status, 200);
    assert.equal(v.body.user.ccVerified, true);
    assert.equal(v.body.user.ccCode, null);
  } finally { globalThis.fetch = orig; }
  const c = await call('/api/account/chesscom', { ccUser: 'anderer' }, r.body.token);
  assert.equal(c.body.user.ccVerified, false, 'neuer Name muss neu bestätigt werden');
});

test('Passwort ändern meldet andere Geräte ab, Löschen entfernt alles', async () => {
  const a = (await reg()).body.token;
  const b = (await call('/api/account/login', { name: 'leif', password: 'geheim123' })).body.token;
  assert.equal((await call('/api/account/password', { password: 'falsch!!', newPassword: 'neuesPW99' }, a)).status, 401);
  assert.equal((await call('/api/account/password', { password: 'geheim123', newPassword: 'neuesPW99' }, a)).status, 200);
  assert.equal((await call('/api/account', undefined, b)).body.user, null);
  await call('/api/sync', { changes: [{ k: 'ls:pieces', v: 'gioco' }] }, a);
  assert.equal((await call('/api/account/delete', { password: 'neuesPW99' }, a)).status, 200);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM data').get().n, 0);
  assert.equal((await call('/api/account/login', { name: 'leif', password: 'neuesPW99' })).status, 401);
});
