import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { EnginePool, ENGINES, defaultEngine } from './engine.js';
import { CLASSES, ORDER, fmtScore, winProb, flip } from './classify.js';
import { gameFromPgn, gameFromFen, addMove, analyzeGame, review, fens, whiteScore } from './game.js';
import { badge, esc, fig, $, $$, drawGraph, timeAgo, avatar, isCCGame, flag } from './ui.js';
import * as cc from './chesscom.js';
import { lsGet, lsSet, idbGet, idbSet, findAnalysis, migrate } from './store.js';
import { initStats } from './stats.js';
import { SAMPLE } from './sample.js';
import { tagGame, mySide, MOTIVES, saveGameTags } from './tags.js';
import { initTrain } from './train.js';
import { initOpenings } from './openings.js';
import { initPath } from './path.js';
import { initProgress } from './progress.js';
import { initToday } from './today.js';
import { explainBox } from './explain.js';

const DEPTHS = [
  { d: 14, name: 'Schnell', note: 'max. 0,4 s pro Stellung' },
  { d: 18, name: 'Standard', note: 'max. 1 s pro Stellung' },
  { d: 22, name: 'Gründlich', note: 'max. 2,5 s pro Stellung' },
  { d: 26, name: 'Maximum', note: 'max. 6 s pro Stellung' },
];

// Frei lizenzierte Figurensets (aus lichess-org/lila, siehe README)
const PIECES = [
  { id: 'staunty', name: 'Staunty', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'gioco', name: 'Gioco', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'maestro', name: 'Maestro', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'cardinal', name: 'Cardinal', by: 'sadsnake1', lic: 'CC BY-NC-SA 4.0' },
  { id: 'caliente', name: 'Caliente', by: 'avi', lic: 'CC BY-NC-SA 4.0' },
  { id: 'california', name: 'California', by: 'Jerry S.', lic: 'CC BY-NC-SA 4.0' },
  { id: 'chessnut', name: 'Chessnut', by: 'Alexis Luengas', lic: 'Apache 2.0' },
  { id: 'cburnett', name: 'Klassisch', by: 'Colin M. L. Burnett', lic: 'GPL 2+' },
];
const pieceSet = () => PIECES.find(p => p.id === lsGet('pieces', 'staunty')) || PIECES[0];
document.body.dataset.pieces = pieceSet().id;

const S = {
  engineKind: lsGet('engine', defaultEngine()),
  depth: lsGet('depth', 18),
  engine: null, openings: null,
  game: null, evals: [], rv: null, cur: 0,
  orient: 'white', arrow: lsGet('arrow', true),
  gen: 0, analyzing: false,
  vari: null, // { base, moves:[{uci,san,fen,from,to}], idx }
  live: { token: 0, lines: null, fen: null },
  varEval: new Map(),
};
if (S.engineKind === 'full' && !self.crossOriginIsolated) S.engineKind = 'lite';

// ---------- Engine ----------
export function getEngine(onProgress) {
  if (!S.engine) {
    S.engine = new EnginePool(S.engineKind);
    setChip('loading');
  }
  return S.engine.start(onProgress).then(() => { setChip('ready'); return S.engine; })
    .catch(e => { setChip('error'); throw e; });
}
function setChip(state) {
  const chip = $('#engineChip');
  chip.dataset.state = state;
  $('#engineName').textContent = ENGINES[S.engineKind].name + (state === 'loading' ? ' lädt …' : '');
  chip.title = state === 'ready' ? `${ENGINES[S.engineKind].name} · ${S.engine.count} Engine(s), ${S.engine.threads} Threads · Tiefe ${S.depth}` : 'Engine-Einstellungen';
}
export const settings = () => ({ depth: S.depth, kind: S.engineKind });

