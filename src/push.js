// Push-Erinnerungen (Web Push). Braucht D1 (Binding „DB“) und VAPID-Schlüssel
// (VAPID_PUBLIC als Variable, VAPID_PRIVATE als Secret). Ohne beides antworten
// die Endpunkte mit 503 und die App blendet die Einstellung aus.
//
//   GET  /api/push/key                                 → { publicKey }
//   POST /api/push/subscribe   { sub, tz, hour, ccUser, games, streak, goalDay }
//   POST /api/push/update      { endpoint, auth, …Felder wie oben }
//   POST /api/push/unsubscribe { endpoint, auth }
//   POST /api/push/test        { endpoint, auth }      → schickt eine Probe-Nachricht
//
// Der stündliche Cron (scheduled) schickt die Tages-Erinnerung zur gewählten Stunde,
// wenn das Tagesziel noch offen ist, und meldet neue chess.com-Partien.
import { sendPush } from './webpush.js';

const HEADERS = {
  'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Cross-Origin-Resource-Policy': 'same-origin',
};
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: HEADERS });
const UA = 'Afterchess/1.0 (push reminders)';
const MAX_SUBS = 100000;
const CC_RE = /^[A-Za-z0-9_-]{2,40}$/;

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS push_subs (
    id TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL,
    tz TEXT NOT NULL DEFAULT 'Europe/Berlin', hour INTEGER NOT NULL DEFAULT 19,
    cc_user TEXT, games INTEGER NOT NULL DEFAULT 1, streak INTEGER NOT NULL DEFAULT 0,
    goal_day TEXT, sent_day TEXT, last_game INTEGER NOT NULL DEFAULT 0, checked INTEGER NOT NULL DEFAULT 0,
    fails INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL
  )`,
  'CREATE INDEX IF NOT EXISTS push_checked ON push_subs(games, checked)',
];
let ready = null;
const ensure = db => (ready ||= db.batch(SCHEMA.map(s => db.prepare(s))).catch(e => { ready = null; throw e; }));
export const _resetPushSchema = () => { ready = null; };

const vapidOf = env => (env.VAPID_PUBLIC && env.VAPID_PRIVATE ? { publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: env.VAPID_SUBJECT } : null);
export const pushEnabled = env => !!(env.DB && vapidOf(env));

async function idOf(endpoint) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint));
  return [...new Uint8Array(h)].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
}
export function validTz(tz) { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }
function validEndpoint(e) {
  try { const u = new URL(e); return u.protocol === 'https:' && e.length < 1000 && !/^(localhost|127\.|10\.|192\.168\.)/.test(u.hostname); } catch { return false; }
}
function fields(b) {
  const o = {};
  if (typeof b.tz === 'string' && validTz(b.tz)) o.tz = b.tz;
  if (Number.isInteger(b.hour) && b.hour >= 0 && b.hour <= 23) o.hour = b.hour;
  if (b.ccUser === null || b.ccUser === '') o.cc_user = null;
  else if (typeof b.ccUser === 'string' && CC_RE.test(b.ccUser)) o.cc_user = b.ccUser.toLowerCase();
  if (typeof b.games === 'boolean') o.games = b.games ? 1 : 0;
  if (Number.isInteger(b.streak) && b.streak >= 0 && b.streak < 100000) o.streak = b.streak;
  if (typeof b.goalDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.goalDay)) o.goal_day = b.goalDay;
  return o;
}

export async function handlePush(req, env, url) {
  if (!pushEnabled(env)) return json({ error: 'push_aus', message: 'Push ist auf dem Server nicht eingerichtet.' }, 503);
  const path = url.pathname.slice('/api/push'.length);
  if (req.method === 'GET' && path === '/key') return json({ publicKey: env.VAPID_PUBLIC });
  if (req.method !== 'POST') return json({ error: 'methode' }, 405);
  let b;
  try { const t = await req.text(); if (t.length > 8000) return json({ error: 'zu_gross' }, 413); b = t ? JSON.parse(t) : {}; } catch { return json({ error: 'ungueltig' }, 400); }
  const db = env.DB;
  await ensure(db);

  if (path === '/subscribe') {
    const s = b.sub;
    if (!s || !validEndpoint(s.endpoint) || typeof s.keys?.p256dh !== 'string' || typeof s.keys?.auth !== 'string' || s.keys.p256dh.length > 120 || s.keys.auth.length > 40) return json({ error: 'abo' }, 400);
    const id = await idOf(s.endpoint);
    const n = await db.prepare('SELECT COUNT(*) AS n FROM push_subs').first();
    const exists = await db.prepare('SELECT id FROM push_subs WHERE id = ?').bind(id).first();
    if (!exists && n?.n >= MAX_SUBS) return json({ error: 'voll' }, 503);
    const f = { tz: 'Europe/Berlin', hour: 19, cc_user: null, games: 1, streak: 0, goal_day: null, ...fields(b) };
    await db.prepare(`INSERT INTO push_subs (id, endpoint, p256dh, auth, tz, hour, cc_user, games, streak, goal_day, created) VALUES (?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, tz = excluded.tz, hour = excluded.hour, cc_user = excluded.cc_user, games = excluded.games, streak = excluded.streak, goal_day = excluded.goal_day, fails = 0`)
      .bind(id, s.endpoint, s.keys.p256dh, s.keys.auth, f.tz, f.hour, f.cc_user, f.games, f.streak, f.goal_day, Date.now()).run();
    return json({ ok: true });
  }

  // Alle weiteren Aufrufe: Abo über endpoint + auth nachweisen
  if (!validEndpoint(b.endpoint) || typeof b.auth !== 'string') return json({ error: 'abo' }, 400);
  const id = await idOf(b.endpoint);
  const row = await db.prepare('SELECT * FROM push_subs WHERE id = ?').bind(id).first();
  if (!row || row.auth !== b.auth) return json({ error: 'unbekannt' }, 404);

  if (path === '/unsubscribe') { await db.prepare('DELETE FROM push_subs WHERE id = ?').bind(id).run(); return json({ ok: true }); }
  if (path === '/update') {
    const f = fields(b);
    const keys = Object.keys(f);
    if (keys.length) await db.prepare(`UPDATE push_subs SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`).bind(...keys.map(k => f[k]), id).run();
    return json({ ok: true });
  }
  if (path === '/test') {
    const st = await sendPush(subOf(row), { title: 'Afterchess', body: 'So sehen deine Erinnerungen aus.', url: '/#/erfolge', tag: 'test' }, vapidOf(env)).catch(() => 0);
    return json({ ok: st >= 200 && st < 300, status: st });
  }
  return json({ error: 'pfad' }, 404);
}

const subOf = r => ({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } });

/** Ortszeit eines Abos: { day: 'YYYY-MM-DD', hour } */
export function localTime(tz, now = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}

/** Tages-Erinnerung fällig? Gibt die Nachricht oder null zurück. */
export function reminderFor(row, now = Date.now()) {
  const t = localTime(row.tz, now);
  if (t.hour !== row.hour || row.goal_day === t.day || row.sent_day === t.day) return null;
  const s = row.streak || 0;
  return {
    day: t.day,
    msg: s > 0
      ? { title: `${s} ${s === 1 ? 'Tag' : 'Tage'} Serie in Gefahr`, body: 'Dein Tagesziel ist noch offen. Ein paar Aufgaben, und die Serie lebt weiter.', url: '/#/heute', tag: 'goal' }
      : { title: 'Zeit fürs Training', body: 'Ein paar Minuten reichen für dein Tagesziel. Dein Plan für heute wartet.', url: '/#/heute', tag: 'goal' },
  };
}

/** Neue Partien seit `since` (Sekunden) aus dem letzten Monatsarchiv */
export async function newGames(user, since, fetcher = fetch) {
  const r = await fetcher(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`, { headers: { 'User-Agent': UA } });
  if (!r.ok) return null;
  const list = (await r.json()).archives || [];
  const last = list.at(-1);
  if (!last) return { n: 0, latest: since };
  const g = await fetcher(last, { headers: { 'User-Agent': UA } });
  if (!g.ok) return null;
  const games = (await g.json()).games || [];
  const ends = games.map(x => x.end_time || 0);
  const latest = Math.max(since, ...ends);
  return { n: since ? ends.filter(e => e > since).length : 0, latest };
}

