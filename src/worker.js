// Cloudflare Worker: liefert statische Dateien, setzt die nötigen Header für
// Multi-Thread-Stockfish (SharedArrayBuffer), setzt den großen Stockfish aus
// Teilen zusammen und leitet chess.com-API-Anfragen weiter.
import manifest from './engine-manifest.js';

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
    return env.ASSETS.fetch(req);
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
      headers: { 'User-Agent': 'Schachanalyse/1.0 (leifps.de; contact: leifps@icloud.com)', Accept: 'application/json' },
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
    const ua = { 'User-Agent': 'Schachanalyse/1.0 (leifps.de; contact: leifps@icloud.com)' };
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