// ---------- Ansichten ----------
function show(view) {
  for (const v of ['start', 'review', 'stats', 'today', 'train', 'path', 'progress', 'openings']) $(`#view-${v}`).hidden = v !== view;
  $$('.navbtn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
  if (view === 'review') requestAnimationFrame(() => { cg?.redrawAll(); renderGraph(); });
  if (view === 'stats') statsApi.open();
  if (view === 'train') trainApi.open();
  if (view === 'openings') openApi.show();
  if (view === 'path') pathApi.open();
  if (view === 'progress') progressApi.open();
  if (view === 'today') todayApi.open();
  document.body.dataset.view = view;
}
$$('.navbtn').forEach(b => b.onclick = () => show(b.dataset.view));
$('#homeLink').onclick = e => { e.preventDefault(); show('start'); };

// Tabs im Import
$$('.tab').forEach(t => t.onclick = () => {
  $$('.tab').forEach(x => x.classList.toggle('active', x === t));
  $$('.tabpane').forEach(p => p.hidden = p.dataset.pane !== t.dataset.tab);
});
$$('.ptab').forEach(t => t.onclick = () => setPtab(t.dataset.ptab));
function setPtab(name) {
  $$('.ptab').forEach(x => x.classList.toggle('active', x.dataset.ptab === name));
  $$('.ppane').forEach(p => p.hidden = p.dataset.ppane !== name);
}

// Legende auf der Startseite
$('#legend').innerHTML = ORDER.map(k => `<span class="lg">${badge(k)}<span>${CLASSES[k].name}</span></span>`).join('');

// ---------- Brett ----------
const cg = Chessground($('#board'), {
  coordinates: true,
  animation: { enabled: true, duration: 180 },
  highlight: { lastMove: true, check: true },
  movable: { free: false, showDests: true, events: { after: (o, d) => onUserMove(o, d) } },
  premovable: { enabled: false },
  drawable: {
    enabled: true, visible: true,
    brushes: {
      best: { key: 'best', color: '#3d8bfd', opacity: 0.85, lineWidth: 11 },
      alt: { key: 'alt', color: '#81b64c', opacity: 0.7, lineWidth: 9 },
    },
  },
});
new ResizeObserver(() => { cg.redrawAll(); renderOverlay(); }).observe($('#board'));

function dests(fen) {
  const c = new Chess(fen);
  const m = new Map();
  for (const mv of c.moves({ verbose: true })) {
    if (!m.has(mv.from)) m.set(mv.from, []);
    m.get(mv.from).push(mv.to);
  }
  return m;
}

function curFen() {
  if (S.vari && S.vari.idx > 0) return S.vari.moves[S.vari.idx - 1].fen;
  return fens(S.game)[S.vari ? S.vari.base : S.cur];
}

function updateBoard() {
  const fen = curFen();
  const c = new Chess(fen);
  let last;
  if (S.vari && S.vari.idx > 0) { const m = S.vari.moves[S.vari.idx - 1]; last = [m.from, m.to]; }
  else { const pi = (S.vari ? S.vari.base : S.cur) - 1; if (pi >= 0) last = [S.game.plies[pi].from, S.game.plies[pi].to]; }
  const turn = c.turn() === 'w' ? 'white' : 'black';
  // Zielfeld immer leicht in der Farbe der Zugbewertung einfärben
  const mi = moveInfo();
  const hi = mi && (mi.cls === 'SS' || mi.cls === 'SSS') ? mi : null;
  const heroKey = hi ? `${S.vari ? 'v' + S.vari.idx : S.cur}|${hi.cls}|${hi.to}` : '';
  const fresh = heroKey && heroKey !== S.lastHero;
  S.lastHero = heroKey;
  cg.set({
    fen, orientation: S.orient, turnColor: turn, lastMove: last, check: c.inCheck() ? turn : false,
    movable: { color: c.isGameOver() ? undefined : turn, dests: dests(fen) },
    highlight: { lastMove: true, check: true, custom: mi ? new Map([[mi.to, `tint-${mi.cls}${fresh ? ' fresh' : ''}`]]) : new Map() },
  });
  setShapes();
  renderOverlay();
  renderEval();
}

function setShapes() {
  const shapes = [];
  if (S.arrow && !S.vari && S.rv?.classes && S.cur > 0) {
    const c = S.rv.classes[S.cur - 1];
    if (c && !['S', 'SS', 'SSS', 'book'].includes(c.cls) && c.best) shapes.push({ orig: c.best.slice(0, 2), dest: c.best.slice(2, 4), brush: 'best' });
  }
  if (S.arrow && S.vari && S.live.lines?.[0]) {
    const u = S.live.lines[0].pv[0];
    if (u) shapes.push({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: 'alt' });
  }
  cg.setAutoShapes(shapes);
}

function sqPos(key) {
  const f = key.charCodeAt(0) - 97, r = +key[1] - 1;
  return S.orient === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}
// Bewertung und Zielfeld des aktuell gezeigten Zuges: { cls, to } oder null
function moveInfo() {
  let cls, to;
  if (S.vari && S.vari.idx > 0) { const m = S.vari.moves[S.vari.idx - 1]; cls = m.cls; to = m.to; }
  else if (!S.vari && S.cur > 0 && S.rv?.classes) { cls = S.rv.classes[S.cur - 1].cls; to = S.game.plies[S.cur - 1].to; }
  return cls && to ? { cls, to } : null;
}

function renderOverlay() {
  const ov = $('#overlay');
  let html = '';
  let cls, to;
  if (S.vari && S.vari.idx > 0) { const m = S.vari.moves[S.vari.idx - 1]; cls = m.cls; to = m.to; }
  else if (!S.vari && S.cur > 0 && S.rv?.classes) { cls = S.rv.classes[S.cur - 1].cls; to = S.game.plies[S.cur - 1].to; }
  const key = `${S.vari ? 'v' + S.vari.idx : S.cur}|${cls}|${to}|${S.orient}`;
  if (cls && to) {
    const p = sqPos(to);
    const pos = `left:${p.x * 12.5}%;top:${p.y * 12.5}%`;
    // Großartig/Brillant: Feld kräftig einfärben, großes Zeichen in der Mitte,
    // das dann in die Ecke wandert und dort zum Kreis wird
    const hero = cls === 'SS' || cls === 'SSS';
    // Farbschicht über der Figur nur während der Animation (blendet dann aus)
    if (hero && key !== S.lastOverlay) html += `<div class="sqcover tint-${cls}" style="${pos}"></div>`;
    html += `<div class="sqbadge${hero ? ' hero' : ''}" style="left:${(p.x + 1) * 12.5}%;top:${p.y * 12.5}%">${badge(cls, 'big')}</div>`;
  }
  // Animation nur bei einem neuen Zug abspielen, nicht beim bloßen Neuzeichnen
  const cont = document.querySelector('#board cg-container');
  if (cont) {
    const w = cont.getBoundingClientRect().width;
    ov.style.width = ov.style.height = w + 'px';
    ov.style.setProperty('--sq', w / 8 + 'px');
  }
  ov.classList.toggle('still', key === S.lastOverlay);
  S.lastOverlay = key;
  ov.innerHTML = html;
}

function renderEval() {
  const fen = curFen();
  let s = null;
  if (S.vari) s = S.live.fen === fen && S.live.lines?.[0] ? whiteScore(fen, { lines: S.live.lines }) : null;
  else s = S.game ? whiteScore(fen, S.evals[S.cur]) : null;
  const fill = $('#evalfill'), txt = $('#evaltxt');
  if (!s) { txt.textContent = '…'; return; }
  let p = winProb(s);
  if (s.mate === 0 || Math.abs(s.cp) >= 10000) p = s.cp > 0 || s.mate > 0 ? 1 : 0;
  const pct = Math.max(2, Math.min(98, p * 100));
  const whiteBottom = S.orient === 'white';
  fill.style.height = (whiteBottom ? pct : 100 - pct) + '%';
  $('#evalbar').classList.toggle('flipped', !whiteBottom);
  const label = Math.abs(s.cp) >= 10000 ? (s.cp > 0 ? '1-0' : '0-1') : fmtScore(s).replace('+', '');
  txt.textContent = label;
  const whiteAhead = p >= 0.5;
  txt.className = 'evaltxt ' + ((whiteAhead === whiteBottom) ? 'et-bottom' : 'et-top') + (whiteAhead ? ' onwhite' : ' onblack');
}

// ---------- Spieler ----------
function renderPlayers() {
  const g = S.game;
  const top = S.orient === 'white' ? 'black' : 'white';
  const bot = top === 'white' ? 'black' : 'white';
  const ply = S.vari ? S.vari.base : S.cur;
  const clock = color => {
    for (let i = ply - 1; i >= 0; i--) if (g.plies[i].color === color[0] && g.plies[i].clock) return g.plies[i].clock;
    return '';
  };
  const mat = materialDiff(curFen());
  const card = color => {
    const p = g[color];
    const sum = S.rv?.summary?.[color[0]];
    const diff = color === 'white' ? mat.diff : -mat.diff;
    const caps = mat.caps[color[0]];
    return `<div class="pinfo">${avatar(color, p.name, isCCGame(g))}
      <span class="pname">${esc(p.name)}</span>${p.elo ? `<span class="pelo">(${esc(p.elo)})</span>` : ''}${flag(S.flags?.[color])}
      <span class="caps">${caps}${diff > 0 ? `<em>+${diff}</em>` : ''}</span></div>
      <div class="pright">${sum?.elo ? `<span class="pgr" title="Geschätzte Spielstärke in dieser Partie">${sum.elo}</span>` : ''}
      ${clock(color) ? `<span class="clock ${new Chess(curFen()).turn() === color[0] ? 'on' : ''}">${clock(color)}</span>` : ''}</div>`;
  };
  $('#pTop').innerHTML = card(top);
  $('#pBottom').innerHTML = card(bot);
}
const PV = { p: 1, n: 3, b: 3, r: 5, q: 9 };
function materialDiff(fen) {
  const cnt = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(' ')[0]) {
    const l = ch.toLowerCase();
    if (PV[l]) cnt[ch === l ? 'b' : 'w'][l]++;
  }
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const names = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
  const caps = { w: '', b: '' };
  let diff = 0;
  for (const t of ['p', 'n', 'b', 'r', 'q']) {
    diff += (cnt.w[t] - cnt.b[t]) * PV[t];
    // Weiß hat geschlagen, was Schwarz fehlt
    for (let k = 0; k < Math.max(0, full[t] - cnt.b[t]); k++) caps.w += `<i class="pc ${names[t]} black"></i>`;
    for (let k = 0; k < Math.max(0, full[t] - cnt.w[t]); k++) caps.b += `<i class="pc ${names[t]} white"></i>`;
  }
  return { diff, caps };
}