export async function runCron(env, now = Date.now(), { fetcher = fetch, send = sendPush } = {}) {
  if (!pushEnabled(env)) return { skipped: true };
  const db = env.DB;
  await ensure(db);
  const vapid = vapidOf(env);
  const out = { reminders: 0, games: 0, removed: 0 };
  const push = async (row, msg) => {
    const st = await send(subOf(row), msg, vapid, { topic: msg.tag }).catch(() => 0);
    if (st === 404 || st === 410) { await db.prepare('DELETE FROM push_subs WHERE id = ?').bind(row.id).run(); out.removed++; return false; }
    if (!(st >= 200 && st < 300)) { await db.prepare('UPDATE push_subs SET fails = fails + 1 WHERE id = ?').bind(row.id).run(); return false; }
    return true;
  };
  // 1) Tages-Erinnerungen: nur Abos, deren gewählte Stunde jetzt irgendwo sein kann
  const { results = [] } = await db.prepare('SELECT * FROM push_subs WHERE fails < 20').all();
  for (const row of results) {
    const r = reminderFor(row, now);
    if (!r) continue;
    await db.prepare('UPDATE push_subs SET sent_day = ? WHERE id = ?').bind(r.day, row.id).run();
    if (await push(row, r.msg)) out.reminders++;
  }
  // 2) Neue chess.com-Partien (höchstens 40 Konten je Lauf, älteste Prüfung zuerst)
  const due = (await db.prepare('SELECT * FROM push_subs WHERE games = 1 AND cc_user IS NOT NULL AND fails < 20 ORDER BY checked LIMIT 40').all()).results || [];
  for (const row of due) {
    const t = localTime(row.tz, now);
    let res = null;
    try { res = await newGames(row.cc_user, row.last_game || 0, fetcher); } catch {}
    await db.prepare('UPDATE push_subs SET checked = ?, last_game = ? WHERE id = ?').bind(now, res?.latest ?? row.last_game, row.id).run();
    if (!res?.n || t.hour < 8 || t.hour >= 22) continue;
    if (await push(row, { title: `${res.n} neue ${res.n === 1 ? 'Partie' : 'Partien'} auf chess.com`, body: 'Jetzt analysieren und aus deinen Fehlern Training machen.', url: '/#/start', tag: 'games' })) out.games++;
  }
  return out;
}
