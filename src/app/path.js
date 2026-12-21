// Lernpfad im Duolingo-Stil: Themen mit Lektionen aus je 5 Taktikaufgaben (lichess-Datenbank, CC0).
// Drei Herzen pro Lektion, XP, Serie. Das Thema deiner häufigsten Fehler ist der Fokus der Woche.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc } from './ui.js';
import { lsGet, lsSet, idbList } from './store.js';

export const THEMES = [
  { id: 'hangingPiece', name: 'Hängende Figuren', icon: '◉', desc: 'Ungedeckte Figuren erkennen und kassieren.', motifs: ['haengend', 'figur_verpasst'] },
  { id: 'fork', name: 'Gabeln', icon: 'Ψ', desc: 'Ein Zug, zwei Ziele.', motifs: ['gabel_erlaubt', 'gabel_verpasst'] },
  { id: 'pin', name: 'Fesselungen', icon: '⌁', desc: 'Figuren, die sich nicht bewegen dürfen.', motifs: ['fesselung_verpasst'] },
  { id: 'skewer', name: 'Spieße', icon: '➶', desc: 'Die wertvolle Figur zuerst, dahinter wartet die Beute.', motifs: [] },
  { id: 'discoveredAttack', name: 'Abzugsangriffe', icon: '❯', desc: 'Eine Figur weicht, die dahinter schlägt zu.', motifs: [] },
  { id: 'deflection', name: 'Ablenkung', icon: '↯', desc: 'Den Verteidiger weglocken.', motifs: [] },
  { id: 'backRankMate', name: 'Grundreihenmatt', icon: '▭', desc: 'Der König sitzt hinter eigenen Bauern fest.', motifs: ['grundreihe'] },
  { id: 'mateIn2', name: 'Matt in 2', icon: '♚', desc: 'Matt in zwei Zügen finden.', motifs: ['matt_verpasst', 'matt_erlaubt'] },
];
const LESSON = 5, HEARTS = 3;
const today = () => new Date().toISOString().slice(0, 10);

let PUZ = null;
async function puzzles() {
  if (!PUZ) PUZ = await (await fetch('/puzzles.json')).json();
  return PUZ;
}