// ---------- Zugliste, Coach, Varianten ----------
function renderMoves() {
  const g = S.game, cl = S.rv?.classes;
  let html = '';
  const startBlack = g.plies[0]?.color === 'b';
  const startNo = +(g.startFen.split(' ')[5] || 1);
  for (let i = 0; i < g.plies.length; i++) {
    const p = g.plies[i];
    const no = startNo + Math.floor((i + (startBlack ? 1 : 0)) / 2);
    if (p.color === 'w' || i === 0) html += `<div class="mrow"><span class="mno">${no}.</span>${p.color === 'b' ? '<span class="mv empty">…</span>' : ''}`;
    const c = cl?.[i];
    html += `<button class="mv${S.cur === i + 1 && !S.vari ? ' cur' : ''}" data-i="${i + 1}">${c ? badge(c.cls, 'sm') : ''}${fig(p.san, p.color)}</button>`;
    if (p.color === 'b' || i === g.plies.length - 1) html += '</div>';
  }
  if (!g.plies.length) html = '<p class="muted small pad">Noch keine Züge. Ziehe auf dem Brett.</p>';
  const ml = $('#movelist');
  ml.innerHTML = html;
  ml.querySelectorAll('.mv[data-i]').forEach(b => b.onclick = () => goTo(+b.dataset.i));
  const curEl = ml.querySelector('.mv.cur');
  if (curEl) {
    const t = curEl.offsetTop - ml.offsetTop, h = ml.clientHeight;
    if (t < ml.scrollTop || t > ml.scrollTop + h - 40) ml.scrollTop = t - h / 2;
  }
  $('#openingName').textContent = S.rv?.opening ? `${S.rv.opening[0]} · ${S.rv.opening[1]}` : '';
}

