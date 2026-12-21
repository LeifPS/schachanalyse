// Ansicht „Lektionen“: Kursübersicht, Lektions-Spieler (Erklären, Zug finden, Quiz,
// Drill gegen Tablebase/Stockfish) und Abschluss mit Sternen.
// Inhalte liegen als JSON unter /lessons/ (public/lessons/), damit die App klein bleibt.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { loadProfile } from '../training/profile.js';
import {
  stepFen, splitMoves, moveMatches, sideOf, cleanSan, GOALS, worsened, goalReached, goalFailed,
  stars, emptyProgress, completeLesson, unlocked, recommend, courseStats,
} from './core.js';
import { judge, opponentMove } from './oracle.js';
import { injectStyles } from './style.js';
import { sym } from '../core/icons.js';

const KEY = 'lessons';
let COURSE = null;
const LESSONS = new Map();

async function course() {
  if (!COURSE) COURSE = await (await fetch('/lessons/index.json')).json();
  return COURSE;
}
async function lesson(id) {
  if (!LESSONS.has(id)) LESSONS.set(id, await (await fetch(`/lessons/${id}.json`)).json());
  return LESSONS.get(id);
}

// Kleiner Text-Formatierer: **fett**, *kursiv*, Absätze, Zeilen mit „- “ als Liste
function rich(t) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
  return String(t || '').split(/\n{2,}/).map(par => {
    const lines = par.split('\n');
    if (lines.every(l => l.startsWith('- '))) return `<ul>${lines.map(l => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

const LEVEL = { 1: 'Einsteiger', 2: 'Fortgeschritten', 3: 'Stark' };
const STAR = on => `<svg class="lstar${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.6 6.6 19.5l1.1-6.1-4.5-4.2 6.1-.8z"/></svg>`;
const starRow = n => `<span class="lstars" aria-label="${n} von 3 Sternen">${[1, 2, 3].map(k => STAR(k <= n)).join('')}</span>`;
const dests = chess => { const m = new Map(); for (const mv of chess.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); } return m; };
const color = c => (c === 'w' ? 'white' : 'black');

export function initLessons() {
  injectStyles();
  const root = $('#lessons');
  const P = Object.assign(emptyProgress(), lsGet(KEY, {}));
  const save = () => lsSet(KEY, P);
  let L = null;     // laufende Lektion
  let cg = null;
  let token = 0;    // verhindert, dass alte Engine-Antworten in eine neue Stellung fallen

  // ---------- Übersicht ----------
  async function overview() {
    L = null; token++;
    root.innerHTML = '<div class="tpad"><p class="muted">Lektionen werden geladen …</p></div>';
    let C;
    try { C = await course(); } catch { root.innerHTML = '<div class="tpad"><div class="card">Die Lektionen konnten nicht geladen werden. Bist du offline?</div></div>'; return; }
    let profile = null;
    try { profile = await loadProfile(); } catch {}
    const st = courseStats(C, P);
    const rec = recommend(C, P, profile);
    const recL = rec && C.lessons[rec.id];
    root.innerHTML = `<div class="tpad lpage">
      <header class="lhead">
        <div><p class="eyebrow">Lektionen</p><h1>Endspiele und Strategie, Schritt für Schritt</h1>
        <p class="muted">Kurze Lektionen mit Erklärungen, Aufgaben und Drills gegen perfekte Verteidigung (Tablebase) oder Stockfish.</p></div>
        <div class="tstats"><div class="tstat"><b>${st.done}/${st.total}</b><span>Lektionen</span></div><div class="tstat"><b>${st.stars}</b><span>Sterne</span></div><div class="tstat"><b>${P.xp || 0}</b><span>XP</span></div></div>
      </header>
      ${recL ? `<button class="card lrec" data-l="${rec.id}">
        <div class="lrec-ic">${sym(recL.icon || 'king')}</div>
        <div><small>${P.steps?.[rec.id] ? 'WEITERMACHEN' : 'EMPFOHLEN FÜR DICH'}</small><h3>${esc(recL.title)}</h3><p class="muted small">${esc(rec.why)} ${esc(recL.summary)}</p></div>
        <span class="btn primary">${P.steps?.[rec.id] ? 'Fortsetzen' : 'Starten'}</span></button>` : `<div class="card"><b>Alles geschafft!</b> <span class="muted">Hol dir in jeder Lektion drei Sterne.</span></div>`}
      ${C.chapters.map(ch => {
        const n = ch.lessons.filter(id => P.done[id]).length;
        return `<section class="lchap" style="--lc:${ch.color}">
          <div class="lchap-head">${ch.image ? `<img src="${esc(ch.image)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
            <div><small>KAPITEL · ${n}/${ch.lessons.length}</small><h2>${esc(ch.title)}</h2><p class="muted">${esc(ch.desc)}</p></div></div>
          <div class="lgrid">${ch.lessons.map((id, k) => {
            const l = C.lessons[id]; if (!l) return '';
            const open = unlocked(C, P, id), d = P.done[id];
            return `<button class="lcard${d ? ' done' : ''}" data-l="${id}" ${open ? '' : 'disabled'}>
              <span class="lnum">${k + 1}</span>
              <span class="lic">${sym(l.icon || 'king')}</span>
              <span class="lbody"><b>${esc(l.title)}</b><span class="muted small">${esc(l.summary)}</span>
              <span class="lmeta">${LEVEL[l.level] || ''} · ${l.minutes || 5} Min.${l.drills ? ` · ${l.drills} Drill${l.drills > 1 ? 's' : ''}` : ''}</span></span>
              <span class="lstate">${d ? starRow(d.stars) : open ? (P.steps?.[id] ? '<span class="lpill">angefangen</span>' : '') : '<span class="lpill">gesperrt</span>'}</span>
            </button>`;
          }).join('')}</div></section>`;
      }).join('')}
      <p class="muted small">Endspiel-Drills nutzen die Lichess-Tablebase (bis 7 Steine). Ohne Verbindung spielt Stockfish die Verteidigung.</p>
    </div>`;
    $$('#lessons [data-l]').forEach(b => b.onclick = () => start(b.dataset.l));
  }

  // ---------- Lektion ----------
  async function start(id, from) {
    const C = await course();
    const data = await lesson(id);
    const idx = from ?? Math.min(P.steps?.[id] ?? 0, data.steps.length - 1);
    L = { id, data, meta: C.lessons[id], idx, mistakes: 0, hints: 0, moves: 0, par: 0 };
    root.innerHTML = `<div class="review trainer lplayer">
      <div class="boardcol"><div class="boardbox"><div id="lboard" class="cg-wrap-host"></div></div></div>
      <aside class="panel tpanel"><div id="linfo"></div></aside></div>`;
    cg = Chessground($('#lboard'), {
      coordinates: true, animation: { enabled: true, duration: 220 }, highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => onMove(o, d) } }, premovable: { enabled: false },
      drawable: { enabled: true, visible: true, brushes: {
        green: { key: 'g', color: '#34c38f', opacity: 0.85, lineWidth: 10 },
        red: { key: 'r', color: '#ff7769', opacity: 0.85, lineWidth: 10 },
        blue: { key: 'b', color: '#5aa2ff', opacity: 0.85, lineWidth: 10 },
        gold: { key: 'y', color: '#f2b53a', opacity: 0.9, lineWidth: 10 },
      } },
    });
    new ResizeObserver(() => cg?.redrawAll()).observe($('#lboard'));
    loadStep();
  }

  const step = () => L.data.steps[L.idx];

  function shapesFor(s) {
    const sh = [];
    for (const a of s.arrows || []) sh.push({ orig: a.slice(0, 2), dest: a.slice(2, 4), brush: 'green' });
    for (const a of s.bad || []) sh.push({ orig: a.slice(0, 2), dest: a.slice(2, 4), brush: 'red' });
    for (const m of s.marks || []) sh.push({ orig: m, brush: 'gold' });
    return sh;
  }

  function loadStep() {
    token++;
    const s = step();
    P.steps[L.id] = L.idx; save();
    const fen = stepFen(s);
    L.chess = new Chess(fen);
    L.k = 0; L.state = 'play'; L.msg = ''; L.msgKind = ''; L.wrong = 0; L.choice = null; L.showSol = false;
    L.player = L.chess.turn();
    const orient = s.orient || (s.type === 'info' || s.type === 'quiz' ? L.data.orient || color(L.player) : color(L.player));
    cg.set({ fen, orientation: orient, turnColor: color(L.chess.turn()), lastMove: undefined, check: L.chess.inCheck() ? color(L.chess.turn()) : false,
      movable: { color: undefined, dests: new Map() }, drawable: { shapes: shapesFor(s) } });
    if (s.type === 'move') enableMoves();
    if (s.type === 'drill') startDrill();
    render();
  }

  function enableMoves() {
    cg.set({ turnColor: color(L.chess.turn()), movable: { color: color(L.chess.turn()), dests: dests(L.chess) } });
  }
  function lockBoard() { cg.set({ movable: { color: undefined, dests: new Map() } }); }
  function syncBoard(last) {
    cg.set({ fen: L.chess.fen(), turnColor: color(L.chess.turn()), lastMove: last, check: L.chess.inCheck() ? color(L.chess.turn()) : false });
  }

  // Umwandlung: Dame, außer die Vorgabe will eine andere Figur
  function promoFor(from, to, want) {
    const p = L.chess.get(from);
    if (p?.type !== 'p' || !(to[1] === '8' || to[1] === '1')) return undefined;
    const w = [].concat(want || []).find(x => /=[QRBN]/.test(x));
    return w ? w.match(/=([QRBN])/)[1].toLowerCase() : 'q';
  }

  function onMove(from, to) {
    const s = step();
    if (s.type === 'move') return onLineMove(from, to);
    if (s.type === 'drill') return onDrillMove(from, to);
  }

  // ---------- Schritt „Zug finden“ ----------
  function onLineMove(from, to) {
    const s = step();
    const want = s.line[L.k];
    let mv;
    const test = new Chess(L.chess.fen());
    try { mv = test.move({ from, to, promotion: promoFor(from, to, want) }); } catch { return loadBoardOnly(); }
    if (moveMatches(L.chess, mv, want)) {
      L.chess.move(mv.san);
      syncBoard([from, to]);
      cg.set({ drawable: { shapes: [] } });
      L.msg = ''; L.k++;
      if (L.k >= s.line.length || L.chess.isGameOver()) return lineDone();
      lockBoard(); render();
      const my = token;
      setTimeout(() => {
        if (my !== token) return;
        const r = L.chess.move(s.line[L.k]); L.k++;
        syncBoard([r.from, r.to]);
        if (L.k >= s.line.length) return lineDone();
        enableMoves(); render();
      }, 550);
      return;
    }
    // Falsch: Erklärung, falls vorhanden, dann zurück
    L.wrong++; L.mistakes++;
    const why = s.wrong?.[cleanSan(mv.san)];
    L.msg = why || (L.wrong >= 2 && s.hint ? `Noch nicht. Tipp: ${s.hint}` : 'Nicht ganz. Schau dir die Stellung noch einmal an.');
    L.msgKind = 'bad';
    setTimeout(() => { syncBoard(); enableMoves(); render(); }, 350);
    render();
  }
  function loadBoardOnly() { syncBoard(); enableMoves(); }

  function lineDone() {
    lockBoard();
    L.state = 'done';
    L.msg = step().done || 'Richtig!'; L.msgKind = 'good';
    render();
  }

  function showSolution() {
    const s = step();
    const want = [].concat(s.line[L.k])[0];
    let mv = null;
    if (want === '#') mv = L.chess.moves({ verbose: true }).find(m => { const t = new Chess(L.chess.fen()); t.move(m.san); return t.isCheckmate(); });
    else { try { mv = new Chess(L.chess.fen()).move(want); } catch {} }
    if (mv) cg.set({ drawable: { shapes: [{ orig: mv.from, dest: mv.to, brush: 'green' }] } });
    L.hints++; L.showSol = true; render();
  }

  // ---------- Schritt „Erklärung“ mit vorgeführten Zügen ----------
  function playDemo() {
    const s = step();
    const moves = splitMoves(s.play);
    const c = new Chess(stepFen(s));
    syncBoardTo(c);
    let i = 0;
    const my = ++token;
    L.demo = true; render();
    const tick = () => {
      if (my !== token) return;
      if (i >= moves.length) { L.demo = false; L.demoDone = true; render(); return; }
      const m = c.move(moves[i++]);
      cg.set({ fen: c.fen(), lastMove: [m.from, m.to], check: c.inCheck() ? color(c.turn()) : false, drawable: { shapes: [] } });
      setTimeout(tick, 900);
    };
    setTimeout(tick, 500);
  }
  function syncBoardTo(c) { cg.set({ fen: c.fen(), lastMove: undefined, check: false, drawable: { shapes: shapesFor(step()) } }); }

  // ---------- Schritt „Drill“ ----------
  function startDrill() {
    const s = step();
    L.drill = { goal: s.goal, moves: s.moves, max: s.max, par: s.par };
    L.own = 0; L.hist = []; L.expect = s.goal === 'draw' ? 'draw' : 'win';
    L.dMistakes = 0; L.dHints = 0; L.source = null; L.pre = null;
    L.state = 'play';
    // Der Gegner kann zuerst ziehen (z. B. wenn er in Zugzwang steht)
    if (s.oppFirst) {
      L.player = L.chess.turn() === 'w' ? 'b' : 'w';
      cg.set({ orientation: color(L.player) });
      L.state = 'think';
      const my = token;
      setTimeout(async () => {
        const uci = await opponentMove(L.chess.fen()).catch(() => null);
        if (my !== token) return;
        if (!uci) return drillLost('Der Gegner konnte nicht berechnet werden. Prüfe die Verbindung.');
        const r = L.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
        syncBoard([r.from, r.to]);
        L.state = 'play'; enableMoves(); render(); precompute();
      }, 700);
      return;
    }
    enableMoves();
    precompute();
  }

  // Besten Zug für den Tipp schon vorab holen
  function precompute() {
    const my = token, fen = L.chess.fen();
    L.pre = null;
    judge(fen, L.player).then(j => { if (my === token && L.chess.fen() === fen) { L.pre = j; L.source ||= j.source; render(); } });
  }

  async function onDrillMove(from, to) {
    if (L.state !== 'play') return;
    const before = L.chess.fen();
    let mv;
    try { mv = L.chess.move({ from, to, promotion: promoFor(from, to) }); } catch { syncBoard(); return enableMoves(); }
    L.hist.push(before);
    L.own++;
    syncBoard([from, to]);
    lockBoard();
    cg.set({ drawable: { shapes: [] } });
    L.state = 'think'; L.msg = ''; render();
    const my = token;
    const j = L.chess.isGameOver() ? { verdict: L.chess.isCheckmate() ? 'win' : 'draw', source: 'rule' } : await judge(L.chess.fen(), L.player);
    if (my !== token) return;
    L.source = L.source || j.source;
    if (worsened(L.expect, j.verdict)) {
      L.dMistakes++; L.mistakes++;
      L.state = 'mistake';
      L.lastBad = [from, to];
      L.msg = L.expect === 'win'
        ? (j.verdict === 'draw' ? `**${mv.san}** verschenkt den Gewinn: Mit bester Verteidigung ist das jetzt Remis.` : `**${mv.san}** verliert sogar.`)
        : `**${mv.san}** verliert: Jetzt gewinnt der Gegner mit bestem Spiel.`;
      L.msgKind = 'bad';
      cg.set({ drawable: { shapes: [{ orig: from, dest: to, brush: 'red' }] } });
      return render();
    }
    if (goalReached(L.drill, L.chess, mv, L.player, L.own, j.verdict)) return drillWon();
    const fail = goalFailed(L.drill, L.chess, L.player, L.own);
    if (fail) return drillLost(fail);
    // Gegner zieht
    const uci = await opponentMove(L.chess.fen()).catch(() => null);
    if (my !== token) return;
    if (!uci) return drillLost('Der Gegner konnte nicht berechnet werden. Prüfe die Verbindung oder lade die Seite neu.');
    const r = L.chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    syncBoard([r.from, r.to]);
    const fail2 = goalFailed(L.drill, L.chess, L.player, L.own);
    if (fail2) return drillLost(fail2);
    if (L.drill.goal === 'draw' && L.chess.isDraw()) return drillWon();
    L.state = 'play';
    enableMoves(); render();
    precompute();
  }

  function takeback() {
    const fen = L.hist.pop();
    if (!fen) return;
    L.own--;
    L.chess = new Chess(fen);
    syncBoard(); cg.set({ drawable: { shapes: [] } });
    L.state = 'play'; L.msg = '';
    enableMoves(); render(); precompute();
  }

  function drillHint() {
    if (!L.pre?.best) return;
    L.dHints++; L.hints++;
    const b = L.pre.best;
    cg.set({ drawable: { shapes: [{ orig: b.slice(0, 2), dest: b.slice(2, 4), brush: 'green' }] } });
    render();
  }

  function drillWon() {
    lockBoard();
    L.state = 'done';
    const st = stars({ mistakes: L.dMistakes, hints: L.dHints, moves: L.own, par: L.drill.par });
    L.drillStars = Math.min(L.drillStars ?? 3, st);
    L.msg = (step().done || { mate: 'Matt! Sauber gelöst.', promote: 'Umgewandelt, die Stellung ist gewonnen.', win: 'Gewonnen! Den Rest erledigt jeder Mattplan.', draw: 'Remis gehalten. Stark verteidigt!' }[L.drill.goal])
      + ` (${L.own} Züge${L.drill.par && L.drill.goal === 'mate' ? `, bestes Spiel: ${L.drill.par}` : ''})`;
    L.msgKind = 'good';
    render();
  }
  function drillLost(why) {
    lockBoard();
    L.state = 'lost'; L.msg = why; L.msgKind = 'bad';
    render();
  }

  // ---------- Quiz ----------
  function answer(i) {
    const s = step();
    if (L.state === 'done') return;
    L.choice = i;
    const o = s.options[i];
    if (o.ok) { L.state = 'done'; L.msg = o.why || 'Richtig!'; L.msgKind = 'good'; }
    else { L.mistakes++; L.wrong++; L.msg = o.why || 'Leider nicht.'; L.msgKind = 'bad'; }
    render();
  }

  // ---------- Weiter / Abschluss ----------
  function next() {
    if (L.idx + 1 >= L.data.steps.length) return finish();
    L.idx++; L.demoDone = false; loadStep();
  }
  function prev() { if (L.idx > 0) { L.idx--; loadStep(); } }

  function finish() {
    token++;
    const st = Math.min(stars({ mistakes: L.mistakes, hints: L.hints }), L.drillStars ?? 3);
    const before = P.done[L.id]?.stars || 0;
    const gain = completeLesson(P, L.id, st);
    P.last = new Date().toISOString().slice(0, 10);
    save();
    const C = COURSE;
    const ch = C.chapters.find(c => c.lessons.includes(L.id));
    const nextId = ch?.lessons[ch.lessons.indexOf(L.id) + 1];
    const nextL = nextId && C.lessons[nextId];
    root.innerHTML = `<div class="tpad"><div class="card tdone pop lfinish">
      <p class="eyebrow">Lektion abgeschlossen</p><h1>${esc(L.meta.title)}</h1>
      <div class="lbigstars">${starRow(st)}</div>
      <p class="muted">${st === 3 ? 'Fehlerfrei. Stark!' : st === 2 ? 'Gut gemacht. Für drei Sterne: ohne Fehler und Tipps.' : 'Geschafft. Wiederhole die Lektion für mehr Sterne.'}${before > st ? ` Dein bestes Ergebnis bleibt ${before} Sterne.` : ''}</p>
      ${L.data.takeaways?.length ? `<div class="ltake"><h3>Das nimmst du mit</h3><ul>${L.data.takeaways.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
      <div class="tstats" style="margin-top:12px"><div class="tstat"><b>+${gain}</b><span>XP</span></div><div class="tstat"><b>${L.mistakes}</b><span>Fehler</span></div></div>
      <div class="row" style="margin-top:20px">${nextL ? `<button class="btn primary" id="lNext">Weiter: ${esc(nextL.title)}</button>` : ''}<button class="btn ghost" id="lAgain">Nochmal</button><button class="btn ghost" id="lBack">Zur Übersicht</button></div></div></div>`;
    $('#lNext')?.addEventListener('click', () => start(nextId, 0));
    $('#lAgain').onclick = () => start(L.id, 0);
    $('#lBack').onclick = overview;
  }

  // ---------- Panel ----------
  function render() {
    if (!L) return;
    const s = step();
    const dots = L.data.steps.map((_, k) => `<i class="${k < L.idx ? 'ok' : k === L.idx ? 'cur' : ''}"></i>`).join('');
    const side = L.chess.turn() === 'w' ? 'Weiß' : 'Schwarz';
    let body = `<div class="ltext">${rich(s.text)}</div>`;
    let actions = '';
    if (s.type === 'info') {
      if (s.play) actions += `<button class="btn ghost" id="lDemo" ${L.demo ? 'disabled' : ''}>${L.demoDone ? 'Nochmal zeigen' : 'Züge vorspielen'}</button>`;
      actions += `<button class="btn primary" id="lGo">Weiter</button>`;
    } else if (s.type === 'move') {
      if (L.state !== 'done') {
        body += `<p class="tq">${side} am Zug${s.line.length > 1 ? ' · Zugfolge' : ''}</p>`;
        actions += `<button class="btn ghost" id="lSol" ${L.showSol ? 'disabled' : ''}>Lösung zeigen</button>`;
      } else actions += `<button class="btn primary" id="lGo">Weiter</button>`;
    } else if (s.type === 'quiz') {
      body += `<div class="lopts">${s.options.map((o, i) => `<button class="lopt${L.choice === i ? (o.ok ? ' ok' : ' no') : ''}${L.state === 'done' && o.ok ? ' ok' : ''}" data-i="${i}" ${L.state === 'done' ? 'disabled' : ''}>${esc(o.t)}</button>`).join('')}</div>`;
      if (L.state === 'done') actions += `<button class="btn primary" id="lGo">Weiter</button>`;
    } else if (s.type === 'drill') {
      const src = L.source === 'tb' ? 'Tablebase (perfekte Verteidigung)' : L.source === 'sf' ? 'Stockfish' : '';
      body += `<div class="lgoal"><b>Ziel:</b> ${esc(GOALS[s.goal])}${s.goal === 'draw' ? ` (${s.moves || 15} Züge lang)` : ''} · du spielst ${L.player === 'w' ? 'Weiß' : 'Schwarz'}
        <span class="muted small">Zug ${L.own}${s.par && s.goal === 'mate' ? ` · bestes Spiel: Matt in ${s.par}` : ''}${src ? ` · Gegner: ${src}` : ''}</span></div>`;
      if (L.state === 'think') body += `<p class="muted small lthink">Gegner denkt …</p>`;
      if (L.state === 'play') actions += `<button class="btn ghost" id="lHint" ${L.pre?.best ? '' : 'disabled'}>Tipp</button><button class="btn ghost" id="lRestart">Neu starten</button>`;
      if (L.state === 'mistake') actions += `<button class="btn primary" id="lTake">Zug zurücknehmen</button>`;
      if (L.state === 'lost') actions += `<button class="btn primary" id="lRestart">Nochmal versuchen</button>`;
      if (L.state === 'done') actions += `<button class="btn primary" id="lGo">Weiter</button><button class="btn ghost" id="lRestart">Nochmal</button>`;
    }
    const msg = L.msg ? `<div class="tmsg ${L.msgKind} pop">${rich(L.msg)}</div>` : '';
    $('#linfo').innerHTML = `<div class="tpanelin">
      <div class="pthead2"><span>${esc(L.meta.title)}</span><button class="iconbtn lclose" id="lQuit" aria-label="Lektion verlassen"><svg class="ic"><use href="#i-close"/></svg></button></div>
      <div class="tdots">${dots}</div>
      <div class="tcount muted small">Schritt ${L.idx + 1} von ${L.data.steps.length}</div>
      ${s.title ? `<h3 class="lsteph">${esc(s.title)}</h3>` : ''}
      ${body}${msg}
      <div class="row lact">${L.idx > 0 && L.state !== 'think' ? '<button class="btn ghost" id="lPrev" aria-label="Schritt zurück">←</button>' : ''}${actions}</div></div>`;
    $('#lQuit').onclick = overview;
    $('#lPrev')?.addEventListener('click', prev);
    $('#lGo')?.addEventListener('click', next);
    $('#lDemo')?.addEventListener('click', playDemo);
    $('#lSol')?.addEventListener('click', showSolution);
    $('#lHint')?.addEventListener('click', drillHint);
    $('#lTake')?.addEventListener('click', takeback);
    $('#lRestart')?.addEventListener('click', loadStep);
    $$('#linfo .lopt').forEach(b => b.onclick = () => answer(+b.dataset.i));
  }

  return { open: () => { if (!L) overview(); }, start };
}
