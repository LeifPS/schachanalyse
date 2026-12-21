// Cloudflare Worker: liefert statische Dateien, setzt die nötigen Header für
// Multi-Thread-Stockfish (SharedArrayBuffer), setzt den großen Stockfish aus
// Teilen zusammen, leitet chess.com-API-Anfragen weiter und verwaltet Konten
// samt Geräte-Abgleich (src/accounts.js).
import manifest from './engine-manifest.js';
import { DurableObject } from 'cloudflare:workers';
import { handleAccount } from './accounts.js';
import { handleExplorer } from './explorer-proxy.js';
import { handlePush, runCron } from './push.js';

const ISO = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/engine/stockfish-19.wasm') return engine(req, env, url);
    if (url.pathname.startsWith('/api/avatar/')) return avatar(url, ctx);
    if (url.pathname.startsWith('/api/cc/')) return chesscom(req, url, ctx);
    if (url.pathname === '/api/tb' || url.pathname.startsWith('/api/explorer/')) return handleExplorer(req, env, url, ctx, ISO);
    if (url.pathname === '/api/explain') return explain(req, env);
    if (url.pathname === '/api/explain/status') return status(env);
    if (url.pathname === '/api/account' || url.pathname.startsWith('/api/account/') || url.pathname === '/api/sync') return handleAccount(req, env, url);
    if (url.pathname.startsWith('/api/push/')) return handlePush(req, env, url);
    return env.ASSETS.fetch(req);
  },
  // Stündlich (Cron in wrangler.jsonc): Push-Erinnerungen und neue chess.com-Partien
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runCron(env, event.scheduledTime || Date.now()).catch(e => console.log('push cron', e?.message)));
  },
};

// Die ~99 MB große Engine liegt in Stücken (< 25 MiB) und wird hier als ein
// einziger Datenstrom ausgeliefert – mit Content-Length für den Fortschrittsbalken.
async function engine(req, env, url) {
  const { readable, writable } = new FixedLengthStream(manifest.total);
  const pump = (async () => {
    for (const p of manifest.parts) {
      const r = await env.ASSETS.fetch(new Request(`${url.origin}/engine/full/${p.name}`));
      if (!r.ok) throw new Error('Teil fehlt: ' + p.name);
      await r.body.pipeTo(writable, { preventClose: true });
    }
    await writable.close();
  })();
  pump.catch(e => writable.abort(e));
  return new Response(readable, {
    headers: {
      'Content-Type': 'application/wasm',
      'Content-Length': String(manifest.total),
      'Cache-Control': 'public, max-age=31536000, immutable',
      ...ISO,
    },
  });
}

// chess.com Published-Data API (nur lesen). Kurz zwischengespeichert.
async function chesscom(req, url, ctx) {
  const rest = url.pathname.slice('/api/cc/'.length);
  if (!/^[A-Za-z0-9_\-/]+$/.test(rest)) return json({ error: 'Ungültige Anfrage' }, 400);
  const target = `https://api.chess.com/pub/${rest}`;
  const cache = caches.default;
  const key = new Request(target);
  let res = await cache.match(key);
  if (!res) {
    const up = await fetch(target, {
      headers: { 'User-Agent': 'Afterchess/1.0 (leifps.de; contact: leifps@icloud.com)', Accept: 'application/json' },
    });
    const body = await up.text();
    res = new Response(body, {
      status: up.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${up.ok ? 300 : 30}` },
    });
    if (up.ok) ctx.waitUntil(cache.put(key, res.clone()));
  }
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(ISO)) out.headers.set(k, v);
  return out;
}

// Profilbild eines chess.com-Spielers über die eigene Seite ausliefern (wegen COEP
// dürfen fremde Bilder nicht direkt geladen werden). Einen Tag zwischengespeichert.
const NO_AVATAR = 'https://www.chess.com/bundles/web/images/noavatar_l.84a92436.gif';

async function avatar(url, ctx) {
  const name = url.pathname.slice('/api/avatar/'.length).toLowerCase();
  if (!/^[a-z0-9_-]{1,40}$/.test(name)) return new Response('Ungültig', { status: 400 });
  const cache = caches.default;
  const key = new Request(`https://avatar.cache/v2/${name}`);
  let res = await cache.match(key);
  if (!res) {
    const ua = { 'User-Agent': 'Afterchess/1.0 (leifps.de; contact: leifps@icloud.com)' };
    const prof = await fetch(`https://api.chess.com/pub/player/${name}`, { headers: { ...ua, Accept: 'application/json' } });
    if (!prof.ok && prof.status !== 404) return new Response('chess.com nicht erreichbar', { status: 503, headers: { 'Cache-Control': 'no-store', ...ISO } });
    const src = prof.ok ? (await prof.json()).avatar : null;
    let ok = false;
    if (src && /^https:\/\/images\.chesscomfiles\.com\//.test(src)) {
      const img = await fetch(src, { headers: ua });
      if (img.ok && (img.headers.get('Content-Type') || '').startsWith('image/')) {
        res = new Response(await img.arrayBuffer(), { headers: { 'Content-Type': img.headers.get('Content-Type'), 'Cache-Control': 'public, max-age=86400' } });
        ok = true;
      }
    }
    // Ohne Bild: das Standard-Profilbild von chess.com
    if (!ok) {
      const def = await fetch(NO_AVATAR, { headers: ua });
      if (!def.ok) return new Response('Kein Bild', { status: 404, headers: { 'Cache-Control': 'no-store', ...ISO } });
      res = new Response(await def.arrayBuffer(), { headers: { 'Content-Type': def.headers.get('Content-Type') || 'image/gif', 'Cache-Control': 'public, max-age=86400' } });
    }
    ctx.waitUntil(cache.put(key, res.clone()));
  }
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(ISO)) out.headers.set(k, v);
  return out;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...ISO } });
}