function sanLine(fen, pv, max = 10) {
  const c = new Chess(fen);
  const out = [];
  let no = +fen.split(' ')[5], first = true;
  for (const u of pv.slice(0, max)) {
    let m;
    try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { break; }
    if (m.color === 'w') out.push(`<b>${no}.</b> ${fig(m.san, 'w')}`);
    else { out.push((first ? `<b>${no}…</b> ` : '') + fig(m.san, 'b')); no++; }
    first = false;
  }
  return out.join(' ');
}
function toSan(fen, uci) {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
}

function renderLines() {
  const fen = curFen();
  let lines, depth, note = '';
  if (S.vari) {
    lines = S.live.fen === fen ? S.live.lines : null;
    depth = lines?.[0]?.depth;
    if (!lines) note = S.analyzing ? 'Engine rechnet erst die Partie fertig …' : 'Engine rechnet …';
  } else {
    const ev = S.evals[S.cur];
    if (ev?.terminal) { $('#lines').innerHTML = `<div class="line muted">${ev.terminal.cp === 0 ? 'Remis' : 'Schachmatt'}</div>`; return; }
    lines = ev?.lines; depth = ev?.depth;
    if (!lines) note = 'Noch nicht analysiert …';
  }
  if (!lines) { $('#lines').innerHTML = `<div class="line muted">${note}</div>`; return; }
  const stm = fen.split(' ')[1];
  $('#lines').innerHTML = `<div class="lhead"><span>${ENGINES[S.engineKind].name}</span><span class="muted">Tiefe ${depth || '–'}</span></div>` +
    lines.slice(0, 3).map(l => {
      const ws = stm === 'w' ? l : flip(l);
      const good = winProb(ws) >= 0.5;
      return `<div class="line"><span class="score ${good ? 'w' : 'b'}">${fmtScore(ws)}</span><span class="pv">${sanLine(fen, l.pv)}</span></div>`;
    }).join('');
}

function renderCoach() {
  const el = $('#coach');
  if (S.vari) {
    const m = S.vari.idx > 0 ? S.vari.moves[S.vari.idx - 1] : null;
    el.innerHTML = m ? `<div class="cmain">${m.cls ? badge(m.cls, 'big') : '<span class="bd bd-wait big">…</span>'}<div><b>${fig(m.san, m.color)}</b> ${m.cls ? CLASSES[m.cls].text : 'wird bewertet …'}${m.bestSan && m.cls && !['S', 'SS', 'SSS'].includes(m.cls) ? `<div class="muted">Besser war <b>${fig(m.bestSan, m.color)}</b>.</div>` : ''}</div></div>`
      : `<div class="cmain"><div>Variante ab dieser Stellung. Ziehe auf dem Brett.</div></div>`;
    return;
  }
  const g = S.game;
  if (S.cur === 0) {
    el.innerHTML = `<div class="cmain"><div><b>Startstellung</b>${g.plies.length ? '<div class="muted">Mit → oder einem Klick auf einen Zug geht es los.</div>' : ''}</div></div>`;
    return;
  }
  const p = g.plies[S.cur - 1];
  const c = S.rv?.classes?.[S.cur - 1];
  if (!c) { el.innerHTML = `<div class="cmain"><span class="bd bd-wait big">…</span><div><b>${fig(p.san, p.color)}</b> wird bewertet …</div></div>`; return; }
  const bestSan = toSan(p.fen, c.best);
  const ws = whiteScore(p.fenAfter, S.evals[S.cur]);
  let extra = '';
  if (c.cls === 'book' && c.book) extra = `<div class="muted">${esc(c.book[1])}</div>`;
  else if (!['S', 'SS', 'SSS'].includes(c.cls)) extra = `<div class="muted">Bester Zug war <b>${fig(bestSan, p.color)}</b>${c.loss >= 0.005 ? ` · −${Math.round(c.loss * 100)} % Gewinnchance` : ''}</div>`;
  const tg = S.tags?.get(S.cur - 1);
  if (tg) {
    const bits = [MOTIVES[tg.motif].name];
    if (tg.spent != null) bits.push(`${Math.round(tg.spent)} s überlegt`);
    if (tg.flags.includes('hastig')) bits.push('sehr schnell gezogen');
    if (tg.flags.includes('zeitnot')) bits.push('Zeitnot');
    extra += `<div class="motif" title="${esc(MOTIVES[tg.motif].hint)}">Motiv: <b>${esc(bits[0])}</b>${bits.length > 1 ? ' · ' + esc(bits.slice(1).join(' · ')) : ''}</div>`;
    if (S.topIds?.has(tg.i)) extra += '<div class="coachexpl" id="coachExpl"></div>';
  }
  el.innerHTML = `<div class="cmain cls-${c.cls}">${badge(c.cls, 'big')}<div><b>${fig(p.san, p.color)}</b> ${CLASSES[c.cls].text}${extra}</div>
    ${ws ? `<span class="score ${winProb(ws) >= 0.5 ? 'w' : 'b'}">${Math.abs(ws.cp) >= 10000 ? '#' : fmtScore(ws)}</span>` : ''}</div>`;
  if (tg && S.topIds?.has(tg.i)) explainBox($('#coachExpl'), g.id, tg);
}

