// Ansicht „Spielen“: Gegner wählen, Partie mit Uhr, Live-Feedback und Tipps,
// Stellungseditor, Ergebnis mit Genauigkeit. Einstieg auch über playFrom().
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc, badge, fig } from '../ui.js';
import { lsGet, lsSet, idbSet, idbGet, hash } from '../store.js';
import { classifyGame, gameAccuracy, fmtScore, flip, winProb, CLASSES } from '../classify.js';
import { getEngine } from '../core/engine-ctl.js';
import { show, currentView } from '../core/router.js';
import { getMe } from '../core/me.js';
import { BOTS, STYLE_NAMES, botById, botForElo, thinkTime, performance as perf, adaptElo, nextBot } from './bots.js';
import { Match, TIME_CONTROLS, START_FEN, validFen, reasonName } from './match.js';
import { chooseMove, loadNet, humanChoices } from './brain.js';
import { say } from './chat.js';

const PREFS = { color: 'w', tc: 'none', feedback: true, hints: true, takebacks: true, evalbar: false, sound: true };
const prefs = () => ({ ...PREFS, ...lsGet('playPrefs', {}) });
const savePrefs = p => lsSet('playPrefs', p);
const colorName = c => (c === 'w' ? 'Weiß' : 'Schwarz');
const fmtClock = ms => {
  if (ms == null) return '';
  const s = Math.ceil(ms / 1000);
  if (ms < 10000) return `0:${(ms / 1000).toFixed(1).padStart(4, '0')}`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export function avatarHtml(bot, cls = '') {
  const ini = esc((bot.name || '?').replace(/^Dr\. /, '').slice(0, 1));
  const img = bot.avatar ? `<img src="/bots/${esc(bot.avatar)}.webp" alt="" loading="lazy" onerror="this.remove()">` : '';
  return `<span class="pl-av ${cls}" style="--c:${esc(bot.color || '#7a8699')}"><i>${ini}</i>${img}</span>`;
}

export function initPlay({ openGame } = {}) {
  const root = $('#play');
  const P = {
    screen: 'lobby', match: null, bot: null, opts: null, cg: null, token: 0,
    evals: new Map(), fb: [], timer: null, thinking: false, botWdlLow: 0, chat: [],
    personal: null, sel: null, editor: null, resolve: null, flipped: false, hint: null,
  };

  // ---------- Daten ----------
  const record = () => lsGet('playRecord', {});
  const games = () => lsGet('playGames', []);

  async function personalBots() {
    if (P.personal) return P.personal;
    let rating = null, rep = null;
    try { const { loadProfile } = await import('../training/profile.js'); rating = (await loadProfile())?.rating ?? null; } catch {}
    try { const { cachedProfile } = await import('../profile/index.js'); rep = (await cachedProfile())?.repertoire || null; } catch {}
    const out = [];
    const me = getMe();
    if (rating) {
      out.push(botForElo(rating, { id: 'twin', name: 'Dein Zwilling', color: '#f2b53a', twin: true, bookFor: rep ? 'twin' : null, bio: `Spielt auf deiner Wertung (${rating})${rep ? ' und deine eigenen Eröffnungen' : ''}. So spielst du gegen dich selbst.` }));
      if (rep) out.push(botForElo(rating, { id: 'rival', name: 'Typischer Gegner', color: '#8b7cff', bookFor: 'opp', bio: `Spielt die Eröffnungen, die deine Gegner${me ? ` gegen ${esc(me)}` : ''} auf chess.com wirklich spielen.` }));
    }
    const ad = lsGet('playAdaptive', null) ?? (rating ? Math.max(300, rating - 150) : 800);
    out.push(botForElo(ad, { id: 'adaptive', name: 'Trainingspartner', color: '#4fb3e8', adaptive: true, bio: 'Wird nach jedem Sieg stärker und nach jeder Niederlage schwächer. Hält dich immer an deiner Grenze.' }));
    P.personal = { bots: out, rating, rep };
    return P.personal;
  }

  function resolveBot(b) {
    if (!b) return null;
    if (typeof b === 'object') return b;
    return botById(b) || P.personal?.bots.find(x => x.id === b) || null;
  }

  // ---------- Übersicht ----------
  async function lobby() {
    stopTimer();
    P.screen = 'lobby';
    const rec = record(), list = games();
    const per = perf(list);
    const nb = nextBot(rec);
    const saved = lsGet('playCurrent', null);
    root.innerHTML = `<div class="tpad plobby">
      <div class="thead"><div><h1>Spielen</h1><p class="muted">Gegner, die wie echte Menschen spielen, von 400 bis 2800, und Stockfish. Mit Feedback zu jedem Zug, wenn du willst.</p></div>
        <div class="tstats"><div class="tstat"><b>${list.filter(g => g.score != null).length}</b><span>Partien</span></div><div class="tstat"><b>${per ?? '–'}</b><span>Bot-Leistung</span></div></div></div>
      ${saved && !saved.result ? `<div class="card pl-resume"><div><b>Laufende Partie gegen ${esc(saved.botName || 'Bot')}</b><span class="muted"> · ${saved.moves?.length || 0} Halbzüge</span></div><div class="pl-row"><button class="btn primary sm" id="plResume">Weiterspielen</button><button class="btn ghost sm" id="plDrop">Verwerfen</button></div></div>` : ''}
      <h3>Für dich</h3>
      <div class="pl-feat" id="plFeat"><div class="muted small">Lade dein Profil …</div></div>
      <h3>Alle Gegner</h3>
      ${[['Einsteiger', b => b.elo < 1100], ['Fortgeschritten', b => b.elo >= 1100 && b.elo < 1600], ['Stark', b => b.elo >= 1600 && b.elo < 2000], ['Experten und Meister', b => b.elo >= 2000]].map(([t, f]) => `
        <div class="pl-band"><h4>${t}</h4><div class="pl-grid">${BOTS.filter(f).map(b => botCard(b, rec[b.id], b.id === nb.id)).join('')}</div></div>`).join('')}
      <div class="pl-tools">
        <button class="btn ghost" id="plEditor">Stellung aufbauen und ausspielen</button>
      </div>
      ${list.length ? `<h3>Letzte Partien</h3><div class="pl-hist">${list.slice(0, 12).map((g, i) => `<button class="pl-hrow" data-g="${i}">${avatarHtml(g.bot)}<span class="pl-hname"><b>${esc(g.bot.name)}</b> <small>${g.bot.elo}</small><small class="muted">${esc(g.date)} · ${colorName(g.user)} · ${esc(reasonName(g.reason))}</small></span>${g.acc != null ? `<span class="pl-acc">${g.acc.toFixed(1)} %</span>` : ''}<span class="pl-res r${g.score == null ? 'x' : g.score === 1 ? 'w' : g.score === 0 ? 'l' : 'd'}">${g.score == null ? '–' : g.score === 1 ? 'Sieg' : g.score === 0 ? 'Niederlage' : 'Remis'}</span></button>`).join('')}</div>` : ''}
    </div>`;
    $$('#play [data-bot]').forEach(b => b.onclick = () => setup(resolveBot(b.dataset.bot)));
    $('#plEditor').onclick = () => editor();
    $('#plResume')?.addEventListener('click', resume);
    $('#plDrop')?.addEventListener('click', () => { lsSet('playCurrent', null); lobby(); });
    $$('#play .pl-hrow').forEach(b => b.onclick = () => openSaved(list[+b.dataset.g]));
    const pb = await personalBots();
    if (P.screen !== 'lobby' || !$('#plFeat')) return;
    $('#plFeat').innerHTML = pb.bots.map(b => featCard(b, rec[b.id])).join('') + featCard({ ...nb, ladder: true }, rec[nb.id]);
    $$('#plFeat [data-bot]').forEach(b => b.onclick = () => setup(resolveBot(b.dataset.bot)));
  }

  const recLine = r => (r ? `<span class="pl-rec"><b class="rw">${r.w || 0}</b>/<b class="rd">${r.d || 0}</b>/<b class="rl">${r.l || 0}</b></span>` : '');
  function botCard(b, r, next) {
    return `<button class="pl-card${next ? ' next' : ''}" data-bot="${b.id}">${avatarHtml(b)}<span class="pl-cname"><b>${esc(b.name)}</b><span>${b.elo >= 3000 ? 'max' : b.elo}${b.style ? ` · ${STYLE_NAMES[b.style]}` : ''}</span></span>${r?.w ? '<span class="pl-beat" title="Schon geschlagen">✓</span>' : next ? '<span class="pl-next">Nächster</span>' : ''}${recLine(r)}</button>`;
  }
  function featCard(b, r) {
    const kicker = b.ladder ? 'Deine Leiter' : b.twin ? 'Spiegel' : b.adaptive ? 'Passt sich an' : 'Aus deinen Partien';
    return `<button class="pl-fcard" data-bot="${b.id}" style="--c:${esc(b.color)}">${avatarHtml(b, 'lg')}<span class="eyebrow">${kicker}</span><b>${esc(b.ladder ? `${b.name} schlagen` : b.name)}</b><span class="muted small">${b.ladder ? `Wertung ${b.elo}. Der stärkste Gegner, den du noch nicht besiegt hast.` : esc(b.bio)}</span><span class="pl-felo">${b.elo}</span>${recLine(r)}</button>`;
  }

  // ---------- Einstellungen vor der Partie ----------
  async function setup(bot, preset = {}) {
    if (!bot) return;
    const p = prefs();
    P.sel = { bot, start: preset.start || 'start', fen: preset.fen || '', opening: null, ...preset };
    if (bot.net) loadNet(bot.net).catch(() => {}); // schon mal laden
    const host = document.createElement('div');
    host.className = 'pl-modal';
    host.innerHTML = `<div class="pl-sheet" role="dialog" aria-modal="true" aria-label="Partie einstellen">
      <button class="pl-x" aria-label="Schließen">×</button>
      <div class="pl-who">${avatarHtml(bot, 'xl')}<div><h2>${esc(bot.name)} <small>${bot.elo >= 3000 ? '' : bot.elo}</small></h2><p class="muted">${esc(bot.bio)}</p>${bot.style ? `<span class="chip">${STYLE_NAMES[bot.style]}</span>` : ''}${bot.kind === 'maia' || bot.kind === 'hybrid' ? '<span class="chip">menschenähnlich (Maia)</span>' : '<span class="chip">Stockfish</span>'}</div></div>
      <div class="pl-opt"><label>Deine Farbe</label><div class="seg" id="plColor">${[['w', 'Weiß'], ['r', 'Zufall'], ['b', 'Schwarz']].map(([k, t]) => `<button data-c="${k}" class="${p.color === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>
      <div class="pl-opt"><label>Bedenkzeit</label><div class="chips" id="plTc">${TIME_CONTROLS.map(t => `<button class="chip ${p.tc === t.id ? 'on' : ''}" data-t="${t.id}">${t.name}</button>`).join('')}</div></div>
      <div class="pl-opt"><label>Start</label><div class="chips" id="plStart">${[['start', 'Grundstellung'], ['opening', 'Eröffnung wählen'], ['fen', 'Stellung (FEN)']].map(([k, t]) => `<button class="chip ${P.sel.start === k ? 'on' : ''}" data-s="${k}">${t}</button>`).join('')}</div>
        <div id="plStartX"></div></div>
      <div class="pl-opt"><label>Hilfen</label><div class="pl-toggles">
        ${[['feedback', 'Feedback nach jedem Zug'], ['hints', 'Tipps erlauben'], ['takebacks', 'Zurücknehmen erlauben'], ['evalbar', 'Bewertungsbalken']].map(([k, t]) => `<label class="opt"><input type="checkbox" data-h="${k}" ${p[k] ? 'checked' : ''}><span>${t}</span></label>`).join('')}
      </div></div>
      <button class="btn primary big wide" id="plGo">Spielen</button>
    </div>`;
    document.body.appendChild(host);
    const close = () => host.remove();
    host.addEventListener('click', e => { if (e.target === host) close(); });
    host.querySelector('.pl-x').onclick = close;
    host.querySelectorAll('#plColor button').forEach(b => b.onclick = () => { p.color = b.dataset.c; host.querySelectorAll('#plColor button').forEach(x => x.classList.toggle('on', x === b)); });
    host.querySelectorAll('#plTc .chip').forEach(b => b.onclick = () => { p.tc = b.dataset.t; host.querySelectorAll('#plTc .chip').forEach(x => x.classList.toggle('on', x === b)); });
    host.querySelectorAll('[data-h]').forEach(i => i.onchange = () => { p[i.dataset.h] = i.checked; });
    const startX = () => {
      const x = host.querySelector('#plStartX');
      if (P.sel.start === 'fen') {
        x.innerHTML = `<input id="plFen" placeholder="FEN einfügen" value="${esc(P.sel.fen)}" spellcheck="false"><p class="muted small" id="plFenMsg"></p>`;
        const i = x.querySelector('#plFen');
        i.oninput = () => { P.sel.fen = i.value; x.querySelector('#plFenMsg').textContent = !i.value.trim() || validFen(i.value) ? '' : 'Diese FEN ist ungültig.'; };
      } else if (P.sel.start === 'opening') {
        x.innerHTML = `<input id="plOpen" placeholder="Suchen, z. B. Sizilianisch, Londoner" value="${esc(P.sel.opening?.name || '')}"><div class="pl-olist" id="plOList"></div>`;
        const i = x.querySelector('#plOpen'), out = x.querySelector('#plOList');
        const run = async () => {
          const lines = await openingLines();
          const q = i.value.trim().toLowerCase();
          const hits = (q ? lines.filter(l => l[1].toLowerCase().includes(q) || l[0].toLowerCase() === q) : lines.slice(0, 0)).slice(0, 8);
          out.innerHTML = hits.map((l, k) => `<button class="pl-orow ${P.sel.opening?.name === l[1] ? 'on' : ''}" data-k="${k}"><span class="eco">${esc(l[0])}</span><span>${esc(l[1])}<small>${esc(l[2])}</small></span></button>`).join('');
          out.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const l = hits[+b.dataset.k]; P.sel.opening = { name: l[1], sans: l[2].split(' ') }; i.value = l[1]; out.innerHTML = `<p class="muted small">${esc(l[2])}</p>`; });
        };
        i.oninput = run;
      } else x.innerHTML = '';
    };
    host.querySelectorAll('#plStart .chip').forEach(b => b.onclick = () => { P.sel.start = b.dataset.s; host.querySelectorAll('#plStart .chip').forEach(x => x.classList.toggle('on', x === b)); startX(); });
    startX();
    host.querySelector('#plGo').onclick = () => {
      let fen = START_FEN, pre = [];
      if (P.sel.start === 'fen') { fen = validFen(P.sel.fen); if (!fen) { host.querySelector('#plFenMsg').textContent = 'Bitte eine gültige FEN eingeben.'; return; } }
      if (P.sel.start === 'opening' && P.sel.opening) {
        const c = new Chess();
        try { for (const s of P.sel.opening.sans) c.move(s); fen = c.fen(); pre = P.sel.opening.sans; } catch { fen = START_FEN; pre = []; }
      }
      savePrefs(p);
      close();
      const user = p.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : p.color;
      startGame({ bot, fen, pre, user, tc: TIME_CONTROLS.find(t => t.id === p.tc), feedback: p.feedback, hints: p.hints, takebacks: p.takebacks, evalbar: p.evalbar, title: P.sel.opening?.name || null });
    };
  }

  let linesP = null;
  const openingLines = () => (linesP ||= fetch('/lines.json').then(r => r.json()).catch(() => []));

  // ---------- Partie ----------
  function startGame(o) {
    stopTimer();
    P.token++;
    P.bot = o.bot;
    P.opts = o;
    P.match = o.match || new Match({ startFen: o.fen, pre: o.pre || [], user: o.user, tc: o.tc });
    P.evals = new Map(); P.fb = []; P.botWdlLow = 0; P.chat = []; P.hint = null;
    P.flipped = false;
    // Buch aus dem Profil
    P.book = null;
    const rep = P.personal?.rep;
    if (rep && o.bot.bookFor) {
      const botColor = P.match.bot === 'w' ? 'white' : 'black', userColor = P.match.user === 'w' ? 'white' : 'black';
      P.book = o.bot.bookFor === 'twin' ? rep[botColor] : rep[userColor];
    }
    P.screen = 'game';
    if (currentView() !== 'play') show('play');
    renderGame();
    chat(say('hello', o.bot));
    if (P.match.plies.length === 0 && P.match.clock) { /* Uhr startet mit dem ersten Zug */ }
    saveCurrent();
    next();
  }

  function renderGame() {
    const o = P.opts;
    root.innerHTML = `<div class="review plgame">
      <div class="boardcol">
        <div class="player" id="plTop"></div>
        <div class="boardwrap"><div class="evalbar" id="plEval" ${o.evalbar ? '' : 'hidden'}><div class="evalfill" id="plEvalFill"></div><span class="evaltxt" id="plEvalTxt"></span></div>
          <div class="boardbox"><div id="plboard" class="cg-wrap-host"></div><div class="pl-promo" id="plPromo" hidden></div><div class="pl-end" id="plEnd" hidden></div></div></div>
        <div class="player" id="plBottom"></div>
        <div class="controls">
          <button class="ctl" id="plHint" title="Tipp" ${o.hints ? '' : 'hidden'}><svg viewBox="0 0 24 24"><path d="M9 21h6v-1H9zm3-19a7 7 0 0 0-4 12.7V17a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-2.3A7 7 0 0 0 12 2z"/></svg></button>
          <button class="ctl" id="plUndo" title="Zurücknehmen" ${o.takebacks ? '' : 'hidden'}><svg viewBox="0 0 24 24"><path d="M12.5 8c-2.6 0-5 1-6.9 2.6L2 7v9h9l-3.6-3.6A8 8 0 0 1 20.4 16l2.4-.8A10.5 10.5 0 0 0 12.5 8z"/></svg></button>
          <button class="ctl" id="plFlip" title="Brett drehen"><svg viewBox="0 0 24 24"><path d="M7 4l-4 4 4 4V9h10V7H7zM17 12v3H7v2h10v3l4-4z"/></svg></button>
          <button class="ctl" id="plDraw" title="Remis anbieten"><svg viewBox="0 0 24 24"><path d="M5 9h14v2H5zm0 4h14v2H5z"/></svg></button>
          <button class="ctl" id="plResign" title="Aufgeben"><svg viewBox="0 0 24 24"><path d="M6 2h2v20H6zm3 1h10l-2 4 2 4H9z"/></svg></button>
        </div>
      </div>
      <aside class="panel pl-panel">
        <div class="pl-head">${avatarHtml(P.bot, 'lg')}<div><b>${esc(P.bot.name)}</b><span class="muted small">${P.bot.elo >= 3000 ? 'volle Stärke' : `Wertung ${P.bot.elo}`}${P.bot.style ? ` · ${STYLE_NAMES[P.bot.style]}` : ''}</span></div></div>
        <div class="pl-bubble" id="plChat"></div>
        ${o.title || o.goal ? `<div class="pl-goal">${o.title ? `<b>${esc(o.title)}</b>` : ''}${o.goal ? `<span>${esc(o.goal)}</span>` : ''}</div>` : ''}
        <div class="pl-fb" id="plFb" ${o.feedback ? '' : 'hidden'}><p class="muted small">Nach deinem Zug siehst du hier, wie gut er war.</p></div>
        <div class="movelist pl-moves" id="plMoves"></div>
        <div class="pl-foot"><button class="linkbtn" id="plLeave">Zur Übersicht</button><label class="pl-snd"><input type="checkbox" id="plSound" ${prefs().sound ? 'checked' : ''}> Ton</label></div>
      </aside>
    </div>`;
    const m = P.match;
    P.cg = Chessground($('#plboard'), {
      coordinates: true, orientation: m.user === 'w' ? 'white' : 'black',
      animation: { enabled: true, duration: 200 }, highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: onUser } },
      premovable: { enabled: true, showDests: true },
      drawable: { enabled: true, visible: true, brushes: { hint: { key: 'hint', color: '#3d8bfd', opacity: 0.85, lineWidth: 11 }, human: { key: 'human', color: '#f2b53a', opacity: 0.75, lineWidth: 9 } } },
    });
    new ResizeObserver(() => P.cg?.redrawAll()).observe($('#plboard'));
    $('#plHint').onclick = hint;
    $('#plUndo').onclick = takeback;
    $('#plFlip').onclick = () => { P.flipped = !P.flipped; P.cg.toggleOrientation(); renderPlayers(); };
    $('#plDraw').onclick = offerDraw;
    $('#plResign').onclick = () => { if (P.match.result) return; if (confirmInline('#plResign', 'Wirklich aufgeben?')) end(P.match.resign()); };
    $('#plLeave').onclick = () => { stopTimer(); P.token++; lobby(); };
    $('#plSound').onchange = e => savePrefs({ ...prefs(), sound: e.target.checked });
    sync(); renderPlayers(); renderMoves(); renderChat(); renderEval();
  }

  // Zweimal tippen statt Dialog (Dialoge blockieren die Seite)
  function confirmInline(sel, text) {
    const b = $(sel);
    if (b.dataset.arm && Date.now() - +b.dataset.arm < 3000) { delete b.dataset.arm; b.classList.remove('arm'); return true; }
    b.dataset.arm = Date.now(); b.classList.add('arm'); b.title = text + ' Nochmal tippen.';
    toast(text + ' Zum Bestätigen nochmal tippen.');
    setTimeout(() => { b.classList.remove('arm'); }, 3000);
    return false;
  }

  function toast(t) {
    const fb = $('#plChat'); if (!fb) return;
    chat({ text: t, sys: true });
  }

  function dests() {
    const m = new Map();
    for (const mv of P.match.c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); }
    return m;
  }

  function sync() {
    const m = P.match, c = m.c, last = m.plies.at(-1);
    const userTurn = m.userToMove && !P.thinking;
    P.cg.set({
      fen: c.fen(), turnColor: c.turn() === 'w' ? 'white' : 'black',
      lastMove: last ? [last.from, last.to] : undefined, check: c.inCheck(),
      movable: { color: m.result ? undefined : m.user === 'w' ? 'white' : 'black', dests: userTurn ? dests() : new Map() },
    });
  }

  function onUser(from, to) {
    const m = P.match;
    if (!m.userToMove || P.thinking) { sync(); return; }
    const piece = m.c.get(from);
    if (piece?.type === 'p' && (to[1] === '8' || to[1] === '1')) return promo(from, to);
    doUser({ from, to });
  }

  function promo(from, to) {
    const box = $('#plPromo');
    const color = P.match.user === 'w' ? 'white' : 'black';
    box.hidden = false;
    box.innerHTML = `<div class="pl-promo-in">${['q', 'r', 'b', 'n'].map(p => `<button data-p="${p}" aria-label="${{ q: 'Dame', r: 'Turm', b: 'Läufer', n: 'Springer' }[p]}"><i class="pc ${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[p]} ${color}"></i></button>`).join('')}<button class="pl-promo-x" data-p="">×</button></div>`;
    box.querySelectorAll('button').forEach(b => b.onclick = () => { box.hidden = true; if (!b.dataset.p) return sync(); doUser({ from, to, promotion: b.dataset.p }); });
  }

  function doUser(mv) {
    const m = P.match;
    m.startClock();
    const fenBefore = m.fen;
    const r = m.move(mv);
    if (!r) { sync(); if (m.result) end(m.result); return; }
    P.hint = null; P.cg.setShapes([]);
    sound(r);
    sync(); renderMoves(); renderPlayers();
    saveCurrent();
    if (P.opts.feedback || P.opts.evalbar) feedback(m.plies.length - 1, fenBefore);
    if (m.result) return end(m.result);
    next();
  }

  // Bot am Zug?
  async function next() {
    const m = P.match;
    startTimer();
    if (m.result) return;
    if (m.userToMove) {
      if (P.opts.feedback || P.opts.hints || P.opts.evalbar) evalFen(m.fen).catch(() => {}); // vorrechnen
      return;
    }
    const tok = P.token;
    P.thinking = true; renderPlayers();
    try {
      const t0 = Date.now();
      const ch = await chooseMove(m, P.bot, { book: P.book });
      if (tok !== P.token) return;
      const cands = ch.cands || [{ p: 1 }];
      const want = thinkTime(cands, { clockMs: m.timeLeft(m.bot), ply: m.plies.length, bot: P.bot });
      const wait = Math.max(0, want - (Date.now() - t0));
      if (wait) await new Promise(r => setTimeout(r, wait));
      if (tok !== P.token || m.result) return;
      // Hoffnungslos? Menschen geben auf
      if (ch.wdl && P.bot.kind !== 'max') {
        const exp = ch.wdl[0] + ch.wdl[1] / 2;
        P.botWdlLow = exp < 0.04 ? P.botWdlLow + 1 : 0;
        if (P.botWdlLow >= 3 && m.plies.length > 30 && materialEdge(m.c, m.user) >= 6) { P.thinking = false; chat(say('resign', P.bot)); return end(m.resign(m.bot)); }
      }
      m.startClock();
      const mv = m.move(ch.uci);
      P.thinking = false;
      if (!mv) { renderPlayers(); return; }
      sound(mv);
      sync(); renderMoves(); renderPlayers();
      saveCurrent();
      if (ch.why === 'blunder' && Math.random() < 0.5) chat(say('oops', P.bot));
      else if (mv.san.includes('+') && Math.random() < 0.25) chat(say('check', P.bot));
      if (m.result) return end(m.result);
      P.cg.playPremove();
      if (P.opts.feedback || P.opts.hints || P.opts.evalbar) evalFen(m.fen).catch(() => {});
      renderEval();
    } catch (e) {
      P.thinking = false;
      chat({ text: 'Der Bot konnte nicht rechnen: ' + (e?.message || e), sys: true });
      renderPlayers();
    }
  }

  function materialEdge(c, color) {
    const V = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    let s = 0;
    for (const row of c.board()) for (const p of row) if (p) s += (p.color === color ? 1 : -1) * V[p.type];
    return s;
  }

  // ---------- Bewertung (Feedback, Tipp, Balken) ----------
  const evalCache = new Map();
  function evalFen(fen) {
    const k = fen.split(' ').slice(0, 4).join(' ');
    if (!evalCache.has(k)) {
      const c = new Chess(fen);
      let p;
      if (c.isCheckmate()) p = Promise.resolve({ terminal: { cp: -10000 }, lines: [], depth: 99 });
      else if (c.isStalemate() || c.isInsufficientMaterial()) p = Promise.resolve({ terminal: { cp: 0 }, lines: [], depth: 99 });
      else p = getEngine().then(e => e.analyze(fen, { depth: 14, multipv: 2, movetime: 900 })).then(r => ({ depth: r.depth, lines: r.lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv.slice(0, 10), depth: l.depth })) }));
      p.catch(() => evalCache.delete(k));
      evalCache.set(k, p);
      if (evalCache.size > 400) evalCache.delete(evalCache.keys().next().value);
    }
    return evalCache.get(k);
  }

  async function feedback(i, fenBefore) {
    const tok = P.token;
    const ply = P.match.plies[i];
    const box = $('#plFb');
    if (box && P.opts.feedback) box.innerHTML = '<p class="muted small"><span class="pl-dots"></span> Prüfe deinen Zug …</p>';
    try {
      const [b, a] = await Promise.all([evalFen(fenBefore), evalFen(ply.fenAfter)]);
      if (tok !== P.token) return;
      const [cl] = classifyGame([ply], [b, a], null);
      P.fb[i] = { ...cl, san: ply.san };
      P.evals.set(i + 1, a);
      renderEval(a, ply.fenAfter);
      if (!P.opts.feedback || !box || P.match.plies.length <= i) return;
      const bestSan = cl.best && cl.best !== ply.uci ? sanOf(fenBefore, cl.best) : null;
      const bad = ['C', 'D', 'F', 'V'].includes(cl.cls);
      box.innerHTML = `<div class="pl-fbrow">${badge(cl.cls, 'big')}<div><b>${fig(ply.san)} ${esc(CLASSES[cl.cls].text)}</b>
        ${bestSan ? `<span class="muted small">${bad ? 'Besser war' : 'Engine-Zug'}: ${fig(bestSan)}</span>` : ''}
        <span class="muted small">Bewertung: ${fmtScore(scoreAfterForUser(a, ply.fenAfter))} aus deiner Sicht</span></div></div>
        ${bad && P.opts.takebacks ? '<button class="btn ghost sm" id="plRetry">Zurücknehmen und besser spielen</button>' : ''}`;
      $('#plRetry')?.addEventListener('click', takeback);
      if (bad && ['D', 'F'].includes(cl.cls) && Math.random() < 0.5) chat(say('userBlunder', P.bot));
      renderMoves();
    } catch {}
  }

  const sanOf = (fen, uci) => { try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; } };
  function scoreAfterForUser(ev, fen) {
    const s = ev.terminal || (ev.lines[0] ? { cp: ev.lines[0].cp, mate: ev.lines[0].mate } : { cp: 0 });
    const mover = fen.split(' ')[1];
    return mover === P.match.user ? s : flip(s);
  }

  async function renderEval(ev, fen) {
    const bar = $('#plEval');
    if (!bar || !P.opts.evalbar) return;
    if (!ev) { fen = P.match.fen; ev = await evalFen(fen).catch(() => null); if (!ev || fen !== P.match.fen) return; }
    const s = ev.terminal || (ev.lines[0] ? { cp: ev.lines[0].cp, mate: ev.lines[0].mate } : null);
    if (!s) return;
    const white = fen.split(' ')[1] === 'w' ? s : flip(s);
    const w = winProb(white);
    const flipped = (P.match.user === 'b') !== P.flipped;
    bar.classList.toggle('flipped', flipped);
    $('#plEvalFill').style.height = `${(flipped ? 1 - w : w) * 100}%`;
    const t = $('#plEvalTxt');
    t.textContent = fmtScore(white).replace('+', '');
    const whiteAhead = w >= 0.5;
    t.className = `evaltxt ${whiteAhead !== flipped ? 'et-bottom' : 'et-top'} ${whiteAhead ? 'onwhite' : 'onblack'}`;
  }

  async function hint() {
    const m = P.match;
    if (!m.userToMove) return;
    // Erst ein menschlicher Gedanke (Maia), beim zweiten Tippen der Engine-Zug
    if (!P.hint || P.hint.fen !== m.fen) {
      P.hint = { fen: m.fen, step: 0 };
    }
    const h = P.hint;
    try {
      if (h.step === 0) {
        const lvl = Math.min(1900, Math.max(1100, Math.round(((P.personal?.rating || 1500) + 200) / 100) * 100));
        const ch = await humanChoices(m.history(), lvl, 2);
        if (P.hint !== h) return;
        P.cg.setShapes(ch.slice(0, 1).map(c => ({ orig: c.uci.slice(0, 2), brush: 'human' })));
        chat({ text: `Tipp: Schau dir ${pieceName(m.c.get(ch[0].uci.slice(0, 2)))} auf ${ch[0].uci.slice(0, 2)} an. Nochmal tippen für den Engine-Zug.`, sys: true });
        h.step = 1;
      } else {
        const ev = await evalFen(m.fen);
        if (P.hint !== h) return;
        const best = ev.lines[0]?.pv[0];
        if (!best) return;
        P.cg.setShapes([{ orig: best.slice(0, 2), dest: best.slice(2, 4), brush: 'hint' }]);
        chat({ text: `Engine: ${sanOf(m.fen, best)} (${fmtScore({ cp: ev.lines[0].cp, mate: ev.lines[0].mate })})`, sys: true });
        h.step = 2;
      }
      P.hintsUsed = (P.hintsUsed || 0) + 1;
    } catch {}
  }
  const pieceName = p => (p ? { p: 'den Bauern', n: 'den Springer', b: 'den Läufer', r: 'den Turm', q: 'die Dame', k: 'den König' }[p.type] : 'die Figur');

  function takeback() {
    const m = P.match;
    if (!P.opts.takebacks || !m.plies.length) return;
    P.token++;
    P.thinking = false;
    const n = m.result ? (m.plies.at(-1).color === m.user ? 1 : 2) : m.c.turn() === m.user ? 2 : 1;
    if (n > m.plies.length || (n === 2 && m.plies.length < 2 && m.plies[0]?.color !== m.user)) { /* Bot hat begonnen */ }
    m.undo(Math.min(n, m.plies.length));
    // Wenn der Bot jetzt dran wäre (z. B. Bot begann), noch einen zurück
    if (!m.userToMove && m.plies.length) m.undo(1);
    P.takebacks = (P.takebacks || 0) + 1;
    P.fb.length = m.plies.length;
    $('#plEnd').hidden = true;
    P.cg.setShapes([]);
    sync(); renderMoves(); renderPlayers();
    $('#plFb') && ($('#plFb').innerHTML = '<p class="muted small">Zug zurückgenommen. Du bist dran.</p>');
    saveCurrent();
    next();
  }

  async function offerDraw() {
    const m = P.match;
    if (m.result || P.thinking) return;
    if (m.plies.length < 20) return chat(say('drawEarly', P.bot));
    let exp = 0.5;
    try {
      const ev = await evalFen(m.fen);
      const s = ev.terminal || { cp: ev.lines[0].cp, mate: ev.lines[0].mate };
      const forBot = m.turn === m.bot ? s : flip(s);
      exp = winProb(forBot);
    } catch {}
    if (exp <= 0.5) { chat(say('drawYes', P.bot)); end(m.draw()); }
    else chat(say('drawNo', P.bot));
  }

  // ---------- Uhr ----------
  function startTimer() {
    stopTimer();
    if (!P.match.clock || P.match.result) return;
    P.timer = setInterval(() => {
      if (!P.match || P.screen !== 'game') return stopTimer();
      if (P.match.checkFlag()) { P.token++; P.thinking = false; renderPlayers(); end(P.match.result); return; }
      renderClocks();
    }, 100);
  }
  function stopTimer() { if (P.timer) clearInterval(P.timer); P.timer = null; }

  function renderClocks() {
    const m = P.match;
    for (const c of ['w', 'b']) {
      const el = $(`#plClock-${c}`);
      if (!el) continue;
      const t = m.timeLeft(c);
      el.textContent = fmtClock(t);
      el.classList.toggle('on', !m.result && m.turn === c && m.turnStart != null);
      el.classList.toggle('low', t != null && t < 20000);
    }
  }

  function renderPlayers() {
    const m = P.match;
    const bottomIsUser = !P.flipped;
    const me = getMe() || 'Du';
    const userCard = `<div class="pinfo"><span class="pl-av me"><i>${esc(me.slice(0, 1).toUpperCase())}</i></span><span class="pname">${esc(me)}</span>${P.personal?.rating ? `<span class="pelo">(${P.personal.rating})</span>` : ''}</div><div class="pright">${m.clock ? `<span class="clock" id="plClock-${m.user}"></span>` : ''}</div>`;
    const botCard = `<div class="pinfo">${avatarHtml(P.bot)}<span class="pname">${esc(P.bot.name)}</span><span class="pelo">(${P.bot.elo >= 3000 ? 'max' : P.bot.elo})</span>${P.thinking ? '<span class="pl-think"><i></i><i></i><i></i></span>' : ''}</div><div class="pright">${m.clock ? `<span class="clock" id="plClock-${m.bot}"></span>` : ''}</div>`;
    $('#plBottom').innerHTML = bottomIsUser ? userCard : botCard;
    $('#plTop').innerHTML = bottomIsUser ? botCard : userCard;
    renderClocks();
  }

  function renderMoves() {
    const m = P.match, el = $('#plMoves');
    if (!el) return;
    let n = +m.startFen.split(' ')[5] || 1;
    let html = '';
    m.plies.forEach((p, i) => {
      if (p.color === 'w' || i === 0) html += `<span class="mvn">${n}.${p.color === 'b' ? '..' : ''}</span>`;
      const f = P.fb[i];
      html += `<span class="mv pl-mv ${i === m.plies.length - 1 ? 'cur' : ''}">${f && p.color === m.user && ['C', 'D', 'F', 'V', 'SS', 'SSS'].includes(f.cls) ? badge(f.cls) : ''}${fig(p.san)}</span>`;
      if (p.color === 'b') n++;
    });
    el.innerHTML = `<div class="pl-mvgrid">${html || '<span class="muted small">Noch keine Züge.</span>'}</div>`;
    el.scrollTop = el.scrollHeight;
  }

  function chat(msg) {
    if (!msg) return;
    P.chat.push(msg);
    if (P.chat.length > 4) P.chat.shift();
    renderChat();
  }
  function renderChat() {
    const el = $('#plChat');
    if (!el) return;
    const last = P.chat.at(-1);
    el.innerHTML = last ? `<p class="${last.sys ? 'sys' : ''}">${esc(last.text)}</p>` : '';
    el.hidden = !last;
  }

  // ---------- Ende ----------
  async function end(res) {
    stopTimer();
    P.thinking = false;
    const m = P.match;
    if (!res || P.ended === m) return;
    P.ended = m;
    sync(); renderPlayers();
    const score = m.userScore();
    // Bilanz
    if (score != null && !P.opts.noRecord) {
      const rec = record();
      const r = rec[P.bot.id] || { w: 0, d: 0, l: 0 };
      if (score === 1) r.w++; else if (score === 0) r.l++; else r.d++;
      rec[P.bot.id] = r;
      lsSet('playRecord', rec);
      if (P.bot.adaptive) { lsSet('playAdaptive', adaptElo(P.bot.elo, score)); P.personal = null; }
    }
    if (score === 1) chat(say('lose', P.bot)); else if (score === 0) chat(say('win', P.bot)); else if (score === 0.5) chat(say('draw', P.bot));
    // Genauigkeit: fehlende Bewertungen der eigenen Züge nachrechnen (kurz)
    const box = $('#plEnd');
    box.hidden = false;
    box.innerHTML = endHtml(score, res, null);
    wireEnd();
    lsSet('playCurrent', null);
    const id = hash(m.startFen + m.plies.map(p => p.uci).join(' ') + Date.now());
    const entry = { id, bot: { id: P.bot.id, name: P.bot.name, elo: P.bot.elo, color: P.bot.color, avatar: P.bot.avatar || null }, user: m.user, result: res.result, reason: res.reason, score, date: new Date().toLocaleDateString('de-DE'), plies: m.plies.length, acc: null, elo: P.bot.elo, hints: P.hintsUsed || 0, takebacks: P.takebacks || 0 };
    const pgn = m.pgn(pgnHeaders());
    P.lastPgn = pgn;
    if (!P.opts.noRecord && m.plies.length) {
      const list = games(); list.unshift(entry); lsSet('playGames', list.slice(0, 100));
      idbSet('play|' + id, { pgn, entry });
    }
    const result = { result: res.result, reason: res.reason, outcome: score == null ? 'aborted' : score === 1 ? 'win' : score === 0 ? 'loss' : 'draw', score, pgn, plies: m.plies.length, fen: m.fen, mistakes: null, accuracy: null };
    if (m.plies.some(p => p.color === m.user)) {
      const acc = await accuracy();
      if (P.ended !== m) return;
      if (acc) {
        result.accuracy = acc.acc; result.mistakes = acc.counts;
        if (!P.opts.noRecord) { const list = games(); const g = list.find(x => x.id === id); if (g) { g.acc = acc.acc; lsSet('playGames', list); } }
        if (!box.hidden) { box.innerHTML = endHtml(score, res, acc); wireEnd(); }
      }
    }
    const done = P.resolve; P.resolve = null;
    P.opts.onEnd?.(result);
    done?.(result);
  }

  function pgnHeaders() {
    const m = P.match, me = getMe() || 'Du';
    const botName = `${P.bot.name} (Bot)`;
    return {
      White: m.user === 'w' ? me : botName, Black: m.user === 'b' ? me : botName,
      ...(m.user === 'w' ? { BlackElo: P.bot.elo } : { WhiteElo: P.bot.elo }),
      ...(P.personal?.rating ? (m.user === 'w' ? { WhiteElo: P.personal.rating } : { BlackElo: P.personal.rating }) : {}),
    };
  }

  async function accuracy() {
    const m = P.match;
    const idx = m.plies.map((p, i) => (p.color === m.user ? i : -1)).filter(i => i >= 0);
    try {
      const cls = [];
      for (const i of idx) {
        if (P.fb[i]) { cls.push(P.fb[i]); continue; }
        const p = m.plies[i];
        const [b, a] = await Promise.all([evalFen(p.fen), evalFen(p.fenAfter)]);
        if (P.ended !== m) return null;
        const [c] = classifyGame([p], [b, a], null);
        P.fb[i] = { ...c, san: p.san };
        cls.push(c);
      }
      const plies = idx.map(i => m.plies[i]);
      const acc = gameAccuracy(cls, plies)[m.user];
      const counts = {};
      for (const c of cls) counts[c.cls] = (counts[c.cls] || 0) + 1;
      renderMoves();
      return { acc, counts };
    } catch { return null; }
  }

  function endHtml(score, res, acc) {
    const title = score == null ? 'Partie beendet' : score === 1 ? 'Gewonnen!' : score === 0 ? 'Verloren' : 'Remis';
    const counts = acc?.counts || {};
    return `<div class="pl-end-in ${score === 1 ? 'win' : score === 0 ? 'loss' : 'draw'}">
      <h2>${title}</h2><p class="muted">${esc(reasonName(res.reason))} · ${esc(res.result)}</p>
      ${acc ? `<div class="pl-endacc"><b>${acc.acc.toFixed(1)}</b><span>deine Genauigkeit</span></div>
        <div class="pl-endcls">${['S', 'A', 'B', 'C', 'D', 'F'].map(k => `<span>${badge(k)}<b>${(counts[k] || 0) + (k === 'S' ? (counts.SS || 0) + (counts.SSS || 0) + (counts.book || 0) : 0) + (k === 'F' ? counts.V || 0 : 0)}</b></span>`).join('')}</div>` : `<p class="muted small"><span class="pl-dots"></span> Genauigkeit wird berechnet …</p>`}
      <div class="pl-endbtns">
        ${openGame ? '<button class="btn primary" id="plAnalyse">Partie analysieren</button>' : ''}
        ${P.opts.retry !== false ? '<button class="btn ghost" id="plAgain">Revanche</button>' : ''}
        ${P.opts.returnTo ? '<button class="btn ghost" id="plBack">Zurück</button>' : '<button class="btn ghost" id="plOther">Anderer Gegner</button>'}
        <button class="linkbtn" id="plCloseEnd">Brett ansehen</button>
      </div></div>`;
  }

  function wireEnd() {
    $('#plAnalyse')?.addEventListener('click', () => analyse(P.lastPgn));
    $('#plAgain')?.addEventListener('click', () => {
      const o = P.opts;
      const user = o.keepSide ? P.match.user : P.match.user === 'w' ? 'b' : 'w';
      startGame({ ...o, match: null, user: o.startFen || o.fen !== START_FEN ? P.match.user : user, fen: P.match.startFen, pre: P.match.preSans, tc: P.match.tc ? { ...P.match.tc } : null, bot: resolveBot(P.bot.id) || P.bot });
    });
    $('#plOther')?.addEventListener('click', lobby);
    $('#plBack')?.addEventListener('click', () => show(P.opts.returnTo));
    $('#plCloseEnd')?.addEventListener('click', () => { $('#plEnd').hidden = true; });
  }

  function analyse(pgn) {
    if (!openGame || !pgn) return;
    openGame(pgn, { source: 'bot' });
  }

  async function openSaved(g) {
    const r = await idbGet('play|' + g.id);
    if (r?.pgn) analyse(r.pgn);
  }

  // ---------- Speichern / Fortsetzen ----------
  function saveCurrent() {
    if (!P.match || P.opts?.noRecord) return;
    if (P.match.result) { lsSet('playCurrent', null); return; }
    lsSet('playCurrent', { ...P.match.toJSON(), bot: P.bot.id, botObj: P.bot.id.startsWith('elo-') || ['twin', 'rival', 'adaptive'].includes(P.bot.id) ? P.bot : null, botName: P.bot.name, opts: { feedback: P.opts.feedback, hints: P.opts.hints, takebacks: P.opts.takebacks, evalbar: P.opts.evalbar, title: P.opts.title || null } }, true);
  }
  async function resume() {
    const s = lsGet('playCurrent', null);
    if (!s) return lobby();
    await personalBots();
    const bot = s.botObj || resolveBot(s.bot);
    if (!bot) { lsSet('playCurrent', null); return lobby(); }
    const match = Match.fromJSON(s);
    startGame({ ...s.opts, bot, match, user: s.user, fen: s.startFen, pre: s.pre, tc: s.tc });
  }

  // ---------- Stellungseditor ----------
  function editor(fen0) {
    stopTimer();
    P.screen = 'editor';
    const fen = fen0 || lsGet('playEditorFen', START_FEN);
    const parts = fen.split(' ');
    P.editor = { turn: parts[1] || 'w' };
    const spare = color => `<div class="pl-spare">${['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'].map(r => `<button class="pl-sp" data-role="${r}" data-color="${color}" aria-label="${r}"><i class="pc ${r} ${color}"></i></button>`).join('')}</div>`;
    root.innerHTML = `<div class="review plgame pleditor">
      <div class="boardcol">${spare('black')}
        <div class="boardwrap"><div class="boardbox"><div id="plboard" class="cg-wrap-host"></div></div></div>
        ${spare('white')}
      </div>
      <aside class="panel pl-panel pl-edpanel">
        <h2>Stellung aufbauen</h2>
        <p class="muted small">Figuren ziehen, von unten/oben aufs Brett holen, zum Entfernen vom Brett ziehen.</p>
        <div class="pl-opt"><label>Am Zug</label><div class="seg" id="plTurn"><button data-t="w" class="${P.editor.turn === 'w' ? 'on' : ''}">Weiß</button><button data-t="b" class="${P.editor.turn === 'b' ? 'on' : ''}">Schwarz</button></div></div>
        <div class="pl-row"><button class="btn ghost sm" id="plEStart">Grundstellung</button><button class="btn ghost sm" id="plEClear">Leeres Brett</button><button class="btn ghost sm" id="plEFlip">Drehen</button></div>
        <div class="pl-opt"><label>FEN</label><input id="plEFen" spellcheck="false"><p class="small" id="plEMsg"></p></div>
        <button class="btn primary big wide" id="plEPlay">Gegen einen Bot ausspielen</button>
        <button class="linkbtn" id="plEBack">Zur Übersicht</button>
      </aside></div>`;
    P.cg = Chessground($('#plboard'), {
      fen: parts[0], coordinates: true, orientation: 'white', movable: { free: true, color: 'both' },
      draggable: { deleteOnDropOff: true }, premovable: { enabled: false }, animation: { enabled: false },
      events: { change: updFen },
    });
    new ResizeObserver(() => P.cg?.redrawAll()).observe($('#plboard'));
    $$('#play .pl-sp').forEach(b => {
      const start = e => { e.preventDefault(); P.cg.dragNewPiece({ role: b.dataset.role, color: b.dataset.color }, e, true); };
      b.addEventListener('mousedown', start); b.addEventListener('touchstart', start, { passive: false });
    });
    $$('#plTurn button').forEach(b => b.onclick = () => { P.editor.turn = b.dataset.t; $$('#plTurn button').forEach(x => x.classList.toggle('on', x === b)); updFen(); });
    $('#plEStart').onclick = () => { P.cg.set({ fen: START_FEN.split(' ')[0] }); P.editor.turn = 'w'; updFen(); };
    $('#plEClear').onclick = () => { P.cg.set({ fen: '8/8/8/8/8/8/8/8' }); updFen(); };
    $('#plEFlip').onclick = () => P.cg.toggleOrientation();
    $('#plEFen').onchange = e => { const f = validFen(e.target.value) || (looksLikeBoard(e.target.value) ? e.target.value.trim() : null); if (f) { const p = f.split(' '); P.cg.set({ fen: p[0] }); if (p[1]) P.editor.turn = p[1]; updFen(); } };
    $('#plEBack').onclick = lobby;
    $('#plEPlay').onclick = () => { const f = editorFen(); if (!f.ok) return; lsSet('playEditorFen', f.fen); pickBotFor(f.fen); };
    updFen();
  }
  const looksLikeBoard = s => /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}/.test(String(s).trim());

  function editorFen() {
    const board = P.cg.getFen();
    // Rochaderechte nur, wenn König und Turm auf den Ausgangsfeldern stehen
    const sq = {};
    board.split('/').forEach((row, r) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { sq['abcdefgh'[f] + (8 - r)] = ch; f++; } } });
    let cr = '';
    if (sq.e1 === 'K') { if (sq.h1 === 'R') cr += 'K'; if (sq.a1 === 'R') cr += 'Q'; }
    if (sq.e8 === 'k') { if (sq.h8 === 'r') cr += 'k'; if (sq.a8 === 'r') cr += 'q'; }
    const fen = `${board} ${P.editor.turn} ${cr || '-'} - 0 1`;
    const kings = (board.match(/K/g) || []).length === 1 && (board.match(/k/g) || []).length === 1;
    let ok = kings && !!validFen(fen);
    let msg = kings ? '' : 'Jede Seite braucht genau einen König.';
    if (ok) {
      // Die Seite, die nicht am Zug ist, darf nicht im Schach stehen
      const other = fen.replace(` ${P.editor.turn} `, ` ${P.editor.turn === 'w' ? 'b' : 'w'} `);
      try { if (new Chess(other).inCheck()) { ok = false; msg = `${colorName(P.editor.turn === 'w' ? 'b' : 'w')} steht im Schach, ist aber nicht am Zug.`; } } catch {}
      if (/[pP]/.test(board.split('/')[0] + board.split('/')[7])) { ok = false; msg = 'Bauern dürfen nicht auf der ersten oder letzten Reihe stehen.'; }
    } else if (kings) msg = 'Diese Stellung ist nicht gültig.';
    return { fen, ok, msg };
  }
  function updFen() {
    const f = editorFen();
    const i = $('#plEFen'); if (i && document.activeElement !== i) i.value = f.fen;
    const m = $('#plEMsg'); if (m) { m.textContent = f.msg; m.className = 'small ' + (f.ok ? 'muted' : 'bad'); }
    const b = $('#plEPlay'); if (b) b.disabled = !f.ok;
  }

  function pickBotFor(fen) {
    const host = document.createElement('div');
    host.className = 'pl-modal';
    host.innerHTML = `<div class="pl-sheet"><button class="pl-x" aria-label="Schließen">×</button><h2>Gegen wen ausspielen?</h2><div class="pl-grid">${BOTS.map(b => botCard(b, null, false)).join('')}</div></div>`;
    document.body.appendChild(host);
    host.addEventListener('click', e => { if (e.target === host) host.remove(); });
    host.querySelector('.pl-x').onclick = () => host.remove();
    host.querySelectorAll('[data-bot]').forEach(b => b.onclick = () => { host.remove(); setup(resolveBot(b.dataset.bot), { start: 'fen', fen }); });
  }

  // ---------- Ton ----------
  let actx = null;
  function sound(mv) {
    if (!prefs().sound) return;
    try {
      actx ||= new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime, o = actx.createOscillator(), g = actx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(mv.captured ? 180 : 320, t);
      o.frequency.exponentialRampToValueAtTime(mv.captured ? 90 : 160, t + 0.08);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.13);
    } catch {}
  }

  // ---------- Öffentlich ----------
  /**
   * Aus einer Stellung gegen einen Bot weiterspielen (für Trainer, Lektionen, Analyse).
   * opts: { bot: id|Objekt, elo, side: 'w'|'b' (Standard: Seite am Zug), pre: [SAN], tc: {base,inc},
   *         feedback, hints, takebacks, evalbar, title, goal, returnTo, noRecord, onEnd(result) }
   * Gibt ein Promise mit { outcome: 'win'|'draw'|'loss'|'aborted', result, reason, score, pgn, plies, fen, accuracy, mistakes } zurück.
   */
  async function playFrom(fen, opts = {}) {
    const f = validFen(fen || START_FEN);
    if (!f) throw new Error('Ungültige Stellung');
    await personalBots().catch(() => {});
    const bot = resolveBot(opts.bot) || (opts.elo ? botForElo(opts.elo) : botForElo(P.personal?.rating || 1200));
    if (P.resolve) { const r = P.resolve; P.resolve = null; r({ outcome: 'aborted', result: '*', reason: 'aborted', score: null, pgn: null, plies: 0, fen: null }); }
    return new Promise(resolve => {
      P.resolve = resolve;
      const side = opts.side || f.split(' ')[1];
      startGame({ feedback: true, hints: true, takebacks: true, evalbar: false, retry: true, keepSide: true, ...opts, bot, fen: f, startFen: f, pre: opts.pre || [], user: side, tc: opts.tc || null });
    });
  }

  return {
    open() { if (P.screen === 'game' && P.match) { renderGame(); startTimer(); if (P.match.result) { $('#plEnd').hidden = false; $('#plEnd').innerHTML = endHtml(P.match.userScore(), P.match.result, null); wireEnd(); } else if (!P.match.userToMove && !P.thinking) next(); } else if (P.screen === 'editor') editor(); else lobby(); },
    playFrom,
    editor,
  };
}
