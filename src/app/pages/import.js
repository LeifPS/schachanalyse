// „Partie analysieren“: chess.com, PGN, freies Brett und zuletzt analysierte Partien
import { Chess } from 'chess.js';
import { gameFromPgn, gameFromFen } from '../game.js';
import { CLASSES, ORDER } from '../classify.js';
import { badge, esc, $, $$, timeAgo, avatar } from '../ui.js';
import * as cc from '../chesscom.js';
import { lsGet } from '../store.js';
import { SAMPLE } from '../sample.js';
import { getMe } from '../core/me.js';
import { loadGame } from '../review/analysis.js';

export function renderRecent() {
  const list = lsGet('recent', []);
  $('#recentCard').hidden = !list.length;
  $('#recentList').innerHTML = list.map((r, k) => `
    <button class="gitem" data-k="${k}">
      <span class="gpl">${avatar('white', r.white.name, r.id.startsWith('cc-'))}${esc(r.white.name)} ${r.white.elo ? `<span class="muted">(${esc(r.white.elo)})</span>` : ''}</span>
      <span class="gpl">${avatar('black', r.black.name, r.id.startsWith('cc-'))}${esc(r.black.name)} ${r.black.elo ? `<span class="muted">(${esc(r.black.elo)})</span>` : ''}</span>
      <span class="gres">${esc(r.result)}</span>
      <span class="gacc">${r.acc ? `${r.acc[0]?.toFixed(1) ?? '–'} / ${r.acc[1]?.toFixed(1) ?? '–'}` : ''}</span>
      <span class="gdate muted small">${timeAgo(r.ts)}</span>
    </button>`).join('');
  $$('#recentList .gitem').forEach(b => b.onclick = () => {
    const r = list[+b.dataset.k];
    try { loadGame(gameFromPgn(r.pgn, { id: r.id, user: r.user })); } catch (e) { alertBox(e.message); }
  });
}
function alertBox(msg) { $('#pgnError').textContent = msg; }

function renderCcList(games, user) {
  const u = user.toLowerCase();
  $('#ccList').innerHTML = games.map((g, k) => {
    const res = cc.resultFor(g, user);
    const opp = g.white.username.toLowerCase() === u ? g.black : g.white;
    const meWhite = g.white.username.toLowerCase() === u;
    const d = new Date(g.end_time * 1000);
    return `<button class="gitem cc" data-k="${k}">
      <span class="rdot ${res}" title="${res === 'win' ? 'Sieg' : res === 'draw' ? 'Remis' : 'Niederlage'}"></span>
      <span class="gpl">${avatar(meWhite ? 'black' : 'white', opp.username, true)}${esc(opp.username)} <span class="muted">(${opp.rating})</span></span>
      <span class="gtc">${esc(cc.timeClass(g.time_class))}</span>
      <span class="gres">${res === 'win' ? 'Sieg' : res === 'draw' ? 'Remis' : 'Niederlage'}</span>
      <span class="gdate muted small">${d.toLocaleDateString('de-DE')}</span>
    </button>`;
  }).join('');
  $$('#ccList .gitem').forEach(b => b.onclick = () => {
    const g = games[+b.dataset.k];
    try { loadGame(gameFromPgn(g.pgn, { id: 'cc-' + (g.url || '').split('/').pop(), user, url: g.url })); }
    catch (err) { $('#ccStatus').textContent = 'Partie konnte nicht gelesen werden: ' + err.message; }
  });
}

export function initImport() {
  // Tabs im Import
  $$('.tab').forEach(t => t.onclick = () => {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.tabpane').forEach(p => p.hidden = p.dataset.pane !== t.dataset.tab);
  });
  // Legende der Zugbewertungen
  $('#legend').innerHTML = ORDER.map(k => `<span class="lg">${badge(k)}<span>${CLASSES[k].name}</span></span>`).join('');
  document.addEventListener('afterchess:recent', renderRecent);

  // ---------- Import: PGN ----------
  $('#pgnGo').onclick = () => {
    const t = $('#pgnInput').value.trim();
    $('#pgnError').textContent = '';
    if (!t) { $('#pgnError').textContent = 'Bitte eine PGN einfügen.'; return; }
    try { loadGame(gameFromPgn(t)); } catch (e) { $('#pgnError').textContent = 'Diese PGN konnte nicht gelesen werden: ' + e.message; }
  };
  $('#pgnFile').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    const txt = await f.text();
    // Bei mehreren Partien die erste nehmen
    const first = txt.split(/\n\s*\n(?=\[Event )/)[0];
    $('#pgnInput').value = first;
    $('#pgnGo').click();
  };
  $('#pgnSample').onclick = () => { $('#pgnInput').value = SAMPLE; $('#pgnGo').click(); };

  // ---------- Import: freies Brett ----------
  $('#freeGo').onclick = () => {
    const f = $('#fenInput').value.trim();
    $('#fenError').textContent = '';
    try { new Chess(f || undefined); } catch (e) { $('#fenError').textContent = 'Ungültige FEN: ' + e.message; return; }
    loadGame(gameFromFen(f || undefined));
  };

  // ---------- Import: chess.com ----------
  $('#ccUser').value = getMe();
  $('#ccForm').onsubmit = async e => {
    e.preventDefault();
    const user = $('#ccUser').value.trim();
    if (!user) return;
    $('#ccStatus').textContent = 'Lade Partien von chess.com …';
    $('#ccList').innerHTML = '';
    try {
      const games = await cc.recentGames(user, 40);
      if (!games.length) { $('#ccStatus').textContent = 'Keine Partien gefunden.'; return; }
      $('#ccStatus').textContent = `${games.length} neueste Partien von ${user}`;
      renderCcList(games, user);
    } catch (err) {
      $('#ccStatus').textContent = err.message === 'Nicht gefunden' ? `Den Spieler „${user}“ gibt es auf chess.com nicht.` : err.message;
    }
  };
}
