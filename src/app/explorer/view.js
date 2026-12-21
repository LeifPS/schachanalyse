// Explorer-Ansicht (#/explorer) und Explorer-Reiter im Analysebrett.
// Quellen: Spieler deiner Stärke (eigenes Buch je Wertungsband), deine eigenen Partien,
// Endspiel-Tablebase (≤ 7 Steine) und – falls im Worker freigeschaltet – Lichess live/Meister.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, esc, fig } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { query, queryAllBands, liveQuery, liveAvailable, BANDS, bandFor, meta, pct, scoreFor } from './index.js';
import { probe, inRange, LABEL, TONE, distText, bestMove } from './tablebase.js';
import { buildTree, lookup, compareWithBook } from './personal.js';
import { injectCss } from './style.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

// ---------- gemeinsame Bausteine ----------
let profileP = null, treeP = null;
async function profileData() {
  if (!profileP) profileP = import('../profile/index.js').then(async m => {
    const p = await m.cachedProfile().catch(() => null);
    const recs = await m.profileGames().catch(() => []);
    return { p, recs };
  }).catch(() => ({ p: null, recs: [] }));
  return profileP;
}
document.addEventListener('afterchess:profile', () => { profileP = null; treeP = null; });
async function myTree() {
  if (!treeP) treeP = profileData().then(({ recs }) => (recs.length ? buildTree(recs, { plies: 16 }) : null));
  return treeP;
}
// Startband: gewähltes Band, sonst aus der chess.com-Wertung im Profil
export async function defaultBand() {
  const saved = lsGet('explorerBand', null);
  if (saved != null) return saved;
  const { p } = await profileData();
  const r = p?.ratings?.[p?.mainTc]?.current ?? Object.values(p?.ratings || {}).find(x => x?.current)?.current;
  return r ? bandFor(r, 'chesscom') : 'all';
}
const bandLabel = b => (b === 'all' || b == null ? 'Alle' : BANDS[b]?.label);

function wdlBar(w, d, l) {
  const t = w + d + l || 1;
  const a = pct(w, t), b = pct(d, t), c = Math.max(0, 100 - a - b);
  return `<div class="xwdl" title="Weiß ${a} % · Remis ${b} % · Schwarz ${c} %"><i class="xw" style="width:${a}%">${a >= 12 ? a + '%' : ''}</i><i class="xd" style="width:${b}%">${b >= 12 ? b + '%' : ''}</i><i class="xb" style="width:${c}%">${c >= 12 ? c + '%' : ''}</i></div>`;
}
const fmtN = n => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' Mio.' : n >= 10000 ? Math.round(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',') + 'k' : String(n));

function movesTable(data, { turn, played, mine } = {}) {
  if (!data) return '<p class="muted small xpad">Diese Stellung ist nicht im Buch. Hier beginnt eigenes Denken.</p>';
  const rows = data.moves.slice(0, 14).map(m => {
    const best = data.moves.filter(x => x.games >= Math.max(20, data.total * 0.05)).sort((a, b) => scoreFor(b, turn) - scoreFor(a, turn))[0];
    const mark = [m.uci === played ? '<span class="xtag pl">Partie</span>' : '', mine?.has(m.uci) ? '<span class="xtag me">du</span>' : '', best && best.uci === m.uci ? '<span class="xtag top">bestes Ergebnis</span>' : ''].join('');
    return `<button class="xrow${m.uci === played ? ' played' : ''}" data-uci="${m.uci}"><span class="xsan">${fig(m.san, turn)}</span><span class="xn">${pct(m.games, data.total)}%<small>${fmtN(m.games)}</small></span>${wdlBar(m.white, m.draws, m.black)}<span class="xmarks">${mark}</span></button>`;
  }).join('');
  return `<div class="xtable">${rows}<div class="xrow xsum"><span class="xsan">Σ</span><span class="xn">${fmtN(data.total)}</span>${wdlBar(data.white, data.draws, data.black)}<span></span></div></div>`;
}

