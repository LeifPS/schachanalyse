// Trainer aus eigenen Partien (Ansicht #/trainer): Übersicht mit sechs Trainern,
// Runden mit Brett, Ausspielen gegen Stockfish, Auswertung.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, esc, fig } from '../ui.js';
import { lsGet, lsSet, idbList, findAnalysis } from '../store.js';
import { gameFromPgn } from '../game.js';
import { MOTIVES } from '../tags.js';
import { winProb, flip } from '../classify.js';
import { onboardCard, wireOnboard } from '../onboard.js';
import { TRAINERS, KINDS, exercisesFromGame, sanOf, play } from './extract.js';
import {
  SESSION, PLAYOUT_MOVES, grade, pickSession, pickMix, moveStep, judgePlayout, isSafe,
  record, trainerScore, rates, recommend, streak,
} from './logic.js';
import { analyse, reply } from './opponent.js';
import { injectStyles } from './style.js';

const ICON = {
  advantage: '<path d="M4 18 10 12l3.5 3.5L20 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 9h5v5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  defense: '<path d="M12 3.5 19 6v5.5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>',
  blunder: '<path d="M12 4 21 19.5H3z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M12 10v4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17" r="1.1" fill="currentColor"/>',
  intuition: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  time: '<circle cx="12" cy="13" r="7.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 9v4l2.5 2.5M9.5 2.8h5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none"/>',
  mix: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.5v17M3.5 12h17" stroke="currentColor" stroke-width="1.6"/>',
};
const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const ORDER = ['mix', ...KINDS];
const colName = c => (c === 'white' ? 'Weiß' : 'Schwarz');
const pct = w => `${Math.round(w * 100)} %`;

