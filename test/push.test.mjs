import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, deriveKeys, vapidAuth, generateVapid, b64u, unb64u } from '../src/webpush.js';
import { handlePush, runCron, reminderFor, localTime, newGames, _resetPushSchema } from '../src/push.js';
import { d1 } from './d1-shim.mjs';

const subtle = crypto.subtle;

// Ein „Browser“: Schlüsselpaar + Auth-Geheimnis, entschlüsselt wie der Push-Dienst des Browsers
async function fakeBrowser(endpoint = 'https://push.example.com/abc') {
  const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await subtle.exportKey('raw', kp.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    sub: { endpoint, keys: { p256dh: b64u(pub), auth: b64u(auth) } },
    async decrypt(body) {
      const salt = body.slice(0, 16), idlen = body[20], asPublic = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
      assert.equal(new DataView(body.buffer, body.byteOffset).getUint32(16), 4096);
      const asKey = await subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, kp.privateKey, 256));
      const { cek, nonce } = await deriveKeys({ shared, authSecret: auth, uaPublic: pub, asPublic, salt });
      const key = await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
      const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ct));
      assert.equal(plain.at(-1), 2);
      return new TextDecoder().decode(plain.slice(0, -1));
    },
  };
}

test('Web Push: Verschlüsselung lässt sich vom Browser entschlüsseln', async () => {
  const b = await fakeBrowser();
  const msg = JSON.stringify({ title: 'Hallo', body: 'Schach ♞ äöü' });
  const body = await encrypt(b.sub, msg);
  assert.equal(await b.decrypt(body), msg);
  await assert.rejects(encrypt({ endpoint: 'x', keys: { p256dh: 'AA', auth: 'AA' } }, 'x'));
});

test('VAPID: JWT ist mit dem öffentlichen Schlüssel prüfbar', async () => {
  const v = await generateVapid();
  assert.equal(unb64u(v.publicKey).length, 65);
  const h = await vapidAuth('https://fcm.googleapis.com/fcm/send/xyz', { ...v, subject: 'mailto:a@b.c' }, Date.UTC(2026, 0, 1));
  const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
  assert.ok(m);
  assert.equal(m[4], v.publicKey);
  const claims = JSON.parse(new TextDecoder().decode(unb64u(m[2])));
  assert.equal(claims.aud, 'https://fcm.googleapis.com');
  assert.equal(claims.exp, Date.UTC(2026, 0, 1) / 1000 + 12 * 3600);
  const pk = await subtle.importKey('raw', unb64u(v.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pk, unb64u(m[3]), new TextEncoder().encode(`${m[1]}.${m[2]}`)));
});

test('Ortszeit und Erinnerung', () => {
  const now = Date.UTC(2026, 11, 21, 18, 10); // 19:10 in Berlin
  assert.deepEqual(localTime('Europe/Berlin', now), { day: '2026-12-21', hour: 19 });
  const row = { tz: 'Europe/Berlin', hour: 19, streak: 4, goal_day: null, sent_day: null };
  assert.match(reminderFor(row, now).msg.title, /4 Tage Serie in Gefahr/);
  assert.equal(reminderFor({ ...row, goal_day: '2026-12-21' }, now), null);
  assert.equal(reminderFor({ ...row, sent_day: '2026-12-21' }, now), null);
  assert.equal(reminderFor({ ...row, hour: 20 }, now), null);
  assert.match(reminderFor({ ...row, streak: 0 }, now).msg.title, /Training/);
});

async function env() {
  _resetPushSchema();
  const v = await generateVapid();
  return { DB: d1(), VAPID_PUBLIC: v.publicKey, VAPID_PRIVATE: v.privateKey };
}
const call = (e, path, body) => handlePush(new Request('https://x.dev/api/push' + path, body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }), e, new URL('https://x.dev/api/push' + path));

test('Push-Endpunkte: aus ohne Schlüssel, Abo anlegen, ändern, abmelden', async () => {
  assert.equal((await call({}, '/key')).status, 503);
  const e = await env();
  assert.equal((await (await call(e, '/key')).json()).publicKey, e.VAPID_PUBLIC);
  const b = await fakeBrowser();
  assert.equal((await call(e, '/subscribe', { sub: { endpoint: 'http://unsicher', keys: b.sub.keys } })).status, 400);
  assert.equal((await call(e, '/subscribe', { sub: b.sub, tz: 'Europe/Berlin', hour: 18, ccUser: 'Hikaru', games: true, streak: 2 })).status, 200);
  let row = await e.DB.prepare('SELECT * FROM push_subs').first();
  assert.equal(row.hour, 18); assert.equal(row.cc_user, 'hikaru'); assert.equal(row.streak, 2);
  // Falsches Geheimnis
  assert.equal((await call(e, '/update', { endpoint: b.sub.endpoint, auth: 'falsch', hour: 7 })).status, 404);
  assert.equal((await call(e, '/update', { endpoint: b.sub.endpoint, auth: b.sub.keys.auth, hour: 7, tz: 'Nirgendwo/Stadt', goalDay: '2026-12-21' })).status, 200);
  row = await e.DB.prepare('SELECT * FROM push_subs').first();
  assert.equal(row.hour, 7); assert.equal(row.tz, 'Europe/Berlin'); assert.equal(row.goal_day, '2026-12-21');
  assert.equal((await call(e, '/unsubscribe', { endpoint: b.sub.endpoint, auth: b.sub.keys.auth })).status, 200);
  assert.equal(await e.DB.prepare('SELECT * FROM push_subs').first(), null);
});

test('Cron: Erinnerung einmal am Tag, neue Partien, ungültige Abos entfernen', async () => {
  const e = await env();
  const b1 = await fakeBrowser('https://push.example.com/1'), b2 = await fakeBrowser('https://push.example.com/2');
  await call(e, '/subscribe', { sub: b1.sub, tz: 'Europe/Berlin', hour: 19, ccUser: 'leif', games: true, streak: 3 });
  await call(e, '/subscribe', { sub: b2.sub, tz: 'Europe/Berlin', hour: 19, games: false });
  const sent = [];
  const send = async (sub, msg) => { sent.push({ ep: sub.endpoint, msg }); return sub.endpoint.endsWith('/2') ? 410 : 201; };
  let end = 1766300000;
  const fetcher = async u => ({ ok: true, json: async () => (u.endsWith('/archives') ? { archives: ['https://api.chess.com/pub/player/leif/games/2026/12'] } : { games: [{ end_time: end - 100 }, { end_time: end }] }) });
  const now = Date.UTC(2026, 11, 21, 18, 5);
  const r1 = await runCron(e, now, { send, fetcher });
  assert.equal(r1.reminders, 1); assert.equal(r1.removed, 1);
  assert.equal(r1.games, 0); // erster Lauf setzt nur den Stand
  assert.equal(sent.filter(s => s.msg.tag === 'goal').length, 2);
  // Gleicher Tag: keine zweite Erinnerung; neue Partie wird gemeldet
  end += 500;
  const r2 = await runCron(e, now + 60000, { send, fetcher });
  assert.equal(r2.reminders, 0); assert.equal(r2.games, 1);
  assert.match(sent.at(-1).msg.title, /2 neue Partien/);
  assert.deepEqual(await newGames('x', end, fetcher), { n: 0, latest: end });
  assert.deepEqual(await runCron({}, now), { skipped: true });
});
