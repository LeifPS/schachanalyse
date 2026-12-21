// Übungen für das Sehen am Brett:
//  Blind-Taktik: Stellung kurz ansehen, dann verschwinden die Figuren, die Lösung wird auf leerem Brett eingegeben.
//  Visualisierung: Die ersten Züge stehen nur als Text da, der Lösungszug wird in der Ausgangsstellung eingegeben.
//  Koordinaten: Felder finden oder benennen, 30 Sekunden.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { esc } from '../ui.js';
import * as pool from './pool.js';
import * as st from './state.js';
import { clamp, randomSquare, squareChoices, moveMatches } from './logic.js';
import { boardLayout, fmtTime, sideName } from './kit.js';
import { lineText, toSan, uciMove } from './board.js';

// ---------- Blind-Taktik ----------
const BLIND_LEVELS = [null, { ms: 12000, rd: -400 }, { ms: 8000, rd: -300 }, { ms: 5000, rd: -200 }, { ms: 3500, rd: -100 }, { ms: 2000, rd: 0 }];

export async function runBlind(root, { back }) {
  const { board, panel } = boardLayout(root, { coordinates: true });
  const s = st.get();
  const B = { level: clamp(s.blind.level || 1, 1, 5), row: 0, fails: 0, score: 0, state: 'show', log: [], cur: null };

  async function next() {
    const L = BLIND_LEVELS[B.level];
    const target = Math.max(600, st.ratingOf().r + L.rd);
    B.cur = await pool.next({ target, seen: st.seenSet(), maxPlies: 4, spread: 150 });
    B.state = 'show'; B.log = []; B.wrong = null;
    B.left = L.ms;
    board.load(B.cur, {
      blind: { showMs: L.ms },
      onShow: () => { B.until = performance.now() + L.ms; countdown(); },
      onHide: () => { B.state = 'play'; render(); },
      onStep: x => { B.log.push(x); render(); },
      onSolved: () => result(true),
      onWrong: w => { B.wrong = w; result(false); },
      onTurn: render,
    });
    render();
  }
  function countdown() {
    const el = panel.querySelector('.pz-count');
    const left = B.until - performance.now();
    if (B.state !== 'show') return;
    if (el) el.style.setProperty('--p', clamp(left / BLIND_LEVELS[B.level].ms, 0, 1));
    if (left > 0) requestAnimationFrame(countdown);
  }

  function result(ok) {
    B.state = ok ? 'solved' : 'failed';
    st.recordAttempt(B.cur, ok);
    if (ok) { B.score++; B.row++; B.fails = 0; if (B.row >= 3 && B.level < 5) { B.level++; B.row = 0; B.up = true; } }
    else { board.fail(B.wrong?.uci); B.row = 0; B.fails++; if (B.fails >= 2 && B.level > 1) { B.level--; B.fails = 0; B.down = true; } }
    s.blind.level = B.level; s.blind.best = Math.max(s.blind.best || 0, B.level * 100 + B.score);
    s.xp += ok ? 12 : 1;
    st.save();
    render();
    B.up = B.down = false;
  }

  function render() {
    const L = BLIND_LEVELS[B.level];
    const lv = `<span class="pz-level">Stufe ${B.level}/5 · ${L.ms / 1000} s</span>`;
    let body;
    if (!B.cur) body = '<p class="muted">Lade …</p>';
    else if (B.state === 'show') body = `<p class="tq">Präge dir die Stellung ein.</p><p class="muted small">${sideName(board.player)} ist am Zug${board.lastSan ? ` nach ${esc(board.lastSan)}` : ''}. Gleich verschwinden die Figuren.</p><div class="pz-count"></div>`;
    else if (B.state === 'play') body = `<p class="tq">Finde die Lösung blind.</p><p class="muted small">Tippe erst die Figur an (ihr Feld), dann das Zielfeld.</p>
      <div class="pz-blindlog">${B.log.map(x => `<span class="${x.by}">${x.by === 'me' ? 'Du' : 'Gegner'}: <b>${esc(x.san)}</b></span>`).join('')}</div>
      <div class="row"><button class="btn ghost" data-a="peek">Kurz zeigen</button><button class="btn ghost" data-a="give">Aufgeben</button></div>`;
    else body = `<div class="tmsg ${B.state === 'solved' ? 'good' : 'bad'} pop">${B.state === 'solved' ? 'Richtig, blind gelöst!' : B.wrong?.san ? `${esc(B.wrong.san)} war es nicht.` : 'Nicht gelöst.'}</div>
      ${B.up ? '<div class="tmsg good">Nächste Stufe: weniger Zeit zum Einprägen.</div>' : ''}${B.down ? '<div class="tmsg hint">Eine Stufe zurück.</div>' : ''}
      <p class="muted small">Lösung: ${esc(lineText(B.cur.fen, B.cur.moves))}</p><div class="row"><button class="btn primary" data-a="next">Weiter</button></div>`;
    panel.innerHTML = `<div class="pthead2"><span>Blind-Taktik</span>${lv}</div><div class="pz-sub muted small">${B.score} gelöst in dieser Runde</div>${body}
      <div class="row pz-foot"><button class="btn ghost sm" data-a="back">← Übersicht</button></div>`;
    if (B.state === 'show') countdown();
  }

  panel.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'back') { board.destroy(); return back(); }
    if (a === 'next') return next();
    if (a === 'give') { B.wrong = null; return result(false); }
    if (a === 'peek') { board.reveal(); B.peeked = true; setTimeout(() => { if (B.state === 'play') board.hide(); }, 1200); }
  });
  next();
}