export function initTrainers(api = {}) {
  injectStyles();
  const root = $('#trainers');
  const T = {
    all: [], byType: {}, loaded: false, cache: new Map(),
    cards: lsGet('trainerCards', {}), hist: lsGet('trainerHist', {}),
    type: null, queue: [], idx: 0, results: [], cg: null, ex: null, st: null, timer: null, token: 0,
    errors: { n: 0, hasty: 0, trouble: 0, timed: 0 },
  };
  const save = () => { lsSet('trainerCards', T.cards); lsSet('trainerHist', T.hist); };

  // ---------- Daten ----------
  async function load() {
    const recs = await idbList('tags|');
    const all = [];
    const err = { n: 0, hasty: 0, trouble: 0, timed: 0 };
    for (const [, r] of recs) {
      if (!r?.side || !r.pgn) continue;
      for (const t of r.tags || []) {
        if (t.color !== r.side || !(t.loss >= 0.1)) continue;
        err.n++; if (t.spent != null) err.timed++;
        if (t.flags?.includes('hastig')) err.hasty++;
        if (t.flags?.includes('zeitnot')) err.trouble++;
      }
      const ck = `${r.id}|${r.ts || 0}`;
      let ex = T.cache.get(ck);
      if (!ex) {
        try {
          const game = gameFromPgn(r.pgn, r.meta || {});
          const an = await findAnalysis(r.id);
          ex = exercisesFromGame(r, game, an?.evals).map(e => ({ ...e, pgn: r.pgn, meta: r.meta }));
        } catch (e) { console.warn('Trainer: Partie übersprungen', r.id, e); ex = []; }
        T.cache.set(ck, ex);
      }
      all.push(...ex);
    }
    T.all = all;
    T.byType = Object.fromEntries(KINDS.map(k => [k, all.filter(e => e.type === k)]));
    T.errors = err;
    T.loaded = true;
  }
  const dueCount = list => list.filter(e => !T.cards[e.id] || T.cards[e.id].due <= Date.now()).length;

  // ---------- Übersicht ----------
  function ring(score) {
    const v = score ?? 0, r = 22, c = 2 * Math.PI * r;
    const fg = score == null ? '' : `<circle cx="28" cy="28" r="${r}" class="trr-fg" style="stroke-dasharray:${(c * v / 100).toFixed(1)} ${c.toFixed(1)}"/>`;
    return `<svg class="trring" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="${r}" class="trr-bg"/>${fg}<text x="28" y="33" text-anchor="middle">${score == null ? '–' : score}</text></svg>`;
  }

  function overview() {
    stopTimer();
    T.type = null; T.ex = null; T.token++;
    if (!T.all.length) {
      root.innerHTML = `<div class="tpad"><h1>Trainer</h1>${onboardCard('Trainer aus deinen eigenen Partien', 'Gib einmal deinen chess.com-Namen ein. Afterchess analysiert deine Partien und baut daraus sechs Trainer: Vorteil verwerten, Verteidigen, Patzer verhindern, Intuition, Zeit und einen Mix.')}</div>`;
      wireOnboard(root);
      return;
    }
    const counts = Object.fromEntries(KINDS.map(k => [k, T.byType[k].length]));
    counts.mix = T.all.length;
    const rec = recommend(counts, T.hist);
    const total = KINDS.reduce((a, k) => a + (T.hist[k]?.length || 0), 0);
    const today = KINDS.reduce((a, k) => a + (T.hist[k] || []).filter(([ts]) => new Date(ts).toDateString() === new Date().toDateString()).length, 0);
    const card = k => {
      const tr = TRAINERS[k];
      const list = k === 'mix' ? T.all : T.byType[k];
      const sc = k === 'mix' ? mixScore() : trainerScore(T.hist[k]);
      const due = dueCount(list);
      const trend = sc.trend == null ? '' : `<span class="trtrend ${sc.trend >= 0 ? 'up' : 'down'}">${sc.trend >= 0 ? '▲' : '▼'} ${Math.abs(sc.trend)}</span>`;
      return `<article class="card trcard${k === rec ? ' rec' : ''}${list.length ? '' : ' off'}" data-k="${k}">
        <div class="trtop"><span class="tric tric-${k}">${icon(k)}</span><div class="trname"><h3>${esc(tr.name)}</h3><span class="muted small">${list.length ? `${list.length} Aufgaben · ${due} fällig` : 'noch keine Stellungen'}</span></div>${ring(sc.score)}</div>
        <p class="small trgoal">${esc(tr.goal)}</p>
        <div class="trfoot">${k === rec ? '<span class="tag trrec">Empfohlen</span>' : `<span class="muted small">${sc.n ? `${sc.n} gelöst` : esc(tr.why)}</span>`}${trend}
        <button class="btn ${k === rec ? 'primary' : 'ghost'} sm" data-start="${k}" ${list.length ? '' : 'disabled'}>Starten</button></div>
      </article>`;
    };
    const e = T.errors;
    const timeCard = e.n >= 5 ? `<div class="card trtime"><h3>Dein Umgang mit der Uhr</h3>
      <div class="trbars">
        ${bar('Fehler in Zeitnot', e.trouble / e.n)}
        ${e.timed ? bar('Fehler nach unter 2 Sekunden', e.hasty / e.timed) : ''}
      </div>
      <p class="muted small">${e.trouble / e.n > 0.2 ? 'Viele Fehler passieren dir in Zeitnot. Der Zeit-Trainer übt genau diese Stellungen mit Uhr.' : e.timed && e.hasty / e.timed > 0.25 ? 'Viele Fehler kommen aus der Hüfte. Der Zeit-Trainer zwingt dich, erst kurz nachzudenken.' : 'Die Uhr ist nicht dein Hauptproblem. Gut so.'}</p></div>` : '';
    root.innerHTML = `<div class="tpad trhub">
      <div class="thead"><div><h1>Trainer</h1><p class="muted">Sechs Trainer, gebaut aus Stellungen deiner eigenen Partien.</p></div>
        <div class="tstats"><div class="tstat"><b>${streak(T.hist)}</b><span>Tage in Folge</span></div><div class="tstat"><b>${today}</b><span>heute gelöst</span></div><div class="tstat"><b>${total}</b><span>gesamt</span></div></div></div>
      <div class="trgrid">${ORDER.map(card).join('')}</div>
      ${timeCard}
    </div>`;
    root.querySelectorAll('[data-start]').forEach(b => b.addEventListener('click', ev => { ev.stopPropagation(); start(b.dataset.start); }));
    root.querySelectorAll('.trcard:not(.off)').forEach(c => c.addEventListener('click', () => start(c.dataset.k)));
  }
  const bar = (label, v) => `<div class="mbar"><span class="mname">${esc(label)}</span><span class="mtrack"><i style="width:${Math.round(v * 100)}%"></i></span><span class="mnum">${Math.round(v * 100)} %</span></div>`;
  function mixScore() {
    const r = Object.values(rates(T.hist)).filter(v => v != null);
    return { score: r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length * 100) : null, trend: null, n: 0 };
  }

  // ---------- Runde ----------
  function start(type, any = false) {
    let q;
    if (type === 'mix') q = pickMix(T.byType, T.cards, rates(T.hist));
    else {
      q = pickSession(T.byType[type], T.cards, SESSION[type]);
      if (!q.length || any) q = pickSession(T.byType[type], T.cards, SESSION[type], Date.now(), { any: true });
    }
    if (!q.length) return overview();
    T.type = type; T.queue = q; T.idx = 0; T.results = [];
    shell();
    next();
  }

  function shell() {
    root.innerHTML = `<div class="review trainer trsession">
      <div class="boardcol"><div class="trbar" id="trBar" hidden><i></i></div><div class="boardbox"><div id="trBoard" class="cg-wrap-host"></div></div></div>
      <aside class="panel tpanel"><div id="trInfo"></div></aside></div>`;
    T.cg = Chessground($('#trBoard'), {
      coordinates: false, animation: { enabled: true, duration: 220 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => onMove(o, d) } },
      premovable: { enabled: false },
      drawable: {
        enabled: true, visible: true,
        brushes: {
          best: { key: 'best', color: '#81b64c', opacity: 0.9, lineWidth: 11 },
          bad: { key: 'bad', color: '#ff7769', opacity: 0.85, lineWidth: 10 },
          opt: { key: 'opt', color: '#8b7cff', opacity: 0.85, lineWidth: 10 },
        },
      },
    });
    new ResizeObserver(() => T.cg?.redrawAll()).observe($('#trBoard'));
  }

  function dests(fen) {
    const c = new Chess(fen), m = new Map();
    for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); }
    return m;
  }
  const turnOf = fen => (fen.split(' ')[1] === 'w' ? 'white' : 'black');
  function setBoard(fen, { movable = null, lastMove, shapes = [], orientation } = {}) {
    const turn = turnOf(fen);
    T.cg.set({
      fen, turnColor: turn, lastMove, check: new Chess(fen).inCheck() ? turn : false,
      orientation: orientation || T.ex.color,
      movable: movable ? { color: movable, dests: dests(fen) } : { color: undefined, dests: new Map() },
      drawable: { shapes },
    });
  }
  const arrow = (uci, brush) => ({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush });
  const lastOf = uci => (uci ? [uci.slice(0, 2), uci.slice(2, 4)] : undefined);

  function next() {
    stopTimer();
    T.token++;
    if (T.idx >= T.queue.length) return finish();
    const ex = T.ex = T.queue[T.idx];
    T.st = { tries: 0, done: false, phase: 1, msg: '', busy: false };
    SETUP[ex.type](ex);
  }

  // Kopf des Panels: Fortschritt, Trainername, Partie
  function head() {
    const ex = T.ex, n = T.queue.length;
    const dots = T.queue.map((_, k) => `<i class="${k < T.idx ? (T.results[k] ? 'ok' : 'no') : k === T.idx ? 'cur' : ''}"></i>`).join('');
    return `<div class="tdots">${dots}</div>
      <div class="trhead"><span class="tric tric-${ex.type}">${icon(ex.type)}</span><div><b>${esc(TRAINERS[ex.type].name)}</b><div class="muted small">Aufgabe ${Math.min(T.idx + 1, n)} von ${n} · gegen ${esc(ex.opp || '?')} · Zug ${ex.move}${ex.date ? ' · ' + esc(String(ex.date).replace(/\./g, '-')) : ''}</div></div></div>`;
  }
  function panel(body) {
    $('#trInfo').innerHTML = `<div class="tpanelin">${head()}${body}</div>`;
    $('#trInfo').querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => ACT[b.dataset.act]?.()));
  }
  const msg = () => (T.st.msg ? `<div class="tmsg ${T.st.msgCls || 'bad'}">${T.st.msg}</div>` : '');
  const foot = (extra = '') => `<div class="row trbtns">${extra}<button class="btn primary" data-act="next">${T.idx + 1 >= T.queue.length ? 'Auswertung' : 'Weiter'}</button><button class="btn ghost" data-act="open">Partie öffnen</button></div>`;

  const ACT = {
    next: () => { T.idx++; next(); },
    open: () => api.openGame?.(T.ex.pgn, T.ex.meta, T.ex.i),
    skip: () => conclude(false, { skipped: true }),
    hint: () => { T.st.hint = true; RENDER[T.ex.type](); },
    show: () => conclude(false),
    retry: () => { T.results.splice(T.idx); next(); },
    reveal1: () => toPhase2(false),
  };

  // Ergebnis festhalten (Karte, Verlauf) und Lösung anzeigen
  function conclude(ok, info = {}) {
    const ex = T.ex, st = T.st;
    if (st.done) return;
    st.done = true; st.ok = ok; st.info = info;
    stopTimer();
    T.token++;
    T.results[T.idx] = ok;
    if (!info.skipped || !T.cards[ex.id]) T.cards[ex.id] = grade(T.cards[ex.id], ok, st.tries === 0);
    T.hist = record(T.hist, ex.type, ok);
    save();
    RENDER[ex.type]();
  }

  // ---------- Zeitbalken ----------
  function stopTimer() { if (T.timer) { cancelAnimationFrame(T.timer.raf); T.timer = null; } const b = $('#trBar'); if (b) b.hidden = true; }
  function startTimer(secs, onEnd, cls = '') {
    stopTimer();
    const bar = $('#trBar');
    bar.hidden = false; bar.className = 'trbar ' + cls;
    const t0 = performance.now(), tok = T.token;
    const tick = () => {
      if (tok !== T.token) return;
      const left = Math.max(0, secs - (performance.now() - t0) / 1000);
      bar.firstElementChild.style.width = `${left / secs * 100}%`;
      bar.dataset.left = Math.ceil(left);
      if (left <= 0) { stopTimer(); onEnd(); return; }
      T.timer = { raf: requestAnimationFrame(tick), t0, secs };
    };
    tick();
  }
  const timeLeft = () => (T.timer ? Math.max(0, T.timer.secs - (performance.now() - T.timer.t0) / 1000) : null);

  // ---------- Züge ----------
  function uciFrom(fen, from, to) {
    const p = new Chess(fen).get(from);
    const promo = p?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : '';
    return from + to + promo;
  }
  function onMove(from, to) {
    const ex = T.ex;
    if (!ex || T.st.done || T.st.busy) return;
    MOVE[ex.type](from, to);
  }

  // Zug mit der Engine prüfen: Verlust an Gewinnchance gegenüber `wb` (meine Sicht vorher)
  async function lossOf(fen, uci, wb) {
    const after = play(fen, uci);
    if (!after) return 1;
    const c = new Chess(after);
    if (c.isCheckmate()) return 0;
    if (c.isDraw() || c.isStalemate()) return Math.max(0, wb - 0.5);
    const r = await analyse(after, { movetime: 700, depth: 16 });
    if (!r.score) return 1;
    return Math.max(0, wb - winProb(flip(r.score)));
  }

  // Gemeinsam für Patzer (Phase 2) und Zeit: „finde einen guten Zug“
  async function judgeFind(from, to, { onWrong, accept }) {
    const ex = T.ex, st = T.st;
    const uci = uciFrom(st.fen, from, to);
    if (uci === ex.best || uci === ex.alt) return accept(uci, 0);
    if (uci === ex.played) return onWrong(uci, 'Das ist genau der Zug aus deiner Partie.');
    st.busy = true;
    const pause = T.timer ? timeLeft() : null;
    if (pause != null) stopTimer();
    st.msg = 'Prüfe deinen Zug …'; st.msgCls = 'hint'; RENDER[ex.type]();
    let loss;
    try { loss = await lossOf(st.fen, uci, ex.wb ?? 0.5); } catch { loss = null; }
    st.busy = false;
    if (st.done) return;
    if (loss != null && isSafe(loss)) return accept(uci, loss);
    if (pause != null && ex.type === 'time') startTimer(Math.max(1, pause), () => conclude(false, { timeout: true }), 'urgent');
    onWrong(uci, loss == null ? 'Die Engine konnte den Zug nicht prüfen.' : `Dieser Zug kostet ${pct(loss)} Gewinnchance.`);
  }

  // ===================== Trainer =====================
  const SETUP = {}, RENDER = {}, MOVE = {};

  // ----- Vorteil verwerten / Verteidiger: gegen Stockfish ausspielen -----
  for (const k of ['advantage', 'defense']) {
    SETUP[k] = ex => {
      const st = T.st;
      Object.assign(st, { fen: ex.fen, moves: 0, steps: [], before: { cp: ex.cp }, w0: ex.w, w: ex.w, sans: [], end: null });
      setBoard(ex.fen, { movable: ex.color });
      RENDER[k]();
    };
    RENDER[k] = () => {
      const ex = T.ex, st = T.st, tr = TRAINERS[k];
      const evalBar = `<div class="trwin"><span>Gewinnchance</span><div class="trwtrack"><i style="width:${Math.round(st.w * 100)}%"></i><b style="left:${Math.round(st.w0 * 100)}%"></b></div><span class="trwnum">${pct(st.w)}</span></div>`;
      const moves = st.sans.length ? `<p class="small trmoves">${st.sans.map(esc).join(' ')}</p>` : '';
      if (!st.done) {
        panel(`<p class="tq">${esc(tr.goal)}</p>
          <p class="muted small">Du spielst ${colName(ex.color)}. ${k === 'advantage' ? 'Ziel: Gewinnchance halten oder ausbauen' : 'Ziel: nicht weiter abrutschen'}, ${PLAYOUT_MOVES} Züge lang.${ex.slipped >= 0.2 ? ' In der Partie ist das hier schiefgegangen.' : ''}</p>
          ${evalBar}
          <div class="trprog"><b>${st.moves}</b> von ${PLAYOUT_MOVES} Zügen</div>
          ${moves}${msg()}
          <div class="row trbtns"><button class="btn ghost" data-act="skip">Aufgeben</button></div>`);
        return;
      }
      const j = st.info.judge || judgePlayout(k, st.w0, st.w, { end: st.end, steps: st.steps });
      const worst = st.steps.reduce((m, s, idx) => (s.loss > (m?.loss ?? 0.049) ? { ...s, idx } : m), null);
      panel(`<div class="tmsg ${st.ok ? 'good' : 'bad'} pop">${esc(j.text)}</div>
        ${evalBar}
        <p class="small">Von ${pct(st.w0)} auf ${pct(st.w)}${j.acc != null ? ` · Genauigkeit ${Math.round(j.acc)} %` : ''}</p>
        ${moves}
        ${worst ? `<p class="small">Teuerster Zug: <b>${esc(worst.san)}</b> (−${pct(worst.loss)}).${worst.bestSan ? ` Besser war <b>${esc(worst.bestSan)}</b>.` : ''}</p>` : ''}
        <p class="muted small">In deiner Partie kam hier ${esc(ex.gameMove || '?')}.</p>
        ${foot('<button class="btn ghost" data-act="retry">Nochmal</button>')}`);
    };
    MOVE[k] = async (from, to) => {
      const ex = T.ex, st = T.st, tok = T.token;
      const uci = uciFrom(st.fen, from, to);
      const c = new Chess(st.fen);
      let m;
      try { m = c.move({ from, to, promotion: uci[4] }); } catch { return setBoard(st.fen, { movable: ex.color }); }
      st.busy = true; st.msg = 'Stockfish denkt …'; st.msgCls = 'hint';
      const bestBefore = st.bestNext || null;
      st.sans.push(moveLabel(c, m));
      const fenU = c.fen();
      setBoard(fenU, { lastMove: [from, to] });
      RENDER[k]();
      st.moves++;
      if (c.isCheckmate()) { st.fen = fenU; st.end = 'mate_win'; st.w = 1; st.busy = false; return finishPlayout(); }
      if (c.isDraw()) { st.fen = fenU; st.end = 'draw'; st.w = 0.5; st.busy = false; return finishPlayout(); }
      let res;
      try { res = await analyse(fenU); } catch (e) { res = null; }
      if (tok !== T.token) return;
      if (!res?.score) { st.busy = false; st.msg = 'Die Engine ist nicht erreichbar. Diese Aufgabe wird übersprungen.'; st.msgCls = 'bad'; return conclude(false, { skipped: true }); }
      const step = moveStep(st.before, res.score);
      st.steps.push({ ...step, san: m.san, bestSan: bestBefore ? sanOf(st.fen, bestBefore) : null });
      st.w = step.wa;
      if (st.moves >= PLAYOUT_MOVES) { st.fen = fenU; st.busy = false; return finishPlayout(); }
      // Gegner zieht
      let r;
      try { r = await reply(fenU, res, k); } catch { r = res.best; }
      if (tok !== T.token) return;
      const c2 = new Chess(fenU);
      let m2;
      try { m2 = c2.move({ from: r.slice(0, 2), to: r.slice(2, 4), promotion: r[4] }); } catch { m2 = null; }
      if (!m2) { st.fen = fenU; st.busy = false; return finishPlayout(); }
      st.sans.push(moveLabel(c2, m2));
      st.fen = c2.fen();
      if (c2.isCheckmate()) { st.end = 'mate_loss'; st.w = 0; setBoard(st.fen, { lastMove: lastOf(r) }); st.busy = false; return finishPlayout(); }
      if (c2.isDraw()) { st.end = 'draw'; st.w = 0.5; setBoard(st.fen, { lastMove: lastOf(r) }); st.busy = false; return finishPlayout(); }
      // Stellung vor meinem nächsten Zug: Gegner hat (meist) den besten Zug gespielt
      if (r === res.best) { st.before = flip(res.score); st.bestNext = res.pv?.[1] || null; }
      else {
        try { const r2 = await analyse(st.fen, { movetime: 500 }); st.before = r2.score || flip(res.score); st.bestNext = r2.best; } catch { st.before = flip(res.score); }
        if (tok !== T.token) return;
      }
      st.w = winProb(st.before);
      st.busy = false; st.msg = '';
      setBoard(st.fen, { movable: ex.color, lastMove: lastOf(r) });
      RENDER[k]();
    };
    function finishPlayout() {
      const st = T.st;
      const j = judgePlayout(k, st.w0, st.w, { end: st.end, steps: st.steps });
      setBoard(st.fen, {});
      st.msg = '';
      conclude(j.ok, { judge: j });
    }
  }
  function moveLabel(c, m) {
    // Zugnummer vor weißen Zügen; c ist die Stellung nach dem Zug
    const num = c.moveNumber() - (m.color === 'b' ? 1 : 0);
    return m.color === 'w' ? `${num}. ${m.san}` : m.san;
  }

  // ----- Patzer-Verhinderer -----
  SETUP.blunder = ex => {
    const st = T.st;
    Object.assign(st, { phase: 1, fen: ex.fenAfter, tries1: 0 });
    const opp = ex.color === 'white' ? 'black' : 'white';
    setBoard(ex.fenAfter, { movable: opp, lastMove: lastOf(ex.played) });
    RENDER.blunder();
  };
  RENDER.blunder = () => {
    const ex = T.ex, st = T.st;
    const myC = ex.color === 'white' ? 'w' : 'b';
    const playedFig = fig(ex.playedSan || sanOf(ex.fen, ex.played) || ex.played, myC);
    if (st.done) {
      const bestSan = sanOf(ex.fen, ex.best);
      panel(`<div class="tmsg ${st.ok ? 'good' : 'bad'} pop">${st.ok ? (st.info.loss > 0 ? 'Auch sicher.' : 'Genau.') : 'Das war es nicht.'} ${st.info.uci && st.info.loss > 0 ? `Dein Zug ${esc(sanOf(ex.fen, st.info.uci) || '')} geht auch. ` : ''}Bester Zug: <b>${fig(bestSan || ex.best, myC)}</b>.</div>
        <p class="small">Dein Partiezug ${playedFig} verlor ${pct(ex.loss)} Gewinnchance, weil ${esc(punishText(ex))}</p>
        <p class="small"><span class="tag">${esc(MOTIVES[ex.motif]?.name || 'Fehler')}</span></p>
        ${foot()}`);
      return;
    }
    if (st.phase === 1) {
      panel(`<p class="tq"><b>Schritt 1 von 2:</b> Du hast ${playedFig} gespielt. Wie bestraft dich dein Gegner?</p>
        <p class="muted small">Spiele den Zug für ${colName(ex.color === 'white' ? 'black' : 'white')}.</p>
        ${msg()}
        <div class="row trbtns"><button class="btn ghost" data-act="reveal1">Zeigen</button></div>`);
    } else {
      panel(`<div class="tmsg ${st.p1ok ? 'good' : 'hint'}">${st.p1ok ? 'Richtig erkannt' : 'Das war die Drohung'}: ${fig(sanOf(ex.fenAfter, ex.punish) || ex.punish, ex.color === 'white' ? 'b' : 'w')}</div>
        <p class="tq"><b>Schritt 2 von 2:</b> Zurück zu deinem Zug. Finde einen Zug, der das nicht zulässt.</p>
        ${st.hint ? `<div class="tmsg hint">Tipp: ${esc(MOTIVES[ex.motif]?.hint || '')}</div>` : ''}
        ${msg()}
        <div class="row trbtns"><button class="btn ghost" data-act="hint" ${st.hint ? 'disabled' : ''}>Tipp</button><button class="btn ghost" data-act="show">Lösung zeigen</button></div>`);
    }
  };
  function punishText(ex) {
    const s = sanOf(ex.fenAfter, ex.punish);
    const pv = ex.punishPv?.length > 1 ? lineText(ex.fenAfter, ex.punishPv) : s;
    return `dein Gegner mit ${pv} antworten konnte.`;
  }
  function toPhase2(ok) {
    const ex = T.ex, st = T.st;
    st.phase = 2; st.p1ok = ok; st.fen = ex.fen; st.msg = '';
    if (!ok) st.tries++;
    const after = play(ex.fenAfter, ex.punish);
    setBoard(after, { lastMove: lastOf(ex.punish), shapes: [arrow(ex.punish, 'bad')], orientation: ex.color });
    RENDER.blunder();
    const tok = T.token;
    setTimeout(() => { if (tok === T.token && !st.done) setBoard(ex.fen, { movable: ex.color, shapes: [arrow(ex.played, 'bad')] }); }, 1100);
  }
  MOVE.blunder = (from, to) => {
    const ex = T.ex, st = T.st;
    if (st.phase === 1) {
      const uci = uciFrom(st.fen, from, to);
      if (uci === ex.punish || (uci.slice(2, 4) === ex.punish.slice(2, 4) && uci.slice(0, 2) === ex.punish.slice(0, 2))) return toPhase2(true);
      st.tries1++;
      if (st.tries1 >= 2) return toPhase2(false);
      st.msg = 'Nicht ganz. Was greift dein Zug an, was lässt er ungedeckt?'; st.msgCls = 'bad';
      const opp = ex.color === 'white' ? 'black' : 'white';
      setTimeout(() => setBoard(ex.fenAfter, { movable: opp, lastMove: lastOf(ex.played) }), 350);
      return RENDER.blunder();
    }
    judgeFind(from, to, {
      accept: (uci, loss) => { setBoard(play(ex.fen, uci), { lastMove: lastOf(uci), shapes: [arrow(ex.best, 'best')] }); conclude(true, { uci, loss }); },
      onWrong: (uci, why) => {
        st.tries++;
        if (st.tries >= 2) { setBoard(ex.fen, { shapes: [arrow(ex.best, 'best'), arrow(uci, 'bad')] }); return conclude(false, { uci }); }
        st.msg = `${why} Noch ein Versuch.`; st.msgCls = 'bad';
        setTimeout(() => !st.done && setBoard(ex.fen, { movable: ex.color }), 350);
        RENDER.blunder();
      },
    });
  };

  // ----- Intuition -----
  const INTUITION_SECS = 20;
  SETUP.intuition = ex => {
    setBoard(ex.fen, {});
    RENDER.intuition();
    startTimer(INTUITION_SECS, () => conclude(false, { timeout: true }));
  };
  RENDER.intuition = () => {
    const ex = T.ex, st = T.st;
    const myC = ex.color === 'white' ? 'w' : 'b';
    const opts = ex.options.map((u, k) => {
      const cls = st.done ? (u === ex.played ? 'bad' : 'good') + (st.info.pick === u ? ' picked' : '') : '';
      return `<button class="tropt ${cls}" data-u="${u}" ${st.done ? 'disabled' : ''}><span class="troptk">${'ABCD'[k]}</span>${fig(sanOf(ex.fen, u) || u, myC)}</button>`;
    }).join('');
    if (!st.done) {
      panel(`<p class="tq">${colName(ex.color)} am Zug. <b>Einer dieser Züge ist ein Fehler.</b> Welcher?</p>
        <div class="tropts">${opts}</div>
        <p class="muted small">Fahre über einen Zug, um ihn auf dem Brett zu sehen. Du hast ${INTUITION_SECS} Sekunden.</p>`);
    } else {
      panel(`<div class="tmsg ${st.ok ? 'good' : 'bad'} pop">${st.ok ? 'Richtig gespürt.' : st.info.timeout ? 'Zeit abgelaufen.' : 'Leider nicht.'} Der Fehler ist ${fig(ex.playedSan || sanOf(ex.fen, ex.played), myC)}, den du in der Partie gespielt hast.</div>
        <div class="tropts">${opts}</div>
        <p class="small">Er kostete ${pct(ex.loss)} Gewinnchance. Die anderen Züge sind alle in Ordnung, am besten war ${fig(sanOf(ex.fen, ex.best) || ex.best, myC)}.</p>
        ${ex.bestPv?.length > 1 ? `<p class="muted small">Weiter mit: ${esc(lineText(ex.fen, ex.bestPv))}</p>` : ''}
        ${foot()}`);
    }
    $('#trInfo').querySelectorAll('.tropt').forEach(b => {
      const u = b.dataset.u;
      const show = () => !st.done && T.cg.set({ drawable: { shapes: [arrow(u, 'opt')] } });
      b.addEventListener('mouseenter', show); b.addEventListener('focus', show);
      b.addEventListener('click', () => {
        if (st.done) return;
        const ok = u === ex.played;
        T.cg.set({ drawable: { shapes: [arrow(ex.played, 'bad'), arrow(ex.best, 'best')] } });
        conclude(ok, { pick: u });
      });
    });
  };
  MOVE.intuition = () => {};

  // ----- Zeit-Trainer -----
  SETUP.time = ex => {
    const st = T.st;
    st.fen = ex.fen;
    if (ex.think > 0) {
      st.thinking = true;
      setBoard(ex.fen, {});
      RENDER.time();
      startTimer(ex.think, () => { st.thinking = false; go(); }, 'think');
    } else go();
    function go() {
      setBoard(ex.fen, { movable: ex.color });
      RENDER.time();
      startTimer(ex.limit, () => { setBoard(ex.fen, { shapes: [arrow(ex.best, 'best')] }); conclude(false, { timeout: true }); }, 'urgent');
    }
  };
  RENDER.time = () => {
    const ex = T.ex, st = T.st;
    const myC = ex.color === 'white' ? 'w' : 'b';
    const ctx = ex.mode === 'zeitnot'
      ? `In der Partie hattest du hier noch ${ex.left != null ? Math.round(ex.left) + ' s' : 'kaum Zeit'} auf der Uhr.`
      : `In der Partie hast du hier nach ${ex.spent != null ? Math.round(ex.spent) + ' s' : 'kurzer Zeit'} gezogen.`;
    if (st.done) {
      const bestSan = sanOf(ex.fen, ex.best);
      panel(`<div class="tmsg ${st.ok ? 'good' : 'bad'} pop">${st.ok ? `Gelöst${st.info.secs != null ? ` in ${st.info.secs} s` : ''}.` : st.info.timeout ? 'Zeit abgelaufen.' : 'Das war es nicht.'} Bester Zug: <b>${fig(bestSan || ex.best, myC)}</b>.</div>
        <p class="small">${esc(ctx)} Gespielt hast du ${fig(ex.playedSan || '', myC)} (−${pct(ex.loss)}).</p>
        ${ex.mode === 'hastig' ? '<p class="muted small">Faustregel vor jedem Zug: Schachs, Schläge, Drohungen. Für beide Seiten.</p>' : '<p class="muted small">In Zeitnot zählt ein sicherer, einfacher Zug mehr als der perfekte.</p>'}
        ${foot()}`);
      return;
    }
    panel(`<p class="tq">${st.thinking ? '<b>Erst schauen, dann ziehen.</b> Welche Schachs, Schläge und Drohungen gibt es?' : `Finde den besten Zug für ${colName(ex.color)}, bevor die Zeit abläuft.`}</p>
      <p class="muted small">${esc(ctx)}</p>
      <div class="trclock" id="trClock">${st.thinking ? `Brett frei in ${ex.think} s` : `${ex.limit} s`}</div>
      ${msg()}`);
    if (st.updOn === T.token) return;
    st.updOn = T.token;
    const tok = T.token;
    const upd = () => { if (tok !== T.token || T.st.done) return; const b = $('#trBar'), el = $('#trClock'); if (b && el && b.dataset.left) el.textContent = st.thinking ? `Brett frei in ${b.dataset.left} s` : `${b.dataset.left} s`; setTimeout(upd, 200); };
    upd();
  };
  MOVE.time = (from, to) => {
    const ex = T.ex, st = T.st;
    if (st.thinking) return;
    const t0 = T.timer ? T.timer.secs - timeLeft() : null;
    judgeFind(from, to, {
      accept: (uci, loss) => { setBoard(play(ex.fen, uci), { lastMove: lastOf(uci), shapes: [arrow(ex.best, 'best')] }); conclude(true, { uci, loss, secs: t0 != null ? Math.round(t0) : null }); },
      onWrong: (uci, why) => {
        st.tries++;
        if (st.tries >= 2 || !T.timer) { setBoard(ex.fen, { shapes: [arrow(ex.best, 'best'), arrow(uci, 'bad')] }); return conclude(false, { uci }); }
        st.msg = `${why} Schnell, noch ein Versuch.`; st.msgCls = 'bad';
        setTimeout(() => !st.done && setBoard(ex.fen, { movable: ex.color }), 300);
        RENDER.time();
      },
    });
  };

  function lineText(fen, pv) {
    const c = new Chess(fen), out = [];
    pv.slice(0, 5).forEach((u, k) => {
      const num = c.moveNumber(), white = c.turn() === 'w';
      try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); out.push((white ? `${num}. ` : k === 0 ? `${num}... ` : '') + m.san); } catch {}
    });
    return out.join(' ');
  }

  // ---------- Auswertung ----------
  function finish() {
    stopTimer();
    const n = T.queue.length, hits = T.results.filter(Boolean).length;
    const by = {};
    T.queue.forEach((e, k) => { const o = by[e.type] ||= [0, 0]; o[1]++; if (T.results[k]) o[0]++; });
    const scores = Object.keys(by).map(k => {
      const s = trainerScore(T.hist[k]);
      return `<div class="mbar"><span class="mname">${esc(TRAINERS[k].name)}</span><span class="mtrack"><i style="width:${Math.round(by[k][0] / by[k][1] * 100)}%"></i></span><span class="mnum">${by[k][0]}/${by[k][1]}${s.score != null ? ` · ${s.score}` : ''}${s.trend ? ` ${s.trend > 0 ? '▲' : '▼'}${Math.abs(s.trend)}` : ''}</span></div>`;
    }).join('');
    root.innerHTML = `<div class="tpad"><div class="card tdone pop"><h1>${hits} von ${n} geschafft</h1>
      <p class="muted">${hits === n ? 'Stark. Alles gelöst.' : 'Was nicht geklappt hat, kommt morgen wieder. Was gesessen hat, erst in ein paar Tagen.'}</p>
      <div class="mbars">${scores}</div>
      <p class="muted small">Die Zahl hinter dem Ergebnis ist deine Trainer-Wertung (0 bis 100, letzte 30 Aufgaben).</p>
      <div class="row" style="margin-top:20px"><button class="btn primary" id="trAgain">Nächste Runde</button><button class="btn ghost" id="trBack">Zur Übersicht</button></div></div></div>`;
    $('#trBack').onclick = overview;
    const type = T.type;
    $('#trAgain').onclick = () => start(type, true);
  }

  return {
    async open() {
      root.innerHTML = '<div class="tpad"><h1>Trainer</h1><p class="muted">Stellungen aus deinen Partien werden gesammelt …</p></div>';
      T.cards = lsGet('trainerCards', {}); T.hist = lsGet('trainerHist', {});
      try { await load(); } catch (e) { console.error(e); }
      overview();
    },
    // Für andere Bereiche (Cockpit, Tagesplan): Anzahl fälliger Aufgaben
    async counts() { if (!T.loaded) await load(); return Object.fromEntries(KINDS.map(k => [k, { n: T.byType[k].length, due: dueCount(T.byType[k]) }])); },
    start: async type => { if (!T.loaded) await load(); start(type); },
  };
}
