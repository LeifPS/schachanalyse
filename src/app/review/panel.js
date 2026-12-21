// Analyse-Panel: Übersicht, Zugliste, Coach, Engine-Linien, Varianten, Bewertungskurve
import { Chess } from 'chess.js';
import { ENGINES } from '../engine.js';
import { CLASSES, ORDER, fmtScore, winProb, flip } from '../classify.js';
import { fens, whiteScore } from '../game.js';
import { badge, esc, fig, $, $$, drawGraph, avatar, isCCGame, flag } from '../ui.js';
import { MOTIVES } from '../tags.js';
import { explainBox } from '../explain.js';
import { S } from '../core/state.js';
import { goTo, refresh, live, exitVariation } from './control.js';
import { curFen } from './board.js';
import { initReview2, summaryExtra, moveMarks, coachExtra, retryCoach, retryActive } from './review2.js';

export function setPtab(name) {
  $$('.ptab').forEach(x => x.classList.toggle('active', x.dataset.ptab === name));
  $$('.ppane').forEach(p => p.hidden = p.dataset.ppane !== name);
}

export function initPanel() {
  $$('.ptab').forEach(t => t.onclick = () => setPtab(t.dataset.ptab));
  new ResizeObserver(() => renderGraph()).observe($('#graph'));
  initReview2();
}

// ---------- Zugliste, Coach, Varianten ----------
export function renderMoves() {
  const g = S.game, cl = S.rv?.classes;
  let html = '';
  const startBlack = g.plies[0]?.color === 'b';
  const startNo = +(g.startFen.split(' ')[5] || 1);
  for (let i = 0; i < g.plies.length; i++) {
    const p = g.plies[i];
    const no = startNo + Math.floor((i + (startBlack ? 1 : 0)) / 2);
    if (p.color === 'w' || i === 0) html += `<div class="mrow"><span class="mno">${no}.</span>${p.color === 'b' ? '<span class="mv empty">…</span>' : ''}`;
    const c = cl?.[i];
    html += `<button class="mv${S.cur === i + 1 && !S.vari ? ' cur' : ''}" data-i="${i + 1}">${c ? badge(c.cls, 'sm') : ''}${fig(p.san, p.color)}${moveMarks(i)}</button>`;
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
export function toSan(fen, uci) {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
}

export function renderLines() {
  const fen = curFen();
  if (retryActive()) { $('#lines').innerHTML = '<div class="line muted">Engine-Linien sind beim Nochmal-Versuchen ausgeblendet.</div>'; return; }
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

export function renderCoach() {
  const el = $('#coach');
  const rc = retryCoach();
  if (rc) { el.innerHTML = rc; return; }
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
    ${ws ? `<span class="score ${winProb(ws) >= 0.5 ? 'w' : 'b'}">${Math.abs(ws.cp) >= 10000 ? '#' : fmtScore(ws)}</span>` : ''}</div>${coachExtra()}`;
  if (tg && S.topIds?.has(tg.i)) explainBox($('#coachExpl'), g.id, tg);
}

export function renderVariation() {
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
export function renderSummary() {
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
    ${summaryExtra()}
    <button class="btn primary wide" id="startReview">Züge ansehen</button>`;
  $('#startReview').onclick = () => { setPtab('moves'); if (S.cur === 0) goTo(1); };
}

export function renderGraph() {
  if (!S.game) return;
  const marks = (S.rv?.classes || []).map((c, i) => ({ i, cls: c.cls })).filter(m => ['SSS', 'SS', 'C', 'D', 'F', 'V'].includes(m.cls));
  drawGraph($('#graphSvg'), S.rv?.winsWhite || [], { cur: S.vari ? S.vari.base : S.cur, total: S.game.plies.length, marks, onPick: i => { exitVariation(false); goTo(i); } });
}