function renderVariation() {
  const el = $('#variation');
  if (!S.vari) { el.hidden = true; return; }
  el.hidden = false;
  const baseFen = fens(S.game)[S.vari.base];
  let no = +baseFen.split(' ')[5];
  let html = '';
  S.vari.moves.forEach((m, k) => {
    const white = m.color === 'w';
    if (white) html += `<b>${no}.</b>`; else if (k === 0) html += `<b>${no}…</b>`;
    html += `<button class="vm${S.vari.idx === k + 1 ? ' cur' : ''}" data-k="${k + 1}">${m.cls ? badge(m.cls, 'sm') : ''}${fig(m.san, m.color)}</button>`;
    if (!white) no++;
  });
  el.innerHTML = `<div class="vhead"><span>Variante</span><button class="btn ghost sm" id="varExit">Zurück zur Partie</button></div><div class="vmoves">${html}</div>`;
  el.querySelectorAll('.vm').forEach(b => b.onclick = () => { S.vari.idx = +b.dataset.k; refresh(); live(); });
  $('#varExit').onclick = exitVariation;
}

// ---------- Übersicht ----------
function renderSummary() {
  const el = $('#summary');
  const g = S.game, sm = S.rv?.summary;
  if (g.free && !g.plies.length) { el.innerHTML = '<p class="muted pad">Freies Brett: Ziehe Züge, jeder Zug wird bewertet.</p>'; return; }
  if (!sm) {
    el.innerHTML = `<div class="sumwait"><div class="spinner"></div><p>Die Partie wird analysiert …</p><p class="muted small">Du kannst währenddessen schon durch die Züge gehen.</p></div>`;
    return;
  }
  const w = sm.w, b = sm.b;
  const acc = v => v == null ? '–' : v.toFixed(1);
  const rows = ORDER.map(k =>
    `<div class="crow ${(w.counts[k] + b.counts[k]) === 0 ? 'zero' : ''}"><span class="cname">${CLASSES[k].name}</span><span class="cn">${w.counts[k]}</span>${badge(k)}<span class="cn">${b.counts[k]}</span></div>`).join('');
  const ph = (k, label) => `<div class="crow"><span class="cname">${label}</span><span class="cn">${w.phase[k] ? badge(w.phase[k].cls, 'sm') : '<i class="dash"></i>'}</span><span></span><span class="cn">${b.phase[k] ? badge(b.phase[k].cls, 'sm') : '<i class="dash"></i>'}</span></div>`;
  el.innerHTML = `
    <div class="players2">
      <div class="pcol">${avatar('white', g.white.name, isCCGame(g), 'big')}<span class="pn">${esc(g.white.name)}</span><span class="muted small pmeta">${flag(S.flags?.white)}${g.white.elo ? esc(g.white.elo) : ''}</span></div>
      <div class="vs">${esc(g.result)}</div>
      <div class="pcol">${avatar('black', g.black.name, isCCGame(g), 'big')}<span class="pn">${esc(g.black.name)}</span><span class="muted small pmeta">${flag(S.flags?.black)}${g.black.elo ? esc(g.black.elo) : ''}</span></div>
    </div>
    <div class="statrow"><span class="slabel">Genauigkeit</span><span class="accbox w">${acc(w.acc)}</span><span></span><span class="accbox b">${acc(b.acc)}</span></div>
    <div class="statrow"><span class="slabel">Spielstärke</span><span class="elobox">${w.elo ?? '–'}</span><span></span><span class="elobox">${b.elo ?? '–'}</span></div>
    <div class="counts">${rows}</div>
    <div class="counts phases">${ph('open', 'Eröffnung')}${ph('mid', 'Mittelspiel')}${ph('end', 'Endspiel')}</div>
    ${S.rv.opening ? `<p class="muted small center">${esc(S.rv.opening[0])} · ${esc(S.rv.opening[1])}</p>` : ''}
    <button class="btn primary wide" id="startReview">Züge ansehen</button>`;
  $('#startReview').onclick = () => { setPtab('moves'); if (S.cur === 0) goTo(1); };
}

function renderGraph() {
  if (!S.game) return;
  const marks = (S.rv?.classes || []).map((c, i) => ({ i, cls: c.cls })).filter(m => ['SSS', 'SS', 'C', 'D', 'F', 'V'].includes(m.cls));
  drawGraph($('#graphSvg'), S.rv?.winsWhite || [], { cur: S.vari ? S.vari.base : S.cur, total: S.game.plies.length, marks, onPick: i => { exitVariation(false); goTo(i); } });
}
new ResizeObserver(() => renderGraph()).observe($('#graph'));

function refresh() {
  if (!S.game) return;
  updateBoard(); renderPlayers(); renderMoves(); renderCoach(); renderLines(); renderVariation(); renderGraph();
}