function personalTable(mine, turn) {
  if (!mine) return '<p class="muted small xpad">In deinen Partien kam diese Stellung noch nicht vor.</p>';
  return `<div class="xtable">${mine.moves.slice(0, 10).map(m => `<button class="xrow" data-uci="${m.uci}"><span class="xsan">${fig(m.san, turn)}</span><span class="xn">${m.games}<small>Partien</small></span>${wdlBar(m.win, m.draw, m.loss).replace('Weiß', 'Gewonnen').replace('Schwarz', 'Verloren')}<span class="xmarks">${Math.round(m.score * 100)} %${m.last?.url ? ` <a class="xlink" href="${esc(m.last.url)}" target="_blank" rel="noopener" title="Letzte Partie: gegen ${esc(m.last.opp)}">↗</a>` : ''}</span></button>`).join('')}</div>`;
}

function tbBlock(tb, turn) {
  if (!tb) return '<p class="muted small xpad">Tablebase gerade nicht erreichbar.</p>';
  const side = turn === 'w' ? 'Weiß' : 'Schwarz';
  const head = tb.checkmate ? 'Schachmatt' : tb.stalemate ? 'Patt' : tb.insufficient ? 'Remis (zu wenig Material)' : `${side} am Zug: ${LABEL[tb.category]}${tb.dtm ? ` · Matt in ${Math.ceil(Math.abs(tb.dtm) / 2)}` : ''}`;
  return `<div class="xtb ${TONE[tb.category] || 'draw'}"><b>${head}</b></div><div class="xtable">${tb.moves.slice(0, 16).map(m =>
    `<button class="xrow tb" data-uci="${m.uci}"><span class="xsan">${fig(m.san, turn)}</span><span class="xres ${TONE[m.wdl]}">${LABEL[m.wdl]}</span><span class="muted small">${distText(m)}</span></button>`).join('')}</div>`;
}

const pick = (root, fn) => root.querySelectorAll('[data-uci]').forEach(b => b.addEventListener('click', e => { if (e.target.closest('a')) return; fn(b.dataset.uci); }));

// ---------- Explorer-Reiter im Analysebrett ----------
// api: { curFen, playedNext: () => uci|null, play(uci), setPtab, onPosition(fn) }
export function initReviewTab(api) {
  injectCss();
  const tabs = document.querySelector('#view-review .ptabs');
  const panel = document.querySelector('#view-review .panel');
  if (!tabs || !panel || $('#xpane')) return;
  const tab = document.createElement('button');
  tab.className = 'ptab'; tab.dataset.ptab = 'explorer'; tab.textContent = 'Explorer';
  tabs.appendChild(tab);
  const pane = document.createElement('div');
  pane.className = 'ppane'; pane.dataset.ppane = 'explorer'; pane.id = 'xpane'; pane.hidden = true;
  panel.appendChild(pane);
  tab.onclick = () => { api.setPtab('explorer'); render(); };
  let band = null, token = 0;
  async function render() {
    if (pane.hidden) return;
    if (band == null) band = await defaultBand();
    const t = ++token, fen = api.curFen();
    const turn = fen.split(' ')[1];
    const [book, tb, tree] = await Promise.all([query(fen, band), inRange(fen) ? probe(fen) : null, myTree()]);
    if (t !== token) return;
    const myColor = await myColorFor();
    const mine = tree ? lookup(tree, fen, myColor) : null;
    const played = api.playedNext();
    const playedRow = book && played ? book.moves.find(m => m.uci === played) : null;
    let note = '';
    if (played && book) note = playedRow
      ? `In der Partie: <b>${fig(playedRow.san, turn)}</b> – spielen ${pct(playedRow.games, book.total)} % der Spieler (${esc(bandLabel(band))}).`
      : `In der Partie wurde hier das Buch verlassen.`;
    pane.innerHTML = `<div class="xbands">${bandChips(band)}</div>
      ${note ? `<p class="small xpad xnote">${note}</p>` : ''}
      ${inRange(fen) ? `<h4 class="xh">Endspiel-Tablebase</h4>${tbBlock(tb, turn)}` : ''}
      <h4 class="xh">Spieler deiner Stärke</h4>${movesTable(book, { turn, played, mine: new Set(mine?.moves.map(m => m.uci)) })}
      ${mine ? `<h4 class="xh">Deine Partien</h4>${personalTable(mine, turn)}` : ''}
      <p class="muted small xpad"><a href="#/explorer" data-xopen>Im großen Explorer öffnen</a></p>`;
    pane.querySelectorAll('[data-band]').forEach(b => b.onclick = () => { band = b.dataset.band === 'all' ? 'all' : +b.dataset.band; lsSet('explorerBand', band); render(); });
    pane.querySelector('[data-xopen]').onclick = e => { e.preventDefault(); openExplorerAt(fen); };
    pick(pane, uci => { api.play(uci); api.setPtab('explorer'); });
  }
  let myColorP = null;
  async function myColorFor() {
    myColorP ||= import('../core/me.js').then(m => m.getMe().toLowerCase()).catch(() => '');
    const me = await myColorP;
    const g = api.game?.();
    if (!g || !me) return null;
    return g.white?.name?.toLowerCase() === me ? 'white' : g.black?.name?.toLowerCase() === me ? 'black' : null;
  }
  api.onPosition(render);
}