// ---------- Visualisierung ----------
export async function runVis(root, { back }) {
  const { board, panel } = boardLayout(root);
  const s = st.get();
  const V = { level: clamp(s.vis.level || 1, 1, 4), row: 0, fails: 0, score: 0, state: 'play', cur: null };

  async function next() {
    // Stufe k: 2k-1 Züge im Kopf, dann deinen Zug finden
    const n = V.level * 2;
    V.cur = await pool.next({ target: Math.max(700, st.ratingOf().r - 250), seen: st.seenSet(), minPlies: n, spread: 200 });
    if (!V.cur) { panel.innerHTML = '<p>Keine passende Aufgabe.</p>'; return; }
    V.k = n - 1; V.state = 'play'; V.wrong = null;
    const p = V.cur;
    const c = new Chess(p.fen);
    for (const u of p.moves.slice(0, V.k)) uciMove(c, u);
    V.virtual = c;
    V.player = new Chess(p.fen).turn() === 'w' ? 'b' : 'w';
    board.showFen(p.fen, { orientation: V.player === 'w' ? 'white' : 'black' });
    board.tapInput(check);
    board.tap.chess = c;
    render();
  }

  function check(uci) {
    if (V.state !== 'play') return;
    const want = V.cur.moves[V.k];
    let mate = false, legal = true;
    try { const t = new Chess(V.virtual.fen()); uciMove(t, uci); mate = t.isCheckmate(); } catch { legal = false; }
    const ok = legal && moveMatches(uci, want, mate);
    V.state = ok ? 'solved' : 'failed';
    V.wrong = ok ? null : { uci, san: legal ? (() => { const t = new Chess(V.virtual.fen()); return uciMove(t, uci).san; })() : null, legal };
    st.recordAttempt(V.cur, ok);
    if (ok) { V.score++; V.row++; V.fails = 0; if (V.row >= 3 && V.level < 4) { V.level++; V.row = 0; V.up = true; } }
    else { V.row = 0; V.fails++; if (V.fails >= 2 && V.level > 1) { V.level--; V.fails = 0; V.down = true; } }
    s.vis.level = V.level; s.vis.best = Math.max(s.vis.best || 0, V.level * 100 + V.score);
    s.xp += ok ? 12 : 1;
    st.save();
    // Stellung nach den Zügen zeigen, mit richtigem (grün) und falschem (rot) Pfeil
    board.tap = null;
    board.showFen(V.virtual.fen(), { orientation: V.player === 'w' ? 'white' : 'black' });
    const shapes = [{ orig: want.slice(0, 2), dest: want.slice(2, 4), brush: 'good' }];
    if (!ok && legal) shapes.push({ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush: 'bad' });
    board.shapes(shapes);
    render();
    V.up = V.down = false;
  }

  function render() {
    const p = V.cur;
    let body = '';
    if (p) {
      const line = lineText(p.fen, p.moves.slice(0, V.k));
      const sans = toSan(p.fen, p.moves.slice(0, V.k + 1));
      if (V.state === 'play') body = `<p class="tq">Spiel die Züge im Kopf.</p>
        <div class="pz-visline">${esc(line)}</div>
        <p class="muted small">Das Brett zeigt die Stellung <b>vor</b> diesen Zügen. Welcher Zug für ${sideName(V.player)} gewinnt jetzt? Tippe das Startfeld und das Zielfeld der Figur so, wie sie dann steht.</p>`;
      else body = `<div class="tmsg ${V.state === 'solved' ? 'good' : 'bad'} pop">${V.state === 'solved' ? `Richtig: ${esc(sans.at(-1))}` : `Gesucht war ${esc(sans.at(-1))}${V.wrong?.san ? `, nicht ${esc(V.wrong.san)}` : V.wrong && !V.wrong.legal ? ' (dein Zug war in der Stellung nicht möglich)' : ''}.`}</div>
        ${V.up ? '<div class="tmsg good">Nächste Stufe: zwei Züge mehr im Kopf.</div>' : ''}${V.down ? '<div class="tmsg hint">Eine Stufe zurück.</div>' : ''}
        <p class="muted small">Ganze Lösung: ${esc(lineText(p.fen, p.moves))}</p><div class="row"><button class="btn primary" data-a="next">Weiter</button></div>`;
    }
    panel.innerHTML = `<div class="pthead2"><span>Visualisierung</span><span class="pz-level">Stufe ${V.level}/4 · ${V.level * 2 - 1} ${V.level === 1 ? "Zug" : "Züge"}</span></div>
      <div class="pz-sub muted small">${V.score} richtig in dieser Runde</div>${body || '<p class="muted">Lade …</p>'}
      <div class="row pz-foot"><button class="btn ghost sm" data-a="back">← Übersicht</button></div>`;
  }

  panel.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'back') { board.destroy(); return back(); }
    if (a === 'next') next();
  });
  next();
}

