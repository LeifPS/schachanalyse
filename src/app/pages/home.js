// Startseite: das persönliche Cockpit des Spielers.
// Ohne Namen: Begrüßung mit Einrichtung. Mit Namen: Wertungen, Form, Tagesplan,
// letzte Partien, Stärken und Schwächen, alles aus chess.com und den eigenen Analysen.
import { gameFromPgn } from '../game.js';
import { esc, $, $$, avatar, flag, timeAgo } from '../ui.js';
import * as cc from '../chesscom.js';
import { lsGet, idbList } from '../store.js';
import { MOTIVES } from '../tags.js';
import { THEMES } from '../path.js';
import { getMe, setMe, onMe } from '../core/me.js';
import { show, onShow } from '../core/router.js';
import { loadGame } from '../review/analysis.js';
import { sym } from '../core/icons.js';

const TCS = [
  { k: 'rapid', name: 'Schnellschach', icon: 'i-rapid' },
  { k: 'blitz', name: 'Blitz', icon: 'i-blitz' },
  { k: 'bullet', name: 'Bullet', icon: 'i-bullet' },
  { k: 'daily', name: 'Täglich', icon: 'i-daily' },
];
const ic = (id, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#${id}"/></svg>`;
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const nf = v => (v == null ? '–' : Math.round(v).toLocaleString('de-DE'));

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Hallo' : 'Guten Abend';
}

