// Lernpfad im Duolingo-Stil: Themen mit Lektionen aus je 5 Taktikaufgaben (lichess-Datenbank, CC0).
// Drei Herzen pro Lektion, XP, Serie. Das Thema deiner häufigsten Fehler ist der Fokus der Woche.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc } from './ui.js';
import { lsGet, lsSet } from './store.js';
import { loadProfile } from './training/profile.js';
import { rankThemes } from './training/plan.js';
import { sym } from './core/icons.js';

export const THEMES = [
  { id: 'hangingPiece', name: 'Hängende Figuren', icon: 'hanging', color: '#58cc02', desc: 'Ungedeckte Figuren erkennen und kassieren.', motifs: ['haengend', 'figur_verpasst'],
    tip: 'Prüfe vor jedem Zug: Welche Figuren stehen ungedeckt? Zähle Angreifer und Verteidiger. Eine Figur, die niemand schützt, ist Beute.' },
  { id: 'fork', name: 'Gabeln', icon: 'fork', color: '#1cb0f6', desc: 'Ein Zug, zwei Ziele.', motifs: ['gabel_erlaubt', 'gabel_verpasst'],
    tip: 'Eine Gabel greift zwei Ziele auf einmal an, der Gegner kann nur eins retten. Springer sind die besten Gabler. Besonders stark: Schach plus eine Figur.' },
  { id: 'pin', name: 'Fesselungen', icon: 'pin', color: '#ce82ff', desc: 'Figuren, die sich nicht bewegen dürfen.', motifs: ['fesselung_verpasst'],
    tip: 'Bei einer Fesselung darf die Figur nicht ziehen, sonst fällt dahinter etwas Wertvolleres. Greife die gefesselte Figur gleich noch einmal an.' },
  { id: 'skewer', name: 'Spieße', icon: 'skewer', color: '#ff9600', desc: 'Die wertvolle Figur zuerst, dahinter wartet die Beute.', motifs: [],
    tip: 'Beim Spieß steht die wertvolle Figur vorn und muss weichen. Danach fällt, was dahinter steht. Das Gegenteil der Fesselung.' },
  { id: 'discoveredAttack', name: 'Abzugsangriffe', icon: 'discover', color: '#ff4b4b', desc: 'Eine Figur weicht, die dahinter schlägt zu.', motifs: [],
    tip: 'Ziehe eine Figur weg und gib dahinter Dame, Turm oder Läufer freie Bahn. Am stärksten ist es, wenn der Zug der ersten Figur selbst droht.' },
  { id: 'deflection', name: 'Ablenkung', icon: 'deflect', color: '#2b70c9', desc: 'Den Verteidiger weglocken.', motifs: [],
    tip: 'Frage dich: Wer verteidigt das Ziel? Locke diesen Verteidiger mit einem Opfer oder Schach weg von seiner Aufgabe.' },
  { id: 'backRankMate', name: 'Grundreihenmatt', icon: 'backrank', color: '#00cd9c', desc: 'Der König sitzt hinter eigenen Bauern fest.', motifs: ['grundreihe'],
    tip: 'Steht der König hinter drei Bauern, hat er keine Fluchtfelder. Ein Turm oder eine Dame auf der Grundreihe ist dann Matt. Schaffe auch für den eigenen König ein Luftloch.' },
  { id: 'mateIn2', name: 'Matt in 2', icon: 'king', color: '#ffc800', desc: 'Matt in zwei Zügen finden.', motifs: ['matt_verpasst', 'matt_erlaubt'],
    tip: 'Suche zuerst alle Schachs. Oft ist der erste Zug ein stiller Zug, der jede Verteidigung nimmt, und das Matt folgt.' },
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
  const P = lsGet('path', { done: {}, xp: 0, streak: 0, last: '', dayCount: 0, seenIntro: {} });
  const save = () => lsSet('path', P);
  let L = null; // laufende Lektion
  let cg = null;

  // Reihenfolge der Einheiten nach deinen eigenen Schwächen (siehe training/plan.js)
  async function ranking() {
    try { return rankThemes(await loadProfile()); } catch { return []; }
  }

  // ---------- Pfad ----------
  const ROW = 96, NODE = 68, OFF = [0, 52, 78, 52, 0, -52, -78, -52];
  const LOCK = '<svg viewBox="0 0 24 24" width="26" height="26"><path fill="currentColor" d="M7 10V8a5 5 0 0 1 10 0v2h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V8a3 3 0 0 0-6 0z"/></svg>';
  const STAR = '<svg viewBox="0 0 24 24" width="30" height="30"><path fill="currentColor" d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6 6.6 19.5l1.1-6.1-4.5-4.2 6.1-.8z"/></svg>';

  function drawLines() {
    $$('#path .unitpath').forEach(box => {
      const w = box.clientWidth || 340, n = +box.dataset.n, cur = +box.dataset.cur;
      const pts = Array.from({ length: n }, (_, k) => [w / 2 + OFF[k % 8], 20 + NODE / 2 + k * ROW]);
      const curve = (arr) => arr.map((p, i) => i === 0 ? `M${p[0]} ${p[1]}` : `C${arr[i - 1][0]} ${(arr[i - 1][1] + p[1]) / 2} ${p[0]} ${(arr[i - 1][1] + p[1]) / 2} ${p[0]} ${p[1]}`).join(' ');
      box.querySelector('svg').innerHTML = `<path d="${curve(pts)}" class="pl-bg"/>` + (cur > 0 ? `<path d="${curve(pts.slice(0, cur + 1))}" class="pl-fg"/>` : '');
    });
  }

  async function overview() {
    L = null;
    const data = await puzzles();
    const rank = await ranking();
    const focus = rank[0]?.share > 0 ? rank[0].id : null;
    const pos = id => { const k = rank.findIndex(r => r.id === id); return k < 0 ? 99 : k; };
    // Angefangene Einheiten bleiben vorn, danach die nach deinen Schwächen
    const order = THEMES.slice().sort((a, b) => ((P.done[b.id] || 0) > 0) - ((P.done[a.id] || 0) > 0) || pos(a.id) - pos(b.id));
    const streakOn = P.last === today() || P.last === new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    const lessons = id => Math.floor((data.themes[id]?.length || 0) / LESSON);
    root.innerHTML = `<div class="pathpage">
      <div class="pathtop"><div class="ptstat" title="Tage in Serie"><i>${sym('flame')}</i><b>${streakOn ? P.streak : 0}</b></div><div class="ptstat" title="XP"><i>${sym('bolt')}</i><b>${P.xp}</b></div></div>
      ${order.map((th, ti) => {
        const n = lessons(th.id), done = Math.min(P.done[th.id] || 0, n);
        const nodes = Array.from({ length: n }, (_, k) => {
          const st = k < done ? 'done' : k === done ? 'cur' : 'lock';
          const x = `calc(50% + ${OFF[k % 8]}px - ${NODE / 2}px)`;
          return `<button class="pnode ${st}" data-t="${th.id}" data-k="${k}" ${st === 'lock' ? 'disabled' : ''} style="left:${x};top:${20 + k * ROW}px;animation-delay:${Math.min(k, 8) * 45}ms" aria-label="Lektion ${k + 1}">${st === 'done' ? STAR : st === 'cur' ? sym('play') : LOCK}${st === 'cur' ? '<span class="startbub">START</span>' : ''}</button>`;
        }).join('');
        return `<section class="unit" style="--uc:${th.color}">
          <div class="unitbanner${focus === th.id ? ' focus' : ''}"><div><small>EINHEIT ${ti + 1}${focus === th.id ? ' · DEINE GRÖSSTE SCHWÄCHE' : ''}</small><h2>${esc(th.name)}</h2><p>${esc(th.desc)}</p></div><div class="unitprog"><b>${done}</b>/${n}</div></div>
          <div class="unitpath" data-n="${n}" data-cur="${done}" style="height:${n * ROW + 40}px"><svg class="unitsvg"></svg>${nodes}</div>
        </section>`;
      }).join('')}</div>`;
    $$('#path .pnode:not(:disabled)').forEach(b => b.onclick = () => startLesson(b.dataset.t, +b.dataset.k));
    requestAnimationFrame(() => { drawLines(); const c = $('#path .pnode.cur'); c?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
    if (!overview.ro) { overview.ro = new ResizeObserver(() => drawLines()); overview.ro.observe(root); }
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
      coordinates: false, animation: { enabled: true, duration: 220 }, highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => userMove(o, d) } }, premovable: { enabled: false },
      drawable: { enabled: true, visible: true, brushes: { best: { key: 'best', color: '#81b64c', opacity: 0.9, lineWidth: 11 } } },
    });
    new ResizeObserver(() => cg?.redrawAll()).observe($('#pboard'));
    if (k === 0 && !P.seenIntro?.[theme]) return intro();
    loadPuzzle();
  }

  function intro() {
    const th = THEMES.find(t => t.id === L.theme);
    $('#pinfo').innerHTML = `<div class="tpanelin"><div class="pthead2"><span>${esc(th.name)}</span></div><div class="introicon" style="--uc:${th.color}">${sym(th.icon)}</div><p class="tq">So geht das Thema</p><p>${esc(th.tip)}</p><div class="row" style="margin-top:16px"><button class="btn primary" id="pGo">Los geht’s</button></div></div>`;
    $('#pGo').onclick = () => { (P.seenIntro ||= {})[L.theme] = true; save(); loadPuzzle(); };
  }

  const dests = fen => { const c = new Chess(fen), m = new Map(); for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); } return m; };
  const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

  function loadPuzzle() {
    const [id, fen, moves, rating] = L.list[L.idx];
    L.chess = new Chess(fen);
    L.moves = moves.split(' ');
    L.ply = 0; L.firstTry = true; L.busy = true; L.done = false; L.msg = ''; L.hint = false;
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
    const hearts = Array.from({ length: HEARTS }, (_, i) => `<i class="heart${i < L.hearts ? '' : ' lost'}">${sym('heart')}</i>`).join('');
    const dots = L.list.map((_, k) => `<i class="${k < L.idx ? 'ok' : k === L.idx ? 'cur' : ''}"></i>`).join('');
    const th = THEMES.find(t => t.id === L.theme);
    const [, , , rating] = L.list[L.idx];
    let body;
    if (L.dead) body = `<div class="tmsg bad pop">Keine Herzen mehr. Der grüne Pfeil zeigt den Zug.</div><div class="row" style="margin-top:16px"><button class="btn primary" id="pRetry">Lektion nochmal</button><button class="btn ghost" id="pBack">Zum Pfad</button></div>`;
    else if (L.done) {
      const last = L.idx + 1 >= L.list.length;
      body = `<div class="tmsg good pop">${esc(L.msg)}</div><div class="row" style="margin-top:16px"><button class="btn primary" id="pNext">${last ? 'Lektion abschließen' : 'Weiter'}</button></div>`;
    } else body = `<p class="tq">${L.chess.turn() === 'w' ? 'Weiß' : 'Schwarz'} ist am Zug.</p><p class="muted small">${L.busy ? 'Der Gegner zieht …' : `Finde ${L.moves.length - L.ply > 2 ? 'die Zugfolge' : 'den besten Zug'}.`}</p>${L.msg ? `<div class="tmsg bad">${esc(L.msg)}</div>` : ''}${L.hint ? `<div class="tmsg hint">Tipp: ${esc(th.tip)}</div>` : ''}<div class="row" style="margin-top:14px"><button class="btn ghost" id="pHint" ${L.hint ? 'disabled' : ''}>Tipp</button><button class="btn ghost" id="pQuit">Beenden</button></div>`;
    $('#pinfo').innerHTML = `<div class="tpanelin"><div class="pthead2"><span>${esc(th.name)} · Lektion ${L.k + 1}</span><span class="hearts">${hearts}</span></div><div class="tdots">${dots}</div><div class="tcount muted small">Aufgabe ${L.idx + 1} von ${L.list.length} · Schwierigkeit ${rating}</div>${body}</div>`;
    $('#pHint')?.addEventListener('click', () => { L.hint = true; info(); });
    $('#pQuit')?.addEventListener('click', overview);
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
