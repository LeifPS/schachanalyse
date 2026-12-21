// Puzzle Rush: 3 oder 5 Minuten, Überleben oder Serie. Die Aufgaben werden
// mit jeder Lösung schwerer, Fehler kosten ein Leben. Am Ende: Rekord,
// Liste aller Aufgaben zum Nachspielen und Teilen.
import { esc } from '../ui.js';
import * as pool from './pool.js';
import * as st from './state.js';
import { RUSH_MODES, rushTarget } from './logic.js';
import { boardLayout, fmtTime, share, sideName } from './kit.js';
import { lineText } from './board.js';

export function rushMenu(root, { back }) {
  const s = st.get();
  root.innerHTML = `<div class="tpad pz-page">
    <div class="pz-hero"><div><p class="eyebrow">Puzzle Rush</p><h1>Wie viele schaffst du?</h1>
    <p class="muted">Die Aufgaben beginnen leicht und werden mit jeder Lösung schwerer. Ein falscher Zug kostet ein Leben, die Aufgabe ist dann weg.</p></div></div>
    <div class="pz-modes">${Object.entries(RUSH_MODES).map(([id, m]) => {
      const r = s.rush[id];
      return `<button class="pz-mode" data-m="${id}"><b>${esc(m.name)}</b><span class="muted small">${esc(m.desc)}</span>
        <span class="pz-best">${r?.best ? `Rekord <b>${r.best}</b> · ${r.runs} Läufe` : 'Noch kein Lauf'}</span></button>`;
    }).join('')}</div>
    <div class="row"><button class="btn ghost" data-a="back">← Übersicht</button></div></div>`;
  root.onclick = e => {
    const m = e.target.closest('[data-m]')?.dataset.m;
    if (m) { root.onclick = null; return runRush(root, m, { back }); }
    if (e.target.closest('[data-a="back"]')) { root.onclick = null; back(); }
  };
}