function bandChips(band) {
  return [['all', 'Alle'], ...BANDS.map(b => [b.id, b.label])].map(([id, l]) =>
    `<button class="chip${String(band) === String(id) ? ' on' : ''}" data-band="${id}">${l}</button>`).join('');
}

// ---------- großer Explorer ----------
let openAt = null;
export function openExplorerAt(fen) { openAt = fen; location.hash = '#/explorer'; }

export function initExplorerPage({ openings = () => null, show } = {}) {
  injectCss();
  let root = $('#explorerView');
  if (!root) {
    const sec = document.createElement('section');
    sec.className = 'view'; sec.id = 'view-explorer'; sec.hidden = true;
    sec.innerHTML = '<div class="xpage" id="explorerView"></div>';
    document.querySelector('main')?.appendChild(sec);
    root = $('#explorerView');
  }
  const X = { fen: START, hist: [], src: 'book', band: null, color: lsGet('explorerColor', 'white'), orient: 'white', cg: null, token: 0, practice: null, db: 'lichess' };

  function skeleton() {
    root.innerHTML = `
      <div class="xhead"><div><p class="eyebrow">Eröffnungen & Endspiele</p><h1>Explorer</h1>
        <p class="muted">Was Spieler deiner Stärke hier ziehen, wie es ausgeht, was du selbst spielst – und im Endspiel die perfekte Antwort.</p></div></div>
      <div class="xgrid">
        <div class="xboardcol">
          <div class="xboard"><div id="xBoard"></div></div>
          <div class="xctl">
            <button class="btn ghost sm" id="xStart" title="Grundstellung">⟲ Start</button>
            <button class="btn ghost sm" id="xBack" title="Zug zurück (←)">← Zurück</button>
            <button class="btn ghost sm" id="xFlip" title="Brett drehen">⇅ Drehen</button>
            <button class="btn ghost sm" id="xFenBtn">FEN</button>
          </div>
          <div class="xfen" id="xFenBox" hidden><input id="xFen" spellcheck="false" placeholder="FEN einfügen, z. B. ein Endspiel"><button class="btn primary sm" id="xFenGo">Laden</button></div>
          <div class="xpath" id="xPath"></div>
          <div class="xopen muted small" id="xOpening"></div>
        </div>
        <div class="xside card">
          <div class="seg xsrc" id="xSrc"></div>
          <div id="xBody"></div>
          <p class="muted small xfoot" id="xFoot"></p>
        </div>
      </div>`;
    X.cg = Chessground($('#xBoard'), {
      fen: X.fen, orientation: X.orient, coordinates: true,
      movable: { free: false, showDests: true, color: 'white', events: { after: (o, d) => userMove(o, d) } },
      drawable: { enabled: true, brushes: { x1: { key: 'x1', color: '#f2b53a', opacity: 0.85, lineWidth: 12 }, x2: { key: 'x2', color: '#8b7cff', opacity: 0.6, lineWidth: 9 } } },
    });
    $('#xStart').onclick = () => { X.practice = null; setFen(START, []); };
    $('#xBack').onclick = back;
    $('#xFlip').onclick = () => { X.orient = X.orient === 'white' ? 'black' : 'white'; X.cg.set({ orientation: X.orient }); };
    $('#xFenBtn').onclick = () => { const b = $('#xFenBox'); b.hidden = !b.hidden; $('#xFen').value = X.fen; };
    $('#xFenGo').onclick = () => {
      const f = $('#xFen').value.trim();
      try { new Chess(f); } catch { $('#xFen').classList.add('bad'); return; }
      $('#xFen').classList.remove('bad'); $('#xFenBox').hidden = true; X.practice = null; setFen(f, []);
    };
    document.addEventListener('keydown', e => {
      if ($('#view-explorer')?.hidden || e.target.closest('input,textarea')) return;
      if (e.key === 'ArrowLeft') { back(); e.preventDefault(); }
    });
  }

  function back() {
    if (!X.hist.length) return;
    const h = X.hist.slice(0, -1);
    const prev = X.hist.at(-1).before;
    X.practice = null;
    setFen(prev, h);
  }
  function dests(c) {
    const m = new Map();
    for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); }
    return m;
  }
  function setFen(fen, hist) {
    X.fen = fen; X.hist = hist;
    const c = new Chess(fen);
    const turn = c.turn() === 'w' ? 'white' : 'black';
    const last = hist.at(-1);
    X.cg.set({ fen, turnColor: turn, lastMove: last ? [last.uci.slice(0, 2), last.uci.slice(2, 4)] : undefined, check: c.inCheck() ? turn : false,
      movable: { color: c.isGameOver() || (X.practice && X.practice.side !== c.turn()) ? undefined : turn, dests: dests(c) } });
    X.cg.setAutoShapes([]);
    renderPath(); renderSide();
  }
  function play(uci) {
    const c = new Chess(X.fen);
    let m;
    try { m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || (/[18]$/.test(uci.slice(2, 4)) && c.get(uci.slice(0, 2))?.type === 'p' ? 'q' : undefined) }); } catch { return setFen(X.fen, X.hist); }
    setFen(c.fen(), [...X.hist, { uci: m.lan, san: m.san, color: m.color, before: X.fen }]);
    if (X.practice) practiceReply();
  }
  function userMove(o, d) { play(o + d); }

  function renderPath() {
    const start = X.hist[0] ? new Chess(X.hist[0].before) : new Chess(X.fen);
    let no = +start.fen().split(' ')[5];
    const html = X.hist.map((h, i) => {
      const pre = h.color === 'w' ? `<b>${no}.</b>` : i === 0 ? `<b>${no}…</b>` : '';
      if (h.color === 'b') no++;
      return `${pre}<button class="xpm" data-i="${i}">${fig(h.san, h.color)}</button>`;
    }).join(' ');
    $('#xPath').innerHTML = html || '<span class="muted small">Ziehe auf dem Brett oder klicke einen Zug in der Liste.</span>';
    $('#xPath').querySelectorAll('.xpm').forEach(b => b.onclick = () => { const i = +b.dataset.i; X.practice = null; const c = new Chess(X.hist[i].before); c.move(X.hist[i].san); setFen(c.fen(), X.hist.slice(0, i + 1)); });
    const ops = openings();
    let name = null;
    if (ops) { for (let i = X.hist.length; i >= 0 && !name; i--) { const f = i === X.hist.length ? X.fen : X.hist[i]?.before; if (f) name = ops[f.split(' ').slice(0, 3).join(' ')]; } }
    $('#xOpening').textContent = name ? `${name[0]} · ${name[1]}` : '';
  }

  async function renderSide() {
    const t = ++X.token, fen = X.fen, turn = fen.split(' ')[1];
    const tbOn = inRange(fen);
    const live = await liveAvailable();
    const srcs = [['book', 'Deine Stärke'], ['bands', 'Alle Stärken'], ['mine', 'Deine Partien']];
    if (live) srcs.push(['live', 'Lichess live']);
    if (tbOn) srcs.unshift(['tb', 'Tablebase']);
    if (tbOn && X.src !== 'tb' && !X.srcPicked) X.src = 'tb';
    if (!tbOn && X.src === 'tb') X.src = 'book';
    $('#xSrc').innerHTML = srcs.map(([k, l]) => `<button class="${X.src === k ? 'on' : ''}" data-src="${k}">${l}</button>`).join('');
    $('#xSrc').querySelectorAll('button').forEach(b => b.onclick = () => { X.src = b.dataset.src; X.srcPicked = true; renderSide(); });
    const body = $('#xBody');
    body.innerHTML = '<div class="xwait"><div class="spinner"></div></div>';
    if (X.band == null) X.band = await defaultBand();
    let html = '', shapes = [];
    if (X.src === 'tb') {
      const tb = await probe(fen);
      if (t !== X.token) return;
      html = tbBlock(tb, turn);
      if (tb?.moves?.[0]) shapes.push({ orig: tb.moves[0].uci.slice(0, 2), dest: tb.moves[0].uci.slice(2, 4), brush: 'x1' });
      html += X.practice
        ? `<div class="xprac"><b>Ausspielen gegen die Tablebase</b><p class="small muted">${X.practice.msg || 'Du bist am Zug.'}</p><button class="btn ghost sm" id="xPracStop">Beenden</button></div>`
        : (tb && !tb.checkmate && !tb.stalemate ? `<button class="btn primary wide" id="xPrac">Gegen perfekte Verteidigung ausspielen</button><p class="muted small">Du spielst ${turn === 'w' ? 'Weiß' : 'Schwarz'}, die Tablebase antwortet immer mit dem besten Zug. Ziel: ${LABEL[tb.category] === 'Gewinn' ? 'gewinnen' : LABEL[tb.category] === 'Remis' ? 'das Remis halten' : 'so lange wie möglich halten'}.</p>` : '');
    } else if (X.src === 'book') {
      const [book, tree] = await Promise.all([query(fen, X.band), myTree()]);
      if (t !== X.token) return;
      const mine = tree ? lookup(tree, fen, X.color) : null;
      html = `<div class="xbands">${bandChips(X.band)}</div>${movesTable(book, { turn, mine: new Set(mine?.moves.map(m => m.uci)) })}`;
      const myTurn = (X.color === 'white') === (turn === 'w');
      const cmp = myTurn ? compareWithBook(mine, book, turn) : null;
      if (cmp && cmp.gap != null && cmp.gap >= 0.04 && cmp.bookBest.uci !== cmp.yours.uci) {
        html += `<div class="xtip"><b>Tipp:</b> Du spielst hier meist ${fig(cmp.yours.san, turn)} (${cmp.yours.games}×). Spieler deiner Stärke holen mit ${fig(cmp.bookBest.san, turn)} ${Math.round(cmp.gap * 100)} Prozentpunkte mehr.</div>`;
      } else if (cmp && cmp.rare) {
        html += `<div class="xtip"><b>Selten:</b> ${fig(cmp.yours.san, turn)} spielt hier kaum jemand deiner Stärke – gut, wenn du es kennst, sonst ein Kandidat für die Repertoire-Werkstatt.</div>`;
      }
      if (book?.moves[0]) shapes.push(...book.moves.slice(0, 3).map((m, i) => ({ orig: m.uci.slice(0, 2), dest: m.uci.slice(2, 4), brush: i ? 'x2' : 'x1' })));
    } else if (X.src === 'bands') {
      const all = await queryAllBands(fen);
      if (t !== X.token) return;
      html = bandsCompare(all, turn);
    } else if (X.src === 'mine') {
      const tree = await myTree();
      if (t !== X.token) return;
      const mine = tree ? lookup(tree, fen, X.color) : null;
      html = `<div class="seg xcol"><button class="${X.color === 'white' ? 'on' : ''}" data-col="white">Mit Weiß</button><button class="${X.color === 'black' ? 'on' : ''}" data-col="black">Mit Schwarz</button></div>`
        + (tree ? personalTable(mine, turn) : '<p class="muted small xpad">Lade zuerst dein Spielerprofil (Profil → chess.com), dann siehst du hier deine eigenen Eröffnungen.</p>');
      if (mine?.moves[0]) shapes.push({ orig: mine.moves[0].uci.slice(0, 2), dest: mine.moves[0].uci.slice(2, 4), brush: 'x1' });
    } else if (X.src === 'live') {
      html = `<div class="seg xdb"><button class="${X.db === 'lichess' ? 'on' : ''}" data-db="lichess">Lichess (${esc(bandLabel(X.band))})</button><button class="${X.db === 'masters' ? 'on' : ''}" data-db="masters">Meister</button></div>`;
      const r = await liveQuery(fen, X.band, { db: X.db });
      if (t !== X.token) return;
      html += movesTable(r, { turn });
      if (r?.topGames?.length) html += `<h4 class="xh">Meisterpartien</h4><div class="xgames">${r.topGames.map(g => `<a href="https://lichess.org/${esc(g.id)}" target="_blank" rel="noopener">${esc(g.white?.name)} (${g.white?.rating}) – ${esc(g.black?.name)} (${g.black?.rating}) <span class="muted">${esc(g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½')} · ${esc(g.year || '')}</span></a>`).join('')}</div>`;
    }
    body.innerHTML = html;
    X.cg.setAutoShapes(X.practice ? [] : shapes);
    body.querySelectorAll('[data-band]').forEach(b => b.onclick = () => { X.band = b.dataset.band === 'all' ? 'all' : +b.dataset.band; lsSet('explorerBand', X.band); renderSide(); });
    body.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { X.color = b.dataset.col; lsSet('explorerColor', X.color); renderSide(); });
    body.querySelectorAll('[data-db]').forEach(b => b.onclick = () => { X.db = b.dataset.db; renderSide(); });
    $('#xPrac')?.addEventListener('click', () => { X.practice = { side: turn, start: null, msg: '' }; startPractice(); });
    $('#xPracStop')?.addEventListener('click', () => { X.practice = null; setFen(X.fen, X.hist); });
    if (!X.practice) pick(body, uci => play(uci));
    const m = await meta();
    $('#xFoot').innerHTML = X.src === 'tb' ? 'Syzygy-Tablebase über Lichess (bis 7 Steine).'
      : m ? `Buch: ${fmtN(m.games)} gewertete Partien (Blitz bis klassisch), ${esc(m.source)}. Bänder nach Lichess-Wertung; deine chess.com-Wertung wird umgerechnet.` : '';
  }
  async function startPractice() {
    const tb = await probe(X.fen);
    X.practice.start = tb?.category;
    X.practice.msg = `Ausgangslage: ${LABEL[tb?.category] || 'unbekannt'}. Du bist am Zug.`;
    setFen(X.fen, X.hist);
  }
  async function practiceReply() {
    const p = X.practice;
    const tb = await probe(X.fen);
    if (!X.practice || !tb) return;
    // Ergebnis aus Sicht des Übenden: tb ist aus Sicht des Gegners (er ist am Zug)
    const mine = { win: 'loss', loss: 'win', 'cursed-win': 'blessed-loss', 'blessed-loss': 'cursed-win', draw: 'draw', 'maybe-win': 'maybe-loss', 'maybe-loss': 'maybe-win', unknown: 'unknown' }[tb.category];
    const rank = { win: 3, 'maybe-win': 3, 'cursed-win': 2, draw: 1, 'blessed-loss': 1, unknown: 1, 'maybe-loss': 0, loss: 0 };
    if (tb.checkmate) { p.msg = '<b>Schachmatt!</b> Geschafft.'; return setFen(X.fen, X.hist); }
    if (tb.stalemate || tb.insufficient) { p.msg = rank[p.start] >= 2 ? 'Remis – der Gewinn ist dir entwischt. Zurück und nochmal?' : 'Remis gehalten.'; return setFen(X.fen, X.hist); }
    if ((rank[mine] ?? 1) < (rank[p.start] ?? 1)) p.msg = `<b>Ungenau:</b> jetzt nur noch ${LABEL[mine]}. Nimm den Zug mit „Zurück“ zurück und versuch es nochmal.`;
    else p.msg = `Gut – weiterhin ${LABEL[mine]}.`;
    const u = await bestMove(X.fen);
    if (!X.practice || !u) return setFen(X.fen, X.hist);
    setTimeout(() => {
      const c = new Chess(X.fen);
      const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      setFen(c.fen(), [...X.hist, { uci: m.lan, san: m.san, color: m.color, before: X.fen }]);
      if (c.isGameOver()) { p.msg = c.isCheckmate() ? 'Die Tablebase hat dich mattgesetzt.' : 'Remis.'; setFen(X.fen, X.hist); }
    }, 350);
  }

  function bandsCompare(all, turn) {
    if (!all) return '<p class="muted small xpad">Diese Stellung ist nicht im Buch.</p>';
    const ucis = [...new Set(all.flatMap(b => b.moves.slice(0, 4).map(m => m.uci)))].slice(0, 6);
    const sanOf = u => all.flatMap(b => b.moves).find(m => m.uci === u)?.san || u;
    const head = `<tr><th>Zug</th>${all.map(b => `<th>${esc(b.band.label)}</th>`).join('')}</tr>`;
    const rows = ucis.map(u => `<tr><td><button class="xlinkbtn" data-uci="${u}">${fig(sanOf(u), turn)}</button></td>${all.map(b => {
      const m = b.moves.find(x => x.uci === u);
      if (!m || !b.total) return '<td class="muted">–</td>';
      const s = Math.round(scoreFor(m, turn) * 100);
      return `<td><b>${pct(m.games, b.total)} %</b><small class="${s >= 55 ? 'good' : s <= 45 ? 'bad' : ''}">${s} % Punkte</small></td>`;
    }).join('')}</tr>`).join('');
    return `<p class="small muted xpad">Wie oft wird welcher Zug gespielt – und wie viele Punkte holt die ziehende Seite damit? So siehst du, welche Züge erst auf höherem Niveau funktionieren.</p>
      <div class="xbandtab"><table>${head}${rows}<tr class="muted"><td>Partien</td>${all.map(b => `<td>${fmtN(b.total)}</td>`).join('')}</tr></table></div>`;
  }

  let built = false;
  return {
    open() {
      if (!built) { skeleton(); built = true; setFen(START, []); }
      if (openAt) { const f = openAt; openAt = null; X.practice = null; setFen(f, []); }
      requestAnimationFrame(() => X.cg?.redrawAll());
    },
    at(fen) { openAt = fen; show?.('explorer'); },
  };
}