export function initHome() {
  const root = $('#home');
  // chess.com-Daten je Spieler einmal pro Sitzung laden
  const cache = new Map();
  let token = 0;

  function fetchAll(me) {
    const k = me.toLowerCase();
    if (!cache.has(k)) {
      cache.set(k, Promise.all([
        cc.profile(me).catch(e => ({ error: e.message })),
        cc.playerStats(me).catch(() => null),
        cc.recentGames(me, 30).catch(() => []),
      ]));
    }
    return cache.get(k);
  }

  async function localData(me) {
    const u = me.toLowerCase();
    const recs = (await idbList('tags|')).map(([, r]) => r).filter(r => r?.side && r.sum && (!r.user || r.user.toLowerCase() === u));
    const motifs = {};
    let open = 0;
    for (const r of recs) for (const t of r.tags || []) { motifs[t.motif] = (motifs[t.motif] || 0) + 1; open++; }
    const top = Object.entries(motifs).filter(([m]) => MOTIVES[m] && m !== 'gegnerfehler').sort((a, b) => b[1] - a[1]).slice(0, 4);
    const last = recs.slice().sort((a, b) => (b.ts || 0) - (a.ts || 0)).slice(0, 20);
    return {
      n: recs.length, open, top,
      acc: avg(last.map(r => r.sum.acc).filter(v => v != null)),
      est: avg(last.map(r => r.sum.est).filter(v => v != null)),
      errs: avg(last.map(r => r.sum.errs).filter(v => v != null)),
    };
  }

  // ---------- Ohne Namen ----------
  function welcome() {
    root.innerHTML = `
      <section class="hello">
        <div class="hello-copy">
          <p class="eyebrow">Afterchess</p>
          <h1>Dein Schach.<br><span>Nach der Partie besser.</span></h1>
          <p class="lead">Gib deinen chess.com-Namen ein. Afterchess holt deine Partien, analysiert sie mit Stockfish 19 im Browser und baut daraus dein persönliches Training.</p>
          <form class="hello-form" id="helloForm">
            <input id="helloUser" placeholder="chess.com-Benutzername" autocomplete="off" autocapitalize="off" spellcheck="false" required>
            <button class="btn primary" type="submit">Los geht’s</button>
          </form>
          <p class="muted small">Kein Konto nötig. Alles bleibt in deinem Browser.</p>
        </div>
        <div class="hello-art" aria-hidden="true">${miniBoard()}</div>
      </section>
      <section class="features">
        ${feature('i-analyse', 'Jede Partie verstehen', 'Zugbewertung, Genauigkeit, geschätzte Spielstärke und was besser gewesen wäre.', 'start')}
        ${feature('i-train', 'Aus Fehlern trainieren', 'Deine eigenen Fehler werden zu Aufgaben, mit Wiederholung, bis sie sitzen.', 'train')}
        ${feature('i-path', 'Lernpfad', 'Taktik-Lektionen Schritt für Schritt, mit Serie und Erfahrungspunkten.', 'path')}
        ${feature('i-book', 'Eröffnungen', 'Über 3.800 Linien ansehen und aus dem Kopf nachspielen.', 'openings')}
      </section>`;
    $('#helloForm').onsubmit = e => { e.preventDefault(); const n = $('#helloUser').value.trim(); if (n) setMe(n); };
    wireLinks();
  }
  const feature = (icon, title, text, view) => `<button class="feature" data-go="${view}">${ic(icon)}<b>${title}</b><span>${text}</span></button>`;

  // ---------- Mit Namen ----------
  async function dashboard(me) {
    const t = ++token;
    root.innerHTML = skeleton(me);
    wireLinks();
    const [[prof, stats, games], local] = await Promise.all([fetchAll(me), localData(me)]);
    if (t !== token) return;
    if (prof?.error) {
      root.innerHTML = `<div class="cockpit"><div class="card notice"><h3>„${esc(me)}“ nicht gefunden</h3><p class="muted">${prof.error === 'Nicht gefunden' ? 'Diesen Namen gibt es auf chess.com nicht. Prüfe die Schreibweise.' : esc(prof.error)}</p>
        <form class="hello-form" id="helloForm"><input id="helloUser" value="${esc(me)}" autocomplete="off" autocapitalize="off" spellcheck="false" required><button class="btn primary">Erneut versuchen</button></form></div></div>`;
      $('#helloForm').onsubmit = e => { e.preventDefault(); cache.delete($('#helloUser').value.trim().toLowerCase()); setMe($('#helloUser').value); };
      return;
    }
    const country = cc.countryOf(prof);
    const name = prof?.username || me;
    const mine = g => (g.white.username.toLowerCase() === name.toLowerCase() ? g.white : g.black);
    // Hauptzeitkontrolle: die am häufigsten gespielte unter den letzten Partien
    const freq = {};
    for (const g of games) freq[g.time_class] = (freq[g.time_class] || 0) + 1;
    const mainTc = Object.entries(freq).sort((a, b) => b[1] - a[1])[0]?.[0] || 'rapid';
    const form = games.filter(g => g.time_class === mainTc).slice(0, 25).reverse().map(g => mine(g).rating);
    const res = games.slice(0, 20).map(g => cc.resultFor(g, name));
    const wdl = { win: res.filter(r => r === 'win').length, draw: res.filter(r => r === 'draw').length, loss: res.filter(r => r === 'loss').length };
    const path = lsGet('path', { xp: 0, streak: 0, last: '', done: {} });
    const today = new Date().toISOString().slice(0, 10), yday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const streak = path.last === today || path.last === yday ? path.streak : 0;
    const lessons = Object.keys(path.done || {}).length;
    const nextTheme = THEMES.find(th => !Object.keys(path.done || {}).some(k => k.startsWith(th.id))) || THEMES[0];
    const lastGame = games[0];

    root.innerHTML = `<div class="cockpit">
      <section class="me card">
        <div class="me-id">
          <span class="me-av">${meAvatar(name)}</span>
          <div>
            <p class="eyebrow">${greeting()}</p>
            <h1>${prof?.title ? `<span class="title">${esc(prof.title)}</span>` : ''}${esc(name)}${flag(country)}</h1>
            <p class="muted small">${prof?.joined ? `Auf chess.com seit ${new Date(prof.joined * 1000).getFullYear()}` : ''}${prof?.last_online ? ` · zuletzt online ${timeAgo(prof.last_online * 1000)}` : ''}</p>
          </div>
        </div>
        <div class="ratings">${TCS.map(tc => rating(tc, stats?.['chess_' + tc.k], tc.k === mainTc)).join('')}</div>
      </section>

      <section class="plan">
        <h2 class="sec">Dein Plan für heute</h2>
        <div class="plan-grid">
          ${planCard('train', 'i-train', 'Fehler trainieren', local.n ? `${local.open} Stellungen aus ${local.n} Partien${local.top[0] ? `, Schwerpunkt ${esc(MOTIVES[local.top[0][0]].name)}` : ''}` : 'Erst Partien analysieren, dann trainierst du deine eigenen Fehler.', local.n ? 'Training starten' : 'Partien analysieren', local.n ? '' : 'auto', 'tone-a')}
          ${planCard('path', 'i-path', 'Lernpfad', `${streak ? `${sym('flame')} ${streak} ${streak === 1 ? 'Tag' : 'Tage'} in Serie · ` : ''}${lessons} Lektionen geschafft. Als Nächstes: ${esc(nextTheme.name)}`, 'Weiterlernen', '', 'tone-b')}
          ${lastGame ? planCard('last', 'i-analyse', 'Letzte Partie ansehen', `${resultWord(cc.resultFor(lastGame, name))} gegen ${esc((mine(lastGame) === lastGame.white ? lastGame.black : lastGame.white).username)} · ${esc(cc.timeClass(lastGame.time_class))}`, 'Analysieren', '', 'tone-c') : ''}
          ${planCard('openings', 'i-book', 'Eröffnung üben', 'Spiele eine Linie aus dem Kopf. Kurze Wiederholung, große Wirkung.', 'Üben', '', 'tone-d')}
        </div>
      </section>

      <section class="cockpit-grid">
        <div class="card form">
          <div class="chead"><h3>Form · ${esc(cc.timeClass(mainTc))}</h3><span class="muted small">letzte ${form.length} Partien</span></div>
          ${spark(form)}
          <div class="wdlrow"><span><b>${wdl.win}</b> Siege</span><span><b>${wdl.draw}</b> Remis</span><span><b>${wdl.loss}</b> Niederlagen</span></div>
          <div class="wdl"><i class="w" style="flex:${wdl.win}"></i><i class="d" style="flex:${wdl.draw}"></i><i class="l" style="flex:${wdl.loss}"></i></div>
        </div>
        <div class="card insight">
          <div class="chead"><h3>Deine Analyse</h3><button class="linkbtn" data-go="progress">Fortschritt ${ic('i-arrow', 'sm')}</button></div>
          ${local.n ? `
            <div class="kpis">
              <div><span class="klabel">Genauigkeit</span><b>${local.acc == null ? '–' : local.acc.toFixed(1)}</b></div>
              <div><span class="klabel">Spielstärke</span><b>${nf(local.est)}</b></div>
              <div><span class="klabel">Fehler/Partie</span><b>${local.errs == null ? '–' : local.errs.toFixed(1)}</b></div>
            </div>
            <h4>Häufigste Fehler</h4>
            <div class="mbars">${local.top.map(([m, n]) => `<div class="mbar"><span class="mname">${esc(MOTIVES[m].name)}</span><span class="mtrack"><i style="width:${Math.round(n / local.top[0][1] * 100)}%"></i></span><span class="mnum">${n}</span></div>`).join('') || '<p class="muted small">Keine Fehlermuster gefunden.</p>'}</div>`
          : `<p class="muted">Noch keine Partien analysiert. Mit einem Klick werden deine letzten 25 Partien ausgewertet, danach siehst du hier deine Genauigkeit und typischen Fehler.</p>
            <button class="btn primary" data-auto>Letzte 25 Partien analysieren</button>`}
        </div>
      </section>

      <section class="card games">
        <div class="chead"><h3>Letzte Partien</h3><button class="linkbtn" data-go="stats">Alle Statistiken ${ic('i-arrow', 'sm')}</button></div>
        <div class="glist">${games.slice(0, 10).map((g, k) => gameRow(g, k, name, mine)).join('') || '<p class="muted small">Keine Partien gefunden.</p>'}</div>
      </section>
    </div>`;

    $$('#home .grow').forEach(b => b.onclick = () => openCC(games[+b.dataset.k], name));
    $('#home [data-plan=last]')?.addEventListener('click', () => openCC(lastGame, name));
    $$('#home [data-auto]').forEach(b => b.onclick = () => document.dispatchEvent(new CustomEvent('afterchess:auto', { detail: name })));
    wireLinks();
  }

  function openCC(g, user) {
    if (!g) return;
    try { loadGame(gameFromPgn(g.pgn, { id: 'cc-' + (g.url || '').split('/').pop(), user, url: g.url })); } catch (e) { console.warn(e); }
  }

  function wireLinks() {
    $$('#home [data-go]').forEach(b => b.onclick = () => show(b.dataset.go));
    $$('#home [data-plan]').forEach(b => {
      if (b.dataset.plan === 'last') return;
      b.onclick = () => b.dataset.auto != null ? document.dispatchEvent(new CustomEvent('afterchess:auto', { detail: getMe() })) : show(b.dataset.plan);
    });
  }

  function render() { const me = getMe(); if (me) dashboard(me); else welcome(); }
  onShow('home', render);
  onMe(() => { if (!$('#view-home').hidden) render(); else show('home'); });
  return { render };
}