export async function runRush(root, mode, { back }) {
  const M = RUSH_MODES[mode];
  const { board, panel } = boardLayout(root);
  const R = { i: 0, score: 0, lives: M.lives, list: [], left: M.time, over: false, started: false, cur: null };
  const seen = st.seenSet();
  let timer = null, t0 = 0;
  pool.prefetch([rushTarget(0), rushTarget(5), rushTarget(12)]);

  function tick() {
    if (!M.time || R.over) return;
    R.left = M.time - (performance.now() - t0) / 1000;
    const el = panel.querySelector('.pz-clock');
    if (el) { el.textContent = fmtTime(R.left); el.classList.toggle('low', R.left < 20); }
    if (R.left <= 0) end('Zeit ist um');
  }

  async function next() {
    if (R.over) return;
    const target = rushTarget(R.i);
    if (R.i % 4 === 0) pool.prefetch([rushTarget(R.i + 6), rushTarget(R.i + 10)]);
    const p = await pool.next({ target, seen, spread: 60, maxPlies: 8 });
    if (!p || R.over) return;
    seen.add(p.id);
    R.cur = p;
    board.load(p, {
      delay: R.i === 0 ? 400 : 250, replyDelay: 220,
      onSolved: () => { R.score++; R.list.push({ p, ok: true }); R.i++; st.recordAttempt(p, true); render(); setTimeout(next, 250); },
      onWrong: w => {
        R.lives--; R.list.push({ p, ok: false, wrong: w.uci }); R.i++; st.recordAttempt(p, false);
        board.fail(w.uci); render();
        if (R.lives <= 0) return setTimeout(() => end('Keine Leben mehr'), 700);
        setTimeout(next, 700);
      },
      onTurn: render,
    });
    render();
  }

  function start() {
    R.started = true; t0 = performance.now();
    if (M.time) timer = setInterval(tick, 200);
    next();
  }

  function render() {
    if (R.over) return;
    const hearts = Array.from({ length: M.lives }, (_, k) => `<i class="heart${k < R.lives ? '' : ' lost'}">♥</i>`).join('');
    const p = R.cur;
    panel.innerHTML = `<div class="pthead2"><span>Puzzle Rush · ${esc(M.name)}</span><span class="hearts">${hearts}</span></div>
      <div class="pz-rushbar">${M.time ? `<span class="pz-clock">${fmtTime(R.left)}</span>` : ''}<span class="pz-score">${R.score}</span></div>
      ${!R.started ? `<p class="tq">Bereit?</p><p class="muted small">${esc(M.desc)}</p><button class="btn primary big" data-a="go">Los</button>`
        : `<p class="tq">${p ? `Du spielst ${sideName(board.player)}.` : 'Lade …'}</p><p class="muted small">${p ? `Aufgabe ${R.i + 1} · Schwierigkeit ${p.rating}` : ''}</p>`}
      <div class="pz-runlist">${R.list.map(x => `<span class="${x.ok ? 'ok' : 'no'}" title="${x.p.rating}">${x.ok ? '✓' : '✗'}</span>`).join('')}</div>
      <div class="row pz-foot"><button class="btn ghost sm" data-a="quit">${R.started ? 'Beenden' : '← Zurück'}</button></div>`;
  }

  function end(reason) {
    if (R.over) return;
    R.over = true; clearInterval(timer);
    const s = st.get();
    const rec = (s.rush[mode] ||= { best: 0, runs: 0, last: [] });
    const isBest = R.score > rec.best;
    rec.runs++; rec.best = Math.max(rec.best, R.score);
    rec.last = [R.score, ...rec.last].slice(0, 20);
    s.xp += R.score * 3;
    st.save();
    const hardest = Math.max(0, ...R.list.filter(x => x.ok).map(x => x.p.rating));
    panel.innerHTML = `<div class="pthead2"><span>Puzzle Rush · ${esc(M.name)}</span></div>
      <div class="pz-final pop"><small class="muted">${esc(reason)}</small><b>${R.score}</b><span>${isBest ? '🏆 Neuer Rekord!' : `Rekord ${rec.best}`}</span></div>
      <div class="tstats"><div class="tstat"><b>${hardest || '–'}</b><span>schwerste gelöst</span></div><div class="tstat"><b>${R.list.length}</b><span>Aufgaben</span></div></div>
      <p class="muted small" style="margin-top:14px">Tippe eine Aufgabe an, um die Lösung zu sehen:</p>
      <div class="pz-runlist big">${R.list.map((x, k) => `<button class="${x.ok ? 'ok' : 'no'}" data-k="${k}" title="${x.p.rating}">${x.p.rating}</button>`).join('')}</div>
      <div class="pz-sol muted small"></div>
      <div class="row"><button class="btn primary" data-a="again">Nochmal</button><button class="btn ghost" data-a="share">Teilen</button><button class="btn ghost" data-a="menu">Andere Modi</button></div>`;
  }

  panel.addEventListener('click', async e => {
    const b = e.target.closest('[data-a],[data-k]');
    if (!b) return;
    const a = b.dataset.a;
    if (b.dataset.k != null) {
      const x = R.list[+b.dataset.k];
      panel.querySelectorAll('[data-k]').forEach(z => z.classList.toggle('sel', z === b));
      panel.querySelector('.pz-sol').innerHTML = `Lösung: ${esc(lineText(x.p.fen, x.p.moves))} · <a href="https://lichess.org/training/${esc(x.p.id)}" target="_blank" rel="noopener">Lichess</a>`;
      board.load(x.p, { delay: 0 });
      setTimeout(() => board.playSolution(700), 500);
      return;
    }
    if (a === 'go') return start();
    if (a === 'quit') { if (R.started && !R.over) return end('Beendet'); board.destroy(); return rushMenu(root, { back }); }
    if (a === 'again') { board.destroy(); return runRush(root, mode, { back }); }
    if (a === 'menu') { board.destroy(); return rushMenu(root, { back }); }
    if (a === 'share') {
      const how = await share(`Afterchess Puzzle Rush (${M.name}): ${R.score} Aufgaben gelöst${R.list.length ? `, schwerste ${Math.max(0, ...R.list.filter(x => x.ok).map(x => x.p.rating))}` : ''}.\n${R.list.map(x => x.ok ? '🟩' : '🟥').join('')}`);
      b.textContent = how === 'copied' ? 'Kopiert' : how === 'shared' ? 'Geteilt' : 'Teilen';
    }
  });
  render();
}