// ---------- Navigation ----------
function goTo(i) {
  if (!S.game) return;
  if (S.vari) exitVariation(false);
  S.cur = Math.max(0, Math.min(S.game.plies.length, i));
  refresh();
  if (S.game.free) live();
}
function step(d) {
  if (S.vari) {
    const ni = S.vari.idx + d;
    if (ni < 0) return;
    if (ni === 0 && d < 0) { S.vari.idx = 0; refresh(); live(); return; }
    if (ni > S.vari.moves.length) return;
    S.vari.idx = ni; refresh(); live(); return;
  }
  goTo(S.cur + d);
}
function exitVariation(doRefresh = true) {
  if (!S.vari) return;
  S.cur = S.vari.base;
  S.vari = null;
  S.live.token++;
  S.engine?.stop();
  if (doRefresh) refresh();
}
$('#cFirst').onclick = () => S.vari ? exitVariation() || goTo(0) : goTo(0);
$('#cPrev').onclick = () => step(-1);
$('#cNext').onclick = () => step(1);
$('#cLast').onclick = () => goTo(S.game?.plies.length || 0);
$('#cFlip').onclick = () => { S.orient = S.orient === 'white' ? 'black' : 'white'; refresh(); };
$('#cArrow').onclick = () => { S.arrow = !S.arrow; lsSet('arrow', S.arrow); $('#cArrow').classList.toggle('off', !S.arrow); setShapes(); };
$('#cArrow').classList.toggle('off', !S.arrow);
document.addEventListener('keydown', e => {
  if ($('#view-review').hidden || e.target.closest('input,textarea')) return;
  if (e.key === 'ArrowLeft') { step(-1); e.preventDefault(); }
  else if (e.key === 'ArrowRight') { step(1); e.preventDefault(); }
  else if (e.key === 'Home') goTo(0);
  else if (e.key === 'End') goTo(S.game.plies.length);
  else if (e.key === 'f') $('#cFlip').click();
  else if (e.key === 'b') $('#cArrow').click();
  else if (e.key === 'Escape') exitVariation();
});

// ---------- Eigene Züge auf dem Brett ----------
function onUserMove(from, to) {
  const fen = curFen();
  const c = new Chess(fen);
  const piece = c.get(from);
  const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
  let m;
  try { m = c.move({ from, to, promotion: promo }); } catch { updateBoard(); return; }
  const uci = m.lan;
  const g = S.game;
  if (g.free && !S.vari) { // Freies Brett: Zug wird Teil der Partie
    addMove(g, S.cur, uci);
    S.evals.length = S.cur + 1;
    S.cur++;
    S.rv = review(g, S.evals, S.openings);
    refresh();
    runAnalysis();
    return;
  }
  if (!S.vari && S.cur < g.plies.length && g.plies[S.cur].uci === uci) { goTo(S.cur + 1); return; }
  if (!S.vari) S.vari = { base: S.cur, moves: [], idx: 0 };
  const v = S.vari;
  if (v.idx < v.moves.length && v.moves[v.idx].uci === uci) { v.idx++; refresh(); live(); return; }
  v.moves.length = v.idx;
  v.moves.push({ uci, san: m.san, fen: m.after, from: m.from, to: m.to, color: m.color, before: m.before });
  v.idx++;
  setPtab('moves');
  refresh();
  live();
}

// Live-Analyse der aktuellen Varianten-Stellung
async function live() {
  const token = ++S.live.token;
  const fen = curFen();
  S.live.fen = fen; S.live.lines = S.varEval.get(fen)?.lines || null;
  renderLines(); renderEval(); setShapes();
  if (!S.vari && !S.game.free) return;
  if (S.analyzing) return; // nach der Partieanalyse wird live() erneut aufgerufen
  const eng = await getEngine();
  if (token !== S.live.token) return;
  eng.stop();
  const c = new Chess(fen);
  if (c.isGameOver()) { S.live.lines = null; renderLines(); return; }
  const target = Math.max(S.depth, 20);
  if ((S.varEval.get(fen)?.depth || 0) >= target) { classifyVar(); return; }
  await eng.analyze(fen, {
    depth: target, multipv: 3,
    onInfo: lines => {
      if (token !== S.live.token) return;
      S.live.lines = lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv, depth: l.depth }));
      if (lines[0].depth >= 12) S.varEval.set(fen, { lines: S.live.lines, depth: lines[0].depth });
      renderLines(); renderEval(); setShapes();
    },
  }).then(r => {
    if (r.lines.length) S.varEval.set(fen, { lines: r.lines.map(l => ({ cp: l.cp, mate: l.mate, pv: l.pv, depth: l.depth })), depth: r.depth });
    if (token === S.live.token) { classifyVar(); renderLines(); }
  });
}

// Bewertet Variantenzüge, sobald Stellung davor und danach bekannt sind
function classifyVar() {
  if (!S.vari) return;
  const baseFen = fens(S.game)[S.vari.base];
  S.vari.moves.forEach((m, k) => {
    const before = k === 0 ? (S.evals[S.vari.base]?.lines?.length ? S.evals[S.vari.base] : S.varEval.get(baseFen)) : S.varEval.get(S.vari.moves[k - 1].fen);
    const after = S.varEval.get(m.fen);
    const tAfter = new Chess(m.fen).isCheckmate() ? { cp: -10000 } : null;
    if (!before?.lines?.length || (!after?.lines?.length && !tAfter)) return;
    const best = before.lines[0];
    const Wb = winProb(best);
    const Wp = tAfter ? 1 : (best.pv[0] === m.uci ? Wb : winProb(flip(after.lines[0])));
    const loss = Math.max(0, Wb - Wp);
    m.cls = best.pv[0] === m.uci ? 'S' : loss <= 0.025 ? 'A' : loss <= 0.05 ? 'B' : loss <= 0.10 ? 'C' : loss <= 0.25 ? 'D' : 'F';
    m.bestSan = toSan(m.before, best.pv[0]);
  });
  renderVariation(); renderCoach(); renderOverlay();
}