export function initPath(api) {
  const root = $('#path');
  const P = lsGet('path', { done: {}, xp: 0, streak: 0, last: '', dayCount: 0 });
  const save = () => lsSet('path', P);
  let L = null; // laufende Lektion
  let cg = null;

  async function focusTheme() {
    const recs = await idbList('tags|');
    const n = {};
    for (const [, r] of recs) if (r?.side) for (const t of r.tags || []) {
      const th = THEMES.find(x => x.motifs.includes(t.motif));
      if (th) n[th.id] = (n[th.id] || 0) + 1;
    }
    const top = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : null;
  }

  // ---------- Pfad ----------
  async function overview() {
    L = null;
    const data = await puzzles();
    const focus = await focusTheme();
    const streakOn = P.last === today() || P.last === new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const lessons = id => Math.floor((data.themes[id]?.length || 0) / LESSON);
    root.innerHTML = `<div class="tpad">
      <div class="thead"><div><h1>Lernpfad</h1><p class="muted">Aufgaben aus echten Partien, Thema für Thema. Jede Lektion hat fünf Aufgaben und drei Herzen.</p></div>
        <div class="tstats"><div class="tstat"><b>${streakOn ? P.streak : 0}</b><span>Tage in Serie</span></div><div class="tstat"><b>${P.xp}</b><span>XP</span></div></div></div>
      ${THEMES.map((th, ti) => {
        const n = lessons(th.id), done = Math.min(P.done[th.id] || 0, n);
        return `<div class="card pth${focus === th.id ? ' focus' : ''}" style="animation-delay:${ti * 40}ms">
          <div class="pthhead"><span class="pthicon">${th.icon}</span><div><h3>${esc(th.name)}${focus === th.id ? ' <span class="tag warn">Fokus der Woche</span>' : ''}</h3><p class="muted small">${esc(th.desc)} · ${done} von ${n} Lektionen</p></div></div>
          <div class="pthnodes">${Array.from({ length: n }, (_, k) => {
            const st = k < done ? 'done' : k === done ? 'cur' : 'lock';
            return `<button class="node ${st}" data-t="${th.id}" data-k="${k}" ${st === 'lock' ? 'disabled' : ''} style="margin-left:${[0, 18, 30, 18][k % 4]}px" title="Lektion ${k + 1}">${st === 'done' ? '✓' : k + 1}</button>`;
          }).join('')}</div></div>`;
      }).join('')}</div>`;
    $$('#path .node:not(:disabled)').forEach(b => b.onclick = () => startLesson(b.dataset.t, +b.dataset.k));
  }

  // ---------- Lektion ----------
  async function startLesson(theme, k) {
    const data = await puzzles();
    const list = data.themes[theme].slice(k * LESSON, k * LESSON + LESSON);
    L = { theme, k, list, idx: 0, hearts: HEARTS, ok: 0, firstTry: true, xp: 0, ply: 0, busy: false, done: false };
    root.innerHTML = `<div class="review trainer">
      <div class="boardcol"><div class="boardbox"><div id="pboard" class="cg-wrap-host"></div></div></div>
      <aside class="panel tpanel"><div id="pinfo"></div></aside></div>`;
    cg = Chessground($('#pboard'), {
      coordinates: true, animation: { enabled: true, duration: 220 }, highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => userMove(o, d) } }, premovable: { enabled: false },
      drawable: { enabled: true, visible: true, brushes: { best: { key: 'best', color: '#81b64c', opacity: 0.9, lineWidth: 11 } } },
    });
    new ResizeObserver(() => cg?.redrawAll()).observe($('#pboard'));
    loadPuzzle();
  }

  const dests = fen => { const c = new Chess(fen), m = new Map(); for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); } return m; };
  const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

  function loadPuzzle() {
    const [id, fen, moves, rating] = L.list[L.idx];
    L.chess = new Chess(fen);
    L.moves = moves.split(' ');
    L.ply = 0; L.firstTry = true; L.busy = true; L.done = false; L.msg = '';
    cg.set({ fen, orientation: L.chess.turn() === 'w' ? 'black' : 'white', turnColor: L.chess.turn() === 'w' ? 'white' : 'black', movable: { color: undefined }, lastMove: undefined, drawable: { shapes: [] }, check: false });
    info();
    // Der Gegner macht den ersten Zug, danach bist du dran
    setTimeout(() => { playOpp(); L.busy = false; setTurn(); }, 600);
  }

  function playOpp() {
    const m = uciMove(L.chess, L.moves[L.ply]); L.ply++;
    cg.move(m.from, m.to);
    if (m.promotion) cg.set({ fen: L.chess.fen() });
  }
  function setTurn() {
    const turn = L.chess.turn() === 'w' ? 'white' : 'black';
    cg.set({ fen: L.chess.fen(), turnColor: turn, orientation: turn, check: L.chess.inCheck() ? turn : false, movable: { color: turn, dests: dests(L.chess.fen()) } });
    info();
  }

  function userMove(from, to) {
    if (L.busy || L.done) return;
    const piece = L.chess.get(from);
    const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
    const uci = from + to + (promo || '');
    const want = L.moves[L.ply];
    // Richtig ist der Lösungszug oder jedes Matt
    let mates = false;
    try { const t = new Chess(L.chess.fen()); uciMove(t, uci); mates = t.isCheckmate(); } catch {}
    if (uci === want || (uci.slice(0, 4) === want.slice(0, 4) && promo) || mates) {
      uciMove(L.chess, uci); L.ply++;
      cg.set({ fen: L.chess.fen(), movable: { color: undefined }, check: L.chess.inCheck() ? (L.chess.turn() === 'w' ? 'white' : 'black') : false });
      if (mates || L.ply >= L.moves.length) return solved();
      L.busy = true;
      setTimeout(() => { playOpp(); L.busy = false; setTurn(); }, 450);
      return;
    }
    // Falsch: ein Herz weg, Brett zurück
    L.firstTry = false; L.hearts--;
    L.msg = 'Nicht der richtige Zug.';
    if (L.hearts <= 0) return failed();
    setTimeout(() => setTurn(), 300);
    info();
  }

  function solved() {
    L.done = true; L.ok++;
    const gain = L.firstTry ? 10 : 5; L.xp += gain;
    L.msg = `Gelöst! +${gain} XP`;
    info();
  }

  function failed() {
    L.done = true; L.dead = true;
    cg.set({ movable: { color: undefined } });
    const sol = L.moves[L.ply];
    cg.set({ drawable: { shapes: [{ orig: sol.slice(0, 2), dest: sol.slice(2, 4), brush: 'best' }] } });
    info();
  }

  function info() {
    const hearts = Array.from({ length: HEARTS }, (_, i) => `<i class="heart${i < L.hearts ? '' : ' lost'}">♥</i>`).join('');
    const dots = L.list.map((_, k) => `<i class="${k < L.idx ? 'ok' : k === L.idx ? 'cur' : ''}"></i>`).join('');
    const th = THEMES.find(t => t.id === L.theme);
    const [, , , rating] = L.list[L.idx];
    let body;
    if (L.dead) body = `<div class="tmsg bad pop">Keine Herzen mehr. Der grüne Pfeil zeigt den Zug.</div><div class="row" style="margin-top:16px"><button class="btn primary" id="pRetry">Lektion nochmal</button><button class="btn ghost" id="pBack">Zum Pfad</button></div>`;
    else if (L.done) {
      const last = L.idx + 1 >= L.list.length;
      body = `<div class="tmsg good pop">${esc(L.msg)}</div><div class="row" style="margin-top:16px"><button class="btn primary" id="pNext">${last ? 'Lektion abschließen' : 'Weiter'}</button></div>`;
    } else body = `<p class="tq">${L.chess.turn() === 'w' ? 'Weiß' : 'Schwarz'} ist am Zug.</p><p class="muted small">${L.busy ? 'Der Gegner zieht …' : `Finde ${L.moves.length - L.ply > 2 ? 'die Zugfolge' : 'den besten Zug'}.`}</p>${L.msg ? `<div class="tmsg bad">${esc(L.msg)}</div>` : ''}`;
    $('#pinfo').innerHTML = `<div class="tpanelin"><div class="pthead2"><span>${esc(th.name)} · Lektion ${L.k + 1}</span><span class="hearts">${hearts}</span></div><div class="tdots">${dots}</div><div class="tcount muted small">Aufgabe ${L.idx + 1} von ${L.list.length} · Schwierigkeit ${rating}</div>${body}</div>`;
    $('#pNext')?.addEventListener('click', () => { L.idx++; L.idx >= L.list.length ? finish() : loadPuzzle(); });
    $('#pRetry')?.addEventListener('click', () => startLesson(L.theme, L.k));
    $('#pBack')?.addEventListener('click', overview);
  }

  function finish() {
    const t = today(), y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    if (P.last !== t) { P.streak = P.last === y ? P.streak + 1 : 1; P.last = t; }
    P.xp += L.xp;
    P.done[L.theme] = Math.max(P.done[L.theme] || 0, L.k + 1);
    save();
    const th = THEMES.find(x => x.id === L.theme);
    root.innerHTML = `<div class="tpad"><div class="card tdone pop"><h1>Lektion geschafft</h1>
      <p class="muted">${esc(th.name)}, Lektion ${L.k + 1}: ${L.ok} von ${L.list.length} Aufgaben gelöst, ${L.hearts} von ${HEARTS} Herzen übrig.</p>
      <div class="tstats" style="margin-top:12px"><div class="tstat"><b>+${L.xp}</b><span>XP</span></div><div class="tstat"><b>${P.streak}</b><span>Tage in Serie</span></div></div>
      <div class="row" style="margin-top:20px"><button class="btn primary" id="pBack">Zum Pfad</button></div></div></div>`;
    $('#pBack').onclick = overview;
  }

  return { open: overview };
}
