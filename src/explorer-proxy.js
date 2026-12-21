// Proxy für Tablebase (immer) und Lichess-Explorer (nur mit Secret LICHESS_TOKEN).
// Ergebnisse liegen im Kanten-Cache: Tablebase-Antworten ändern sich nie, Explorer selten.
const UA = { 'User-Agent': 'Afterchess/1.0 (Schach-Trainings-App)' };

function out(body, status, maxAge, iso) {
  return new Response(body, {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': `public, max-age=${maxAge}`, ...iso },
  });
}

async function cached(target, ctx, iso, maxAge, headers = {}) {
  const cache = caches.default;
  const key = new Request(target);
  let res = await cache.match(key);
  if (!res) {
    const up = await fetch(target, { headers: { ...UA, Accept: 'application/json', ...headers } });
    const body = await up.text();
    res = out(body, up.status, up.ok ? maxAge : 30, {});
    if (up.ok) ctx.waitUntil(cache.put(key, res.clone()));
  }
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(iso)) r.headers.set(k, v);
  return r;
}

export async function handleExplorer(req, env, url, ctx, iso) {
  const p = url.pathname;
  if (p === '/api/tb') {
    const fen = (url.searchParams.get('fen') || '').replace(/_/g, ' ');
    if (!/^[1-8pnbrqkPNBRQK/]+ [wb] [KQkq-]+ [a-h1-8-]+( \d+ \d+)?$/.test(fen)) return out('{"error":"FEN ungültig"}', 400, 0, iso);
    return cached(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`, ctx, iso, 31536000);
  }
  if (p === '/api/explorer/status') return out(JSON.stringify({ ok: !!env.LICHESS_TOKEN }), 200, 300, iso);
  const m = /^\/api\/explorer\/(lichess|masters)$/.exec(p);
  if (m) {
    if (!env.LICHESS_TOKEN) return out('{"error":"Kein Lichess-Token hinterlegt"}', 503, 60, iso);
    const q = new URLSearchParams();
    for (const k of ['fen', 'moves', 'topGames', 'recentGames', 'speeds', 'ratings']) {
      const v = url.searchParams.get(k);
      if (v && v.length < 200) q.set(k, v);
    }
    return cached(`https://explorer.lichess.ovh/${m[1]}?${q}`, ctx, iso, 86400, { Authorization: `Bearer ${env.LICHESS_TOKEN}` });
  }
  return out('{"error":"Unbekannt"}', 404, 0, iso);
}