// ---------- Koordinaten ----------
export function runCoords(root, { back }) {
  const s = st.get();
  const C = { mode: 'find', side: 'white', state: 'menu', score: 0, miss: 0, target: null, left: 30 };
  root.innerHTML = `<div class="review trainer pz-play"><div class="boardcol"><div class="boardbox"><div class="cg-wrap-host pz-board pz-coords"></div><div class="pz-ask" hidden></div></div></div>
    <aside class="panel tpanel"><div class="tpanelin pz-panel"></div></aside></div>`;
  const el = root.querySelector('.pz-board'), panel = root.querySelector('.pz-panel'), ask = root.querySelector('.pz-ask');
  const cg = Chessground(el, { fen: '8/8/8/8/8/8/8/8', coordinates: false, viewOnly: false, movable: { color: undefined }, drawable: { enabled: false, visible: true }, events: { select: k => tap(k) }, highlight: { lastMove: false } });
  const ro = new ResizeObserver(() => cg.redrawAll()); ro.observe(el);
  let timer, t0;

  function newTarget() {
    C.target = randomSquare(Math.random, C.target);
    if (C.mode === 'find') { ask.hidden = false; ask.textContent = C.target; ask.classList.remove('pop'); void ask.offsetWidth; ask.classList.add('pop'); cg.set({ drawable: { autoShapes: [] } }); }
    else { ask.hidden = true; cg.set({ drawable: { autoShapes: [{ orig: C.target, brush: 'yellow' }] } }); C.choices = squareChoices(C.target); }
    render();
  }
  function tap(k) {
    if (C.state !== 'run' || C.mode !== 'find') return;
    cg.selectSquare(null);
    answer(k === C.target, k);
  }
  function answer(ok, k) {
    if (ok) C.score++; else C.miss++;
    flash(ok, k);
    newTarget();
  }
  function flash(ok, k) {
    el.classList.remove('pz-ok', 'pz-bad'); void el.offsetWidth; el.classList.add(ok ? 'pz-ok' : 'pz-bad');
    if (!ok && k && C.mode === 'find') { cg.set({ drawable: { autoShapes: [{ orig: k, brush: 'red' }, { orig: C.target, brush: 'green' }] } }); }
  }
  function start() {
    C.state = 'run'; C.score = 0; C.miss = 0; C.left = 30;
    cg.set({ orientation: C.side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : C.side, coordinates: false });
    t0 = performance.now();
    timer = setInterval(() => {
      C.left = 30 - (performance.now() - t0) / 1000;
      const c = panel.querySelector('.pz-clock'); if (c) c.textContent = fmtTime(C.left);
      if (C.left <= 0) stop();
    }, 200);
    newTarget();
  }
  function stop() {
    clearInterval(timer); C.state = 'done'; ask.hidden = true;
    const key = `${C.mode}-${C.side}`;
    C.best = (s.coords[key] || 0) < C.score;
    s.coords[key] = Math.max(s.coords[key] || 0, C.score);
    s.xp += C.score;
    st.save();
    cg.set({ drawable: { autoShapes: [] }, coordinates: true });
    render();
  }
  function render() {
    const key = `${C.mode}-${C.side}`;
    let body;
    if (C.state === 'menu' || C.state === 'done') {
      body = `${C.state === 'done' ? `<div class="pz-final pop"><small class="muted">${C.mode === 'find' ? 'Felder gefunden' : 'Felder benannt'}</small><b>${C.score}</b><span>${C.best ? '🏆 Neuer Rekord!' : `Rekord ${s.coords[key] || 0}`}${C.miss ? ` · ${C.miss} daneben` : ''}</span></div>` : '<p class="tq">Koordinaten lernen</p><p class="muted small">Wer die Feldnamen blind kennt, liest Partien und Erklärungen schneller und rechnet sicherer.</p>'}
        <div class="seg">${[['find', 'Feld finden'], ['name', 'Feld benennen']].map(([k, n]) => `<button class="chip${C.mode === k ? ' on' : ''}" data-mode="${k}">${n}</button>`).join('')}</div>
        <div class="seg">${[['white', 'Als Weiß'], ['black', 'Als Schwarz'], ['random', 'Gemischt']].map(([k, n]) => `<button class="chip${C.side === k ? ' on' : ''}" data-side="${k}">${n}</button>`).join('')}</div>
        <p class="muted small">Rekord hier: ${s.coords[key] || 0}</p>
        <button class="btn primary big" data-a="go">${C.state === 'done' ? 'Nochmal' : 'Start'} (30 s)</button>`;
    } else {
      body = `<div class="pz-rushbar"><span class="pz-clock">${fmtTime(C.left)}</span><span class="pz-score">${C.score}</span></div>
        ${C.mode === 'find' ? `<p class="tq">Tippe auf <b>${C.target}</b></p>` : `<p class="tq">Wie heißt das markierte Feld?</p><div class="pz-choices">${C.choices.map(c => `<button class="btn ghost" data-sq="${c}">${c}</button>`).join('')}</div>`}`;
    }
    panel.innerHTML = `<div class="pthead2"><span>Koordinaten</span></div>${body}<div class="row pz-foot"><button class="btn ghost sm" data-a="back">← Übersicht</button></div>`;
  }
  panel.addEventListener('click', e => {
    const b = e.target.closest('[data-a],[data-mode],[data-side],[data-sq]');
    if (!b) return;
    if (b.dataset.mode) { C.mode = b.dataset.mode; return render(); }
    if (b.dataset.side) { C.side = b.dataset.side; cg.set({ orientation: C.side === 'black' ? 'black' : 'white' }); return render(); }
    if (b.dataset.sq) return answer(b.dataset.sq === C.target);
    if (b.dataset.a === 'go') return start();
    if (b.dataset.a === 'back') { clearInterval(timer); ro.disconnect(); cg.destroy(); return back(); }
  });
  addEventListener('keydown', function key(e) {
    if (!panel.isConnected) return removeEventListener('keydown', key);
    if (C.state === 'run' && C.mode === 'name' && /^[1-4]$/.test(e.key)) answer(C.choices[+e.key - 1] === C.target);
  });
  render();
}