// ---------- Partie laden & analysieren ----------
async function loadGame(game) {
  S.gen++;
  S.game = game; S.cur = 0; S.vari = null; S.varEval.clear();
  S.evals = []; S.rv = null; S.tags = new Map();
  // Ansicht so drehen, dass der gesuchte Spieler unten ist
  const me = (game.meta.user || '').toLowerCase();
  S.orient = me && game.black.name.toLowerCase() === me ? 'black' : 'white';
  $('#navReview').disabled = false;
  show('review');
  setPtab(game.free ? 'moves' : 'sum');
  // Vorhandene Analyse nutzen (auch flachere aus der Statistik, wird dann vertieft)
  if (!game.free) {
    const c = (await idbGet(cacheKey(game))) || (await findAnalysis(game.id));
    if (c?.evals?.length) { S.evals = c.evals; S.evals.forEach(e => { if (e && !e.terminal) e.want = S.depth; }); }
  }
  S.rv = review(game, S.evals, S.openings);
  refresh(); renderSummary();
  saveRecent(game);
  runAnalysis();
  loadFlags(game);
}

// Länder der beiden Spieler aus ihren chess.com-Profilen
function loadFlags(game) {
  S.flags = {};
  if (!isCCGame(game)) return;
  for (const color of ['white', 'black']) {
    cc.profileCached(game[color].name).then(prof => {
      if (S.game !== game) return;
      S.flags[color] = cc.countryOf(prof);
      renderPlayers(); renderSummary();
    });
  }
}
// Fehler-Tags (Motiv, Phase, Bedenkzeit) für die fertige Analyse berechnen und speichern
function updateTags() {
  const g = S.game;
  S.tags = new Map();
  if (!g || g.free || !S.rv?.classes) return;
  try {
    const side = mySide(g);
    const tags = tagGame(g, S.evals, S.rv, side);
    for (const t of tags || []) S.tags.set(t.i, t);
    S.topIds = new Set((tags || []).slice().sort((a, b) => b.loss - a.loss).slice(0, 5).map(t => t.i));
    saveGameTags(g, S.rv, tags, side);
  } catch (e) { console.warn('Tagging fehlgeschlagen', e); }
}
const cacheKey = g => `${g.id}|${S.engineKind}|${S.depth}`;

async function runAnalysis() {
  const gen = S.gen, game = S.game;
  const total = fens(game).length;
  const missing = fens(game).some((_, i) => !S.evals[i]);
  if (!missing) { S.rv = review(game, S.evals, S.openings); updateTags(); refresh(); renderSummary(); if (game.free) live(); return; }
  if (S.analyzing) { S.pending = true; return; }
  S.analyzing = true;
  // Laufende Live-Analyse sofort abbrechen, statt auf sie zu warten
  S.live.token++;
  if (S.engine?.started) S.engine.stop();
  const ready = !!S.engine?.started;
  const prog = $('#progress');
  // Beim freien Brett keinen Balken für einzelne Züge – der Coach zeigt „wird bewertet …“
  prog.hidden = game.free && ready;
  try {
    if (!ready) $('#ptext').textContent = 'Engine wird gestartet …';
    $('#pfill').style.width = '0%';
    const eng = await getEngine((p, phase) => {
      $('#pfill').style.width = Math.round(p * 100) + '%';
      $('#ptext').textContent = phase === 'download'
        ? `${ENGINES[S.engineKind].name} wird einmalig heruntergeladen … ${Math.round(p * 100)} %`
        : `${ENGINES[S.engineKind].name} wird gestartet …`;
    });
    if (gen !== S.gen) return;
    if (!game.free) eng.newGame();
    const t0 = performance.now();
    await analyzeGame(eng, game, S.evals, {
      depth: game.free ? Math.max(S.depth, 18) : S.depth,
      cancelled: () => gen !== S.gen,
      onStep: (i, done, all) => {
        $('#pfill').style.width = Math.round(done / all * 100) + '%';
        const left = (performance.now() - t0) / Math.max(1, done - (all - total)) * (all - done) / 1000;
        $('#ptext').textContent = `Analysiere Stellung ${done} von ${all} · ${eng.count} Engine${eng.count > 1 ? 's' : ''} parallel` + (all - done > 3 && left > 3 ? ` · noch ca. ${left < 60 ? Math.round(left) + ' s' : Math.round(left / 60) + ' min'}` : '');
        S.rv = review(game, S.evals, S.openings);
        renderGraph(); if (i === S.cur || i === S.cur + 1) { renderLines(); renderEval(); renderCoach(); }
      },
    });
    if (gen !== S.gen) return;
    S.rv = review(game, S.evals, S.openings);
    updateTags();
    if (!game.free) {
      idbSet(cacheKey(game), { evals: S.evals, ts: Date.now() });
      saveRecent(game, S.rv.summary);
    }
    refresh(); renderSummary();
  } catch (e) {
    console.error(e);
    $('#ptext').textContent = 'Fehler bei der Analyse: ' + (e.message || e);
    S.analyzing = false;
    return;
  } finally {
    S.analyzing = false;
  }
  if (gen === S.gen) prog.hidden = true;
  if (S.pending) { S.pending = false; runAnalysis(); return; }
  if (S.vari || S.game.free) live();
}

