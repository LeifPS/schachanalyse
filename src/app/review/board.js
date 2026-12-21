// Analyse-Brett: Stellung, Pfeile, Bewertungszeichen auf dem Feld, Bewertungsbalken, Spielerzeilen
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { fmtScore, winProb } from '../classify.js';
import { fens, whiteScore } from '../game.js';
import { badge, esc, $, avatar, isCCGame, flag } from '../ui.js';
import { S } from '../core/state.js';
import { onUserMove } from './control.js';
import { extraShapes, retryActive, SHAPE_BRUSHES } from './review2.js';

// ---------- Brett ----------
export let cg = null;
export function initBoard() {
  cg = Chessground($('#board'), {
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
        ...SHAPE_BRUSHES,
      },
    },
  });
  new ResizeObserver(() => { cg.redrawAll(); renderOverlay(); }).observe($('#board'));
}

function dests(fen) {
  const c = new Chess(fen);
  const m = new Map();
  for (const mv of c.moves({ verbose: true })) {
    if (!m.has(mv.from)) m.set(mv.from, []);
    m.get(mv.from).push(mv.to);
  }
  return m;
}

export function curFen() {
  if (S.vari && S.vari.idx > 0) return S.vari.moves[S.vari.idx - 1].fen;
  return fens(S.game)[S.vari ? S.vari.base : S.cur];
}

export function updateBoard() {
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

export function setShapes() {
  const shapes = [];
  if (retryActive()) { cg.setAutoShapes(extraShapes()); return; }
  if (S.arrow && !S.vari && S.rv?.classes && S.cur > 0) {
    const c = S.rv.classes[S.cur - 1];
    if (c && !['S', 'SS', 'SSS', 'book'].includes(c.cls) && c.best) shapes.push({ orig: c.best.slice(0, 2), dest: c.best.slice(2, 4), brush: 'best' });
  }
  if (S.arrow && S.vari && S.live.lines?.[0]) {
    const u = S.live.lines[0].pv[0];
    if (u) shapes.push({ orig: u.slice(0, 2), dest: u.slice(2, 4), brush: 'alt' });
  }
  shapes.push(...extraShapes());
  cg.setAutoShapes(shapes);
}

function sqPos(key) {
  const f = key.charCodeAt(0) - 97, r = +key[1] - 1;
  return S.orient === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
}
// Bewertung und Zielfeld des aktuell gezeigten Zuges: { cls, to } oder null
export function moveInfo() {
  let cls, to;
  if (S.vari && S.vari.idx > 0) { const m = S.vari.moves[S.vari.idx - 1]; cls = m.cls; to = m.to; }
  else if (!S.vari && S.cur > 0 && S.rv?.classes) { cls = S.rv.classes[S.cur - 1].cls; to = S.game.plies[S.cur - 1].to; }
  return cls && to ? { cls, to } : null;
}

export function renderOverlay() {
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

export function renderEval() {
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
export function renderPlayers() {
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

