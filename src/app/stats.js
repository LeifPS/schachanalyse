// Spieler-Statistiken über viele chess.com-Partien
import { Chess } from 'chess.js';
import * as cc from './chesscom.js';
import { gameFromPgn, analyzeGame, review, fens } from './game.js';
import { ORDER, CLASSES } from './classify.js';
import { badge, esc, $, $$, avatar, flag } from './ui.js';
import { lsGet, lsSet, idbSet, findAnalysis } from './store.js';
import { tagGame, saveGameTags } from './tags.js';

const TC = [['all', 'Alle'], ['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Schnellschach'], ['daily', 'Täglich']];
const COUNTS = [10, 25, 50, 100];
const SDEPTH = [[12, 'Schnell'], [16, 'Standard'], [20, 'Gründlich']];

export function initStats(api) {
  const st = {
    user: lsGet('statsUser', lsGet('ccUser', '')), tc: lsGet('statsTc', 'all'), n: lsGet('statsN', 25), depth: lsGet('statsDepth', 12),
    games: null, prof: null, pstats: null, results: new Map(), running: false, cancel: false, err: '', loading: false, prog: '',
  };
  const root = $('#stats');

  function shell() {
    root.innerHTML = `
      <div class="shead">
        <div><h1>Spieler-Statistik</h1><p class="muted">Partien eines chess.com-Spielers auswerten: Ergebnisse, Eröffnungen und mit Stockfish Genauigkeit, Spielstärke und Fehler.</p></div>
        <form class="sform card" id="sForm">
          <input id="sUser" placeholder="chess.com-Benutzername" value="${esc(st.user)}" autocomplete="off" autocapitalize="off" spellcheck="false" required>
          <div class="chips" id="sTc">${TC.map(([k, l]) => `<button type="button" class="chip${st.tc === k ? ' on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
          <div class="chips" id="sN">${COUNTS.map(k => `<button type="button" class="chip${st.n === k ? ' on' : ''}" data-k="${k}">${k} Partien</button>`).join('')}</div>
          <button class="btn primary" type="submit">Laden</button>
        </form>
      </div>
      <div id="sBody"></div>`;
    $('#sForm').onsubmit = e => { e.preventDefault(); load($('#sUser').value.trim()); };
    $$('#sTc .chip').forEach(b => b.onclick = () => { st.tc = b.dataset.k; lsSet('statsTc', st.tc); shell(); if (st.allGames) { filter(); body(); } });
    $$('#sN .chip').forEach(b => b.onclick = () => { st.n = +b.dataset.k; lsSet('statsN', st.n); shell(); if (st.user && st.allGames) load(st.user); });
    body();
  }

  async function load(user) {
    if (!user) return;
    st.cancel = true;
    st.user = user; lsSet('statsUser', user);
    st.loading = true; st.err = ''; st.allGames = null; st.games = null; st.prof = null; st.pstats = null;
    body();
    try {
      const [prof, pstats, games] = await Promise.all([
        cc.profile(user), cc.playerStats(user).catch(() => null), cc.recentGames(user, Math.max(st.n, 30) * (st.tc === 'all' ? 1 : 3)),
      ]);
      st.prof = prof; st.pstats = pstats; st.allGames = games;
      filter();
      // Bereits analysierte Partien aus dem Speicher holen
      for (const g of st.games) {
        if (st.results.has(g.key)) continue;
        const ev = await findAnalysis(g.key);
        if (ev?.evals) computeResult(g, ev.evals);
      }
    } catch (e) {
      st.err = e.message === 'Nicht gefunden' ? `Den Spieler „${user}“ gibt es auf chess.com nicht.` : e.message;
    }
    st.loading = false;
    body();
  }

  function filter() {
    const kind = api.settings().kind;
    st.games = st.allGames.filter(g => st.tc === 'all' || g.time_class === st.tc).slice(0, st.n).map(g => {
      const id = 'cc-' + (g.url || '').split('/').pop();
      return Object.assign(g, { key: id, cacheKey: `${id}|${kind}|${st.depth}`, res: cc.resultFor(g, st.user), meWhite: g.white.username.toLowerCase() === st.user.toLowerCase() });
    });
  }

  function computeResult(g, evals) {
    try {
      const game = gameFromPgn(g.pgn, { id: g.key, user: st.user });
      const rv = review(game, evals, api.openings());
      if (!rv.summary) return;
      const me = g.meWhite ? 'w' : 'b';
      if (rv.classes) { const side = g.meWhite ? 'white' : 'black'; saveGameTags(game, rv, tagGame(game, evals, rv, side), side); }
      st.results.set(g.key, { s: rv.summary[me], opp: rv.summary[me === 'w' ? 'b' : 'w'], opening: rv.opening, classes: rv.classes, plies: game.plies, me });
    } catch {}
  }

  async function analyzeAll() {
    if (st.running) { st.cancel = true; return; }
    st.running = true; st.cancel = false; st.prog = 'Engine wird geladen …';
    body();
    const eng = await api.getEngine((p, phase) => { st.prog = phase === 'download' ? `Engine wird einmalig heruntergeladen … ${Math.round(p * 100)} %` : 'Engine wird gestartet …'; progress(); });
    const todo = st.games.filter(g => !st.results.has(g.key));
    let k = 0;
    for (const g of todo) {
      if (st.cancel) break;
      k++;
      let game;
      try { game = gameFromPgn(g.pgn, { id: g.key }); } catch { continue; }
      const evals = [];
      eng.newGame();
      const ok = await analyzeGame(eng, game, evals, {
        depth: st.depth, cancelled: () => st.cancel,
        onStep: (i, done, all) => { st.prog = `Partie ${k} von ${todo.length} · Stellung ${done}/${all}`; progress(done / all, k - 1, todo.length); },
      });
      if (!ok) break;
      await idbSet(g.cacheKey, { evals, ts: Date.now() });
      computeResult(g, evals);
      body(true);
    }
    st.running = false;
    body();
  }

  function progress(frac = 0, done = 0, all = 1) {
    const t = $('#sProgText'), f = $('#sProgFill');
    if (t) t.textContent = st.prog;
    if (f) f.style.width = ((done + frac) / all * 100).toFixed(1) + '%';
  }

  // ---------- Darstellung ----------
  function body(keepScroll) {
    const el = $('#sBody');
    if (!el) return;
    if (st.loading) { el.innerHTML = '<div class="sumwait"><div class="spinner"></div><p>Lade Partien von chess.com …</p></div>'; return; }
    if (st.err) { el.innerHTML = `<p class="error pad">${esc(st.err)}</p>`; return; }
    if (!st.games) { el.innerHTML = '<p class="muted pad">Gib einen Benutzernamen ein, um loszulegen.</p>'; return; }
    const G = st.games;
    if (!G.length) { el.innerHTML = '<p class="muted pad">Keine passenden Partien gefunden.</p>'; return; }
    const R = G.map(g => st.results.get(g.key)).filter(Boolean);
    const p = st.prof;
    const win = G.filter(g => g.res === 'win').length, draw = G.filter(g => g.res === 'draw').length, loss = G.length - win - draw;
    const myRating = g => (g.meWhite ? g.white : g.black).rating;
    const ratings = [...G].reverse().map(myRating);
    const est = [...G].reverse().map(g => st.results.get(g.key)?.s.elo ?? null);
    const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const accAvg = avg(R.map(r => r.s.acc).filter(v => v != null));
    const eloAvg = avg(R.map(r => r.s.elo).filter(v => v != null));
    const oppAcc = avg(R.map(r => r.opp.acc).filter(v => v != null));
    const totals = Object.fromEntries(ORDER.map(k => [k, 0]));
    let moves = 0;
    for (const r of R) { for (const k of ORDER) totals[k] += r.s.counts[k]; moves += r.s.moves; }
    const phases = ['open', 'mid', 'end'].map(k => avg(R.map(r => r.s.phase[k]?.acc).filter(v => v != null)));
    const ratingNow = st.pstats && (st.tc === 'all' ? null : st.pstats['chess_' + st.tc]?.last?.rating);
    // Eröffnungen
    const ops = new Map();
    for (const g of G) {
      const name = openingOf(g);
      const o = ops.get(name) || { name, n: 0, w: 0, d: 0, acc: [] };
      o.n++; if (g.res === 'win') o.w++; else if (g.res === 'draw') o.d++;
      const r = st.results.get(g.key); if (r?.s.acc != null) o.acc.push(r.s.acc);
      ops.set(name, o);
    }
    const opList = [...ops.values()].sort((a, b) => b.n - a.n).slice(0, 10);
    const todo = G.length - R.length;

    el.innerHTML = `
      <div class="sgrid">
        <div class="card sprofile">
          <div class="sav">${esc((p?.username || st.user)[0].toUpperCase())}<img src="/api/avatar/${encodeURIComponent((p?.username || st.user).toLowerCase())}?v=2" alt="" onerror="this.remove()"></div>
          <div><div class="sname">${p?.title ? `<span class="title">${esc(p.title)}</span>` : ''}${esc(p?.username || st.user)}${flag(cc.countryOf(p))}</div>
          <div class="muted small">${p?.name ? esc(p.name) + ' · ' : ''}${G.length} Partien${st.tc !== 'all' ? ' · ' + TC.find(t => t[0] === st.tc)[1] : ''}</div></div>
          <div class="sratings">${['rapid', 'blitz', 'bullet', 'daily'].map(k => st.pstats?.['chess_' + k]?.last ? `<span><b>${st.pstats['chess_' + k].last.rating}</b><i>${TC.find(t => t[0] === k)[1]}</i></span>` : '').join('')}</div>
        </div>
        <div class="card kpi"><span class="klabel">Bilanz</span><span class="kval">${win}<small> S</small> ${draw}<small> R</small> ${loss}<small> N</small></span>
          <div class="wdl"><i class="w" style="width:${win / G.length * 100}%"></i><i class="d" style="width:${draw / G.length * 100}%"></i><i class="l" style="width:${loss / G.length * 100}%"></i></div></div>
        <div class="card kpi"><span class="klabel">Ø Genauigkeit</span><span class="kval">${accAvg != null ? accAvg.toFixed(1) : '–'}</span><span class="muted small">${oppAcc != null ? `Gegner: ${oppAcc.toFixed(1)}` : 'nach der Analyse'}</span></div>
        <div class="card kpi"><span class="klabel">Ø Spielstärke</span><span class="kval">${eloAvg != null ? Math.round(eloAvg / 10) * 10 : '–'}</span><span class="muted small">${ratingNow ? `Wertung: ${ratingNow}` : 'geschätzt aus den Zügen'}</span></div>
      </div>

      <div class="card sanalyze">
        ${st.running ? `<div class="progress"><div class="pbar"><i id="sProgFill"></i></div><span id="sProgText">${esc(st.prog || 'Startet …')}</span></div>`
          : todo ? `<p>${R.length ? `${R.length} von ${G.length} Partien analysiert.` : 'Noch keine Partie mit Stockfish analysiert.'} Für Genauigkeit, Spielstärke und Fehlerarten alle analysieren:</p>` : `<p>Alle ${G.length} Partien sind analysiert.</p>`}
        <div class="row">
          ${todo || st.running ? `<button class="btn ${st.running ? 'ghost' : 'primary'}" id="sGo">${st.running ? 'Anhalten' : `${todo} Partien analysieren`}</button>` : ''}
          <div class="chips" id="sDepth">${SDEPTH.map(([d, l]) => `<button type="button" class="chip${st.depth === d ? ' on' : ''}" data-d="${d}" ${st.running ? 'disabled' : ''}>${l} · Tiefe ${d}</button>`).join('')}</div>
        </div>
      </div>

      <div class="card chartcard"><div class="chead"><h3>Wertung und geschätzte Spielstärke</h3><span class="legend2"><i class="l1"></i>chess.com-Wertung <i class="l2"></i>Spielstärke je Partie</span></div><div class="chartbox" id="sChart"><svg></svg></div></div>

      <div class="sgrid2">
        <div class="card"><h3>Zugbewertungen</h3>
          ${R.length ? `<div class="dist">${ORDER.filter(k => k !== 'book').map(k => { const per = moves ? totals[k] / moves * 100 : 0; return `<div class="drow">${badge(k)}<span class="dname">${CLASSES[k].name}</span><span class="dbar"><i class="bd-${k}" style="width:${Math.min(100, per * 2)}%"></i></span><span class="dval">${per.toFixed(1)} %</span></div>`; }).join('')}</div>
          <p class="muted small">Anteil an allen ${moves} eigenen Zügen. Ø Patzer je Partie: ${(totals.F / R.length).toFixed(1)}</p>` : '<p class="muted">Erscheint nach der Analyse.</p>'}
        </div>
        <div class="card"><h3>Genauigkeit nach Phase</h3>
          ${R.length ? `<div class="phases3">${[['Eröffnung', 0], ['Mittelspiel', 1], ['Endspiel', 2]].map(([n, i]) => `<div><span class="pv2">${phases[i] != null ? phases[i].toFixed(1) : '–'}</span><span class="muted small">${n}</span><span class="pbar2"><i style="width:${phases[i] || 0}%"></i></span></div>`).join('')}</div>` : '<p class="muted">Erscheint nach der Analyse.</p>'}
          <h3 class="mt">Mit Weiß / Schwarz</h3>
          ${colorRow(G, true)}${colorRow(G, false)}
        </div>
      </div>

      <div class="card"><h3>Eröffnungen</h3>
        <table class="otable stack"><thead><tr><th>Eröffnung</th><th>Partien</th><th>Siege</th><th>Remis</th><th>Ø Genauigkeit</th></tr></thead>
        <tbody>${opList.map(o => `<tr><td>${esc(o.name)}</td><td class="num">${o.n}</td><td class="num">${Math.round(o.w / o.n * 100)} %</td><td class="num">${Math.round(o.d / o.n * 100)} %</td><td class="num">${o.acc.length ? avg(o.acc).toFixed(1) : '–'}</td></tr>`).join('')}</tbody></table>
      </div>

      <div class="card"><h3>Partien</h3>
        <div class="gamelist big">${G.map((g, k) => {
          const r = st.results.get(g.key); const opp = g.meWhite ? g.black : g.white;
          return `<button class="gitem st" data-k="${k}"><span class="rdot ${g.res}"></span>
            <span class="gpl">${avatar(g.meWhite ? 'black' : 'white', opp.username, true)}${esc(opp.username)} <span class="muted">(${opp.rating})</span></span>
            <span class="gtc">${esc(cc.timeClass(g.time_class))}</span>
            <span class="gacc">${r?.s.acc != null ? r.s.acc.toFixed(1) : '<span class="muted">–</span>'}</span>
            <span class="gacc">${r?.s.elo ?? '<span class="muted">–</span>'}</span>
            <span class="gbad">${r ? ['F', 'V', 'D'].map(c => r.s.counts[c] ? `<span class="bc">${badge(c, 'sm')}${r.s.counts[c]}</span>` : '').join('') : ''}</span>
            <span class="gdate muted small">${new Date(g.end_time * 1000).toLocaleDateString('de-DE')}</span></button>`;
        }).join('')}</div>
        <p class="muted small">Spalten: Gegner, Modus, Genauigkeit, Spielstärke, Fehler, Verpasst, Patzer, Datum. Klick öffnet die Analyse.</p>
      </div>`;
    const go = $('#sGo'); if (go) go.onclick = analyzeAll;
    $$('#sDepth .chip').forEach(b => b.onclick = () => { st.depth = +b.dataset.d; lsSet('statsDepth', st.depth); st.results.clear(); filter(); reloadCached(); });
    $$('#sBody .gitem.st').forEach(b => b.onclick = () => { const g = G[+b.dataset.k]; api.loadPgn(g.pgn, { id: g.key, user: st.user, url: g.url }); });
    drawChart(ratings, est);
    if (st.running) progress();
  }

  async function reloadCached() {
    for (const g of st.games) { const ev = await findAnalysis(g.key, st.depth); if (ev?.evals) computeResult(g, ev.evals); }
    body();
  }

  function colorRow(G, white) {
    const L = G.filter(g => g.meWhite === white);
    if (!L.length) return '';
    const w = L.filter(g => g.res === 'win').length, d = L.filter(g => g.res === 'draw').length;
    return `<div class="crow2"><span class="avatar ${white ? 'white' : 'black'}"></span><span>${L.length} Partien</span>
      <span class="wdl small"><i class="w" style="width:${w / L.length * 100}%"></i><i class="d" style="width:${d / L.length * 100}%"></i><i class="l" style="width:${(L.length - w - d) / L.length * 100}%"></i></span>
      <span class="num">${Math.round(w / L.length * 100)} %</span></div>`;
  }

  function openingOf(g) {
    const r = st.results.get(g.key);
    if (r?.opening) return r.opening[1].split(':')[0];
    const ops = api.openings();
    if (ops) {
      try {
        const c = new Chess(); c.loadPgn(g.pgn);
        const h = c.history({ verbose: true });
        let name = null;
        for (const m of h.slice(0, 24)) { const o = ops[m.after.split(' ').slice(0, 3).join(' ')]; if (o) name = o[1]; }
        if (name) return name.split(':')[0];
      } catch {}
    }
    const m = /ECOUrl "[^"]*\/openings\/([^"]+)"/.exec(g.pgn);
    return m ? decodeURIComponent(m[1]).split('-').slice(0, 3).join(' ') : 'Unbekannt';
  }

  function drawChart(ratings, est) {
    const box = $('#sChart'); if (!box) return;
    const svg = box.querySelector('svg');
    const draw = () => {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W) return;
      const vals = [...ratings, ...est.filter(v => v != null)];
      let lo = Math.min(...vals), hi = Math.max(...vals);
      const pad = Math.max(50, (hi - lo) * 0.12); lo -= pad; hi += pad;
      const L = 44, Rr = 10, T = 10, B = 22;
      const x = i => L + (ratings.length < 2 ? 0 : i / (ratings.length - 1)) * (W - L - Rr);
      const y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
      const ticks = []; const step = niceStep((hi - lo) / 4);
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(v);
      const line = ratings.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
      const dots = est.map((v, i) => v == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" class="edot"/>`).join('');
      const pts = est.map((v, i) => v == null ? null : [i, v]).filter(Boolean);
      // Spielstärke-Punkte als Linie verbunden (noch nicht analysierte Partien werden übersprungen)
      const trend = pts.length >= 2 ? `<path class="eline" d="${pts.map((p, k) => `${k ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(' ')}"/>` : '';
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.innerHTML = ticks.map(v => `<line x1="${L}" x2="${W - Rr}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 8}" y="${y(v) + 4}" class="tick" text-anchor="end">${v}</text>`).join('')
        + `<text x="${L}" y="${H - 4}" class="tick">ältere</text><text x="${W - Rr}" y="${H - 4}" class="tick" text-anchor="end">neueste Partie</text>`
        + `<path d="${line}" class="rline"/>${trend}${dots}`;
    };
    if (st.ro) st.ro.disconnect();
    st.ro = new ResizeObserver(draw); st.ro.observe(svg);
  }
  const niceStep = r => { const p = 10 ** Math.floor(Math.log10(r)); const m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p; };

  let built = false;
  return {
    async auto(user) {
      if (!built) { built = true; shell(); }
      st.n = 25; st.tc = 'all'; lsSet('statsN', 25); lsSet('statsTc', 'all');
      shell();
      await load(user);
      if (st.err || !st.games?.length) return false;
      await analyzeAll();
      return !st.cancel;
    },
    open() {
      if (!built) { built = true; shell(); if (st.user) load(st.user); return; }
      // Inzwischen einzeln analysierte Partien übernehmen
      if (st.games && !st.running) reloadCached();
    },
  };
}