// ---------- Bausteine ----------
// Eigenes Profilbild, ohne Bild der Anfangsbuchstabe
function meAvatar(name) {
  const ok = /^[A-Za-z0-9_-]{1,40}$/.test(name);
  return `<span class="avatar xl ini"><b>${esc(name.slice(0, 1).toUpperCase())}</b>${ok ? `<img src="/api/avatar/${encodeURIComponent(name.toLowerCase())}?v=2" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ''}</span>`;
}

function rating(tc, s, main) {
  const r = s?.last?.rating, best = s?.best?.rating, rec = s?.record;
  const games = rec ? rec.win + rec.loss + rec.draw : 0;
  return `<div class="rating${main ? ' main' : ''}${r ? '' : ' none'}">
    <span class="rlabel"><svg class="ic" aria-hidden="true"><use href="#${tc.icon}"/></svg>${tc.name}</span>
    <b>${r ? r.toLocaleString('de-DE') : '–'}</b>
    <span class="muted small">${best ? `Bestwert ${best.toLocaleString('de-DE')}` : 'noch nicht gespielt'}${games ? ` · ${games.toLocaleString('de-DE')} Partien` : ''}</span>
  </div>`;
}

function planCard(id, icon, title, text, cta, auto, tone) {
  return `<button class="plan-card ${tone}" data-plan="${id}"${auto ? ' data-auto' : ''}>
    <span class="plan-ic"><svg class="ic" aria-hidden="true"><use href="#${icon}"/></svg></span>
    <b>${title}</b><span class="plan-text">${text}</span>
    <span class="plan-cta">${cta} <svg class="ic sm" aria-hidden="true"><use href="#i-arrow"/></svg></span>
  </button>`;
}

const resultWord = r => (r === 'win' ? 'Sieg' : r === 'draw' ? 'Remis' : 'Niederlage');

function gameRow(g, k, name, mine) {
  const me = mine(g), opp = me === g.white ? g.black : g.white;
  const r = cc.resultFor(g, name);
  const d = new Date(g.end_time * 1000);
  return `<button class="grow" data-k="${k}">
    <span class="rpill ${r}">${r === 'win' ? 'S' : r === 'draw' ? 'R' : 'N'}</span>
    <span class="gopp">${avatar(me === g.white ? 'black' : 'white', opp.username, true)}<span><b>${esc(opp.username)}</b> <span class="muted">${opp.rating}</span></span></span>
    <span class="gtc muted small">${esc(cc.timeClass(g.time_class))}</span>
    <span class="gme small">${me.rating}</span>
    <span class="gdate muted small">${d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}</span>
    <span class="gcta">Analysieren</span>
  </button>`;
}

function spark(vals) {
  if (vals.length < 2) return '<p class="muted small">Zu wenige Partien für eine Kurve.</p>';
  const W = 520, H = 120, P = 6;
  const lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(hi - lo, 10);
  const x = i => P + (i / (vals.length - 1)) * (W - 2 * P), y = v => H - P - ((v - lo) / span) * (H - 2 * P - 10);
  const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const diff = vals[vals.length - 1] - vals[0];
  return `<div class="spark">
    <div class="spark-num"><b>${vals[vals.length - 1].toLocaleString('de-DE')}</b><span class="dl ${diff >= 0 ? 'up' : 'down'}">${diff >= 0 ? '+' : '−'}${Math.abs(diff)}</span></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Wertungsverlauf">
      <defs><linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--accent)" stop-opacity=".35"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
      <polygon points="${P},${H} ${pts.join(' ')} ${W - P},${H}" fill="url(#sparkFill)"/>
      <polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
      <circle cx="${x(vals.length - 1)}" cy="${y(vals[vals.length - 1])}" r="4" fill="var(--accent)"/>
    </svg></div>`;
}

function skeleton(me) {
  return `<div class="cockpit"><section class="me card"><div class="me-id"><span class="me-av">${meAvatar(me)}</span><div><p class="eyebrow">${greeting()}</p><h1>${esc(me)}</h1><p class="muted small">Lade dein Profil von chess.com …</p></div></div>
    <div class="ratings">${TCS.map(tc => `<div class="rating none"><span class="rlabel">${tc.name}</span><b class="sk"></b><span class="sk sm"></span></div>`).join('')}</div></section>
    <div class="plan-grid">${'<div class="plan-card sk-card"></div>'.repeat(4)}</div></div>`;
}

// Kleines Deko-Brett für die Begrüßung (eine echte Stellung, Italienische Partie)
function miniBoard() {
  const pos = ['r.bqk..r', 'pppp.ppp', '..n..n..', '..b.p...', '..B.P...', '.....N..', 'PPPP.PPP', 'RNBQK..R'];
  const N = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
  let html = '';
  pos.forEach((row, r) => [...row].forEach((ch, f) => {
    const piece = ch === '.' ? '' : `<i class="pc ${N[ch.toLowerCase()]} ${ch === ch.toLowerCase() ? 'black' : 'white'}"></i>`;
    html += `<span class="${(r + f) % 2 ? 'd' : 'l'}">${piece}</span>`;
  }));
  return `<div class="miniboard">${html}</div><div class="hello-badge"><span class="bd bd-SS big">!</span><span><b>Lc4</b> Großartiger Zug</span></div>`;
}