// ---------- Zuletzt analysiert ----------
function saveRecent(game, summary) {
  if (game.free) return;
  const list = lsGet('recent', []).filter(r => r.id !== game.id);
  const prev = lsGet('recent', []).find(r => r.id === game.id);
  list.unshift({
    id: game.id, pgn: game.pgn, white: game.white, black: game.black, result: game.result, date: game.date,
    user: game.meta.user || '', ts: Date.now(),
    acc: summary ? [summary.w.acc, summary.b.acc] : prev?.acc || null,
  });
  lsSet('recent', list.slice(0, 20));
  renderRecent();
}
function renderRecent() {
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
$('#ccUser').value = lsGet('ccUser', '');
$('#ccForm').onsubmit = async e => {
  e.preventDefault();
  const user = $('#ccUser').value.trim();
  if (!user) return;
  lsSet('ccUser', user);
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

// ---------- Einstellungen ----------
$('#engineChip').onclick = () => { renderSettings(); $('#settings').showModal(); };
function renderSettings() {
  const iso = self.crossOriginIsolated;
  $('#engineOptions').innerHTML = Object.entries(ENGINES).map(([k, e]) => `
    <label class="opt ${k === 'full' && !iso ? 'disabled' : ''}"><input type="radio" name="eng" value="${k}" ${S.engineKind === k ? 'checked' : ''} ${k === 'full' && !iso ? 'disabled' : ''}>
      <span><b>${e.name}</b><span class="muted small">${e.note}</span></span></label>`).join('');
  $('#depthOptions').innerHTML = DEPTHS.map(o => `
    <label class="opt"><input type="radio" name="dep" value="${o.d}" ${S.depth === o.d ? 'checked' : ''}>
      <span><b>${o.name} · Tiefe ${o.d}</b><span class="muted small">${o.note}</span></span></label>`).join('');
  $('#engineInfo').textContent = (S.engine?.started ? `Läuft mit ${S.engine.count} Engine(s) gleichzeitig, zusammen ${S.engine.threads} Threads. ` : '') + (iso ? '' : 'Mehrere Threads sind in diesem Browser nicht verfügbar.');
  const cur = pieceSet();
  $('#pieceOptions').innerHTML = PIECES.map(p => `
    <label class="popt ${p.id === cur.id ? 'on' : ''}"><input type="radio" name="pcs" value="${p.id}" ${p.id === cur.id ? 'checked' : ''}>
      <span class="pprev"><img src="/pieces/${p.id}/wN.svg" alt=""><img src="/pieces/${p.id}/bQ.svg" alt=""></span><span>${p.name}</span></label>`).join('');
  $('#pieceCredit').textContent = `Figuren „${cur.name}“ von ${cur.by}, Lizenz ${cur.lic}.`;
  $$('#pieceOptions input').forEach(i => i.onchange = () => {
    lsSet('pieces', i.value);
    document.body.dataset.pieces = i.value;
    renderSettings();
  });
  $$('#engineOptions input').forEach(i => i.onchange = () => {
    S.engineKind = i.value; lsSet('engine', i.value);
    S.engine?.terminate(); S.engine = null; S.analyzing = false; S.gen++;
    setChip('idle');
    if (S.game) { S.evals = []; S.rv = review(S.game, S.evals, S.openings); S.gen++; refresh(); renderSummary(); runAnalysis(); }
  });
  $$('#depthOptions input').forEach(i => i.onchange = () => {
    S.depth = +i.value; lsSet('depth', S.depth);
    if (S.game && !S.analyzing) { S.gen++; runAnalysis(); }
  });
}

// Tabellen auf dem Handy: Spaltennamen an die Zellen schreiben
new MutationObserver(() => {
  for (const c of document.querySelectorAll('.stack td:not([data-l])')) {
    let i = 0, p = c; while ((p = p.previousElementSibling)) i += p.colSpan;
    c.dataset.l = c.closest('table').rows[0].cells[i]?.textContent || '';
  }
}).observe(document.body, { childList: true, subtree: true });

// ---------- Start ----------
fetch('/openings.json').then(r => r.json()).then(o => { S.openings = o; if (S.game) { S.rv = review(S.game, S.evals, o); refresh(); renderSummary(); } }).catch(() => {});
setChip('idle');
migrate().then(renderRecent);
const statsApi = initStats({ getEngine, settings, loadPgn: (pgn, meta) => loadGame(gameFromPgn(pgn, meta)), openings: () => S.openings, isBusy: () => S.analyzing });
show('start');
// Engine schon im Hintergrund starten, damit sie bereit ist, wenn eine Partie geladen wird
(window.requestIdleCallback || setTimeout)(() => getEngine().catch(() => {}), { timeout: 1500 });

const openApi = initOpenings();
const trainApi = initTrain({
  openGame: async (pgn, meta, ply) => { await loadGame(gameFromPgn(pgn, meta)); goTo(ply); setPtab('moves'); },
});

const pathApi = initPath({});
const progressApi = initProgress();
const todayApi = initToday({
  mistakesDue: () => trainApi.dueCount(),
  openMistakes: () => { trainApi.autostart(); show('train'); },
  openDrill: (line, side) => { openApi.drill(line, side); show('openings'); },
});

// Onboarding: Name eingeben → Partien laden und automatisch analysieren → danach Training
document.addEventListener('afterchess:auto', async e => {
  show('stats');
  const ok = await statsApi.auto(e.detail);
  if (ok) show('today');
});