// ---------- Erklärungen mit Claude Haiku und Kostenbremse ----------
// Der API-Schlüssel liegt als Secret API_KEY im Worker. Eine Durable Object zählt
// die geschätzten Kosten mit und lehnt Anfragen ab, sobald das Budget aufgebraucht ist.
const MODEL = 'claude-haiku-5-5';
const PRICE_IN = 0.10 / 1e6, PRICE_OUT = 0.50 / 1e6; // Dollar je Token (Haiku 5.5, Stand Dez 2026)
const MAX_OUT = 300;
const RESERVE = 0.0005; // Höchstkosten einer Anfrage, wird vorab reserviert
const budget = env => { const v = parseFloat(env.BUDGET_USD); return v > 0 ? v : 0.05; };

const SYSTEM = `Du bist ein freundlicher Schachtrainer und erklärst einem Spieler, warum sein Zug ein Fehler war.
Regeln:
- Nutze NUR die Fakten aus der Nachricht. Erfinde keine Züge, Figuren oder Felder.
- Nenne nur Züge, die in den Fakten stehen, genau in der dortigen Schreibweise (z. B. Nf3, Qh5).
- Erkläre die Idee dahinter, nicht die Zahlen: Was hat der Zug übersehen, und warum ist der bessere Zug besser?
- 2 bis 3 kurze Sätze, auf Deutsch, in der Du-Form, ohne Markdown und ohne Bewertungszahlen.`;

export class CostBrake extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS cost (id INTEGER PRIMARY KEY CHECK (id = 1), usd REAL NOT NULL, calls INTEGER NOT NULL)');
    this.sql.exec('INSERT OR IGNORE INTO cost (id, usd, calls) VALUES (1, 0, 0)');
  }
  state() { return this.sql.exec('SELECT usd, calls FROM cost WHERE id = 1').one(); }
  // Reserviert die Höchstkosten; false, wenn das Budget nicht mehr reicht
  reserve(limit) {
    const { usd } = this.state();
    if (usd + RESERVE > limit) return false;
    this.sql.exec('UPDATE cost SET usd = usd + ?, calls = calls + 1 WHERE id = 1', RESERVE);
    return true;
  }
  // Reservierung durch die echten Kosten ersetzen
  settle(actual) { this.sql.exec('UPDATE cost SET usd = MAX(0, usd - ? + ?) WHERE id = 1', RESERVE, actual); }
  info() { return this.state(); }
}

const brake = env => env.BRAKE.getByName('global');
const view = (usd, calls, limit) => ({ spent: usd, calls, limit, left: Math.max(0, limit - usd) });

async function status(env) {
  const { usd, calls } = await brake(env).info();
  return json(view(usd, calls, budget(env)));
}

async function explain(req, env) {
  if (req.method !== 'POST') return json({ error: 'Nur POST' }, 405);
  // Nur von der eigenen Seite aus
  const site = req.headers.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin') return json({ error: 'Nicht erlaubt' }, 403);
  if (!env.API_KEY) return json({ error: 'kein_schluessel', message: 'Das Secret API_KEY fehlt im Worker.' }, 503);
  let facts;
  try { facts = (await req.json()).facts; } catch { return json({ error: 'Ungültige Anfrage' }, 400); }
  if (typeof facts !== 'string' || facts.length < 20 || facts.length > 2500) return json({ error: 'Ungültige Fakten' }, 400);
  const limit = budget(env);
  const b = brake(env);
  if (!(await b.reserve(limit))) {
    const { usd, calls } = await b.info();
    return json({ error: 'budget', message: 'Das Haiku-Budget ist aufgebraucht.', ...view(usd, calls, limit) }, 402);
  }
  let cost = 0;
  try {
    const up = await fetch(`${env.ANTHROPIC_URL || 'https://api.anthropic.com'}/v1/messages`, {
      method: 'POST',
      headers: { 'x-api-key': env.API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: MAX_OUT, system: SYSTEM, messages: [{ role: 'user', content: facts }] }),
    });
    const data = await up.json().catch(() => null);
    if (!up.ok || !data) {
      await b.settle(0);
      return json({ error: 'api', message: data?.error?.message || `Anthropic antwortete mit ${up.status}` }, 502);
    }
    cost = (data.usage?.input_tokens || 0) * PRICE_IN + (data.usage?.output_tokens || 0) * PRICE_OUT;
    await b.settle(cost);
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join(' ').trim();
    const { usd, calls } = await b.info();
    return json({ text, cost, ...view(usd, calls, limit) });
  } catch (e) {
    await b.settle(0);
    return json({ error: 'api', message: String(e.message || e) }, 502);
  }
}
