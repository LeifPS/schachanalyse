// Review 2.0: Schlüsselmomente, Rundgang mit Pause-Filter, Nochmal versuchen mit
// neuer Genauigkeit, Zeugnis mit Takeaways, „Warum?“-Erklärungen, Drohungspfeile.
// Hängt sich in die vorhandene Analyse-Ansicht (board/panel/control) ein und baut
// seine Bedienelemente selbst, damit index.html unverändert bleibt.
import { Chess } from 'chess.js';
import { CLASSES } from '../classify.js';
import { fens } from '../game.js';
import { badge, esc, fig, $ } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { mySide } from '../tags.js';
import { S } from '../core/state.js';
import { getEngine } from '../core/engine-ctl.js';
import { cg, updateBoard, setShapes, curFen } from './board.js';
import { goTo, step, exitVariation, refresh } from './control.js';
import { setPtab, renderCoach } from './panel.js';
import { keyMoments, marks, retryList, judgeRetry, KIND_TEXT } from './moments.js';
import { reportCard, takeaways, accAfterRetry, retryAcc } from './report.js';
import { explainMove, threats, sanOf, positionReport, numbered } from './why.js';
import { CSS } from './review2-css.js';

// Zugtypen, bei denen der Rundgang anhält
export const PAUSE_TYPES = [
  { k: 'F', name: 'Patzer' }, { k: 'D', name: 'Fehler' }, { k: 'V', name: 'Verpasst' }, { k: 'C', name: 'Ungenau' },
  { k: 'SSS', name: 'Brillant' }, { k: 'SS', name: 'Großartig' }, { k: 'crit', name: 'Kritisch' },
];
const R = {
  marks: [], moments: [], card: null, take: [], side: null,
  threats: lsGet('threats', false),
  pause: new Set(lsGet('pauseOn', ['F', 'D', 'V', 'SSS', 'SS'])),
  pauseMine: lsGet('pauseMine', true),
  play: null, retry: null, whyOpen: false, gen: 0,
};
export const r2 = R;

// ---------- Einbau ----------
export function initReview2() {
  if (!document.getElementById('r2css')) {
    const st = document.createElement('style');
    st.id = 'r2css'; st.textContent = CSS;
    document.head.appendChild(st);
  }
  // Dritter Reiter „Momente“
  const tabs = $('.ptabs');
  if (tabs && !tabs.querySelector('[data-ptab="moments"]')) {
    const b = document.createElement('button');
    b.className = 'ptab'; b.dataset.ptab = 'moments'; b.textContent = 'Momente';
    tabs.appendChild(b);
    b.onclick = () => setPtab('moments');
    const pane = document.createElement('div');
    pane.className = 'ppane'; pane.dataset.ppane = 'moments'; pane.id = 'moments'; pane.hidden = true;
    $('.panel').appendChild(pane);
  }
  // Steuerung: Abspielen und Drohungen
  const ctr = $('.controls');
  if (ctr && !$('#cPlay')) {
    const play = document.createElement('button');
    play.className = 'ctl'; play.id = 'cPlay'; play.title = 'Rundgang abspielen, hält bei gewählten Zügen (Leertaste)';
    play.innerHTML = PLAY_ICON;
    play.onclick = togglePlay;
    ctr.insertBefore(play, $('#cFlip'));
    const th = document.createElement('button');
    th.className = 'ctl' + (R.threats ? '' : ' off'); th.id = 'cThreat'; th.title = 'Drohungen als roten Pfeil zeigen (T)';
    th.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2L1 21h22zm-1 7h2v6h-2zm0 8h2v2h-2z"/></svg>';
    th.onclick = toggleThreats;
    ctr.appendChild(th);
  }
  document.addEventListener('keydown', e => {
    if ($('#view-review')?.hidden || e.target.closest('input,textarea,select')) return;
    if (e.key === ' ') { togglePlay(); e.preventDefault(); }
    else if (e.key === 't') toggleThreats();
    else if (e.key === 'n') nextMoment(1);
    else if (e.key === 'w') { R.whyOpen = !R.whyOpen; renderCoach(); }
  });
  // Klicks auf eigene Schaltflächen im Coach/Panel
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-r2]');
    if (!a) return;
    const act = a.dataset.r2;
    if (act === 'why') { R.whyOpen = !R.whyOpen; renderCoach(); }
    else if (act === 'retry') startRetry(a.dataset.i != null ? +a.dataset.i : null);
    else if (act === 'moments') { setPtab('moments'); renderMoments(); }
    else if (act === 'next') nextMoment(1);
    else if (act === 'prev') nextMoment(-1);
    else if (act === 'go') { stopPlay(); exitVariation(false); goTo(+a.dataset.ply); setPtab('moves'); }
    else if (act === 'pause') togglePause(a.dataset.k);
    else if (act === 'mine') { R.pauseMine = !R.pauseMine; lsSet('pauseMine', R.pauseMine); renderMoments(); }
    else if (act === 'play') togglePlay();
    else if (act === 'r-hint') retryHint();
    else if (act === 'r-solve') retryReveal();
    else if (act === 'r-skip') retryNext(false);
    else if (act === 'r-next') retryNext(true);
    else if (act === 'r-end') endRetry();
  });
}

// Neue Partie: alles zurücksetzen
export function resetReview2() {
  stopPlay();
  R.gen++;
  R.retry = null; R.marks = []; R.moments = []; R.card = null; R.take = []; R.side = null; R.whyOpen = false;
  renderMoments();
}

// Nach fertiger Analyse: Marken, Momente, Zeugnis berechnen
export function computeReview2() {
  const g = S.game;
  if (!g || g.free || !S.rv?.classes) { R.marks = []; R.moments = []; R.card = null; R.take = []; renderMoments(); return; }
  const side = mySide(g);
  R.side = side ? side[0] : (S.orient === 'white' ? 'w' : 'b');
  R.marks = marks(g, S.rv, S.evals);
  R.moments = keyMoments(g, S.rv, S.evals, null, { max: 10 });
  const tags = tagsAll();
  try {
    R.card = reportCard(g, S.rv, R.side, tags);
    R.take = takeaways(g, S.rv, R.side, tags, R.card);
  } catch (e) { console.warn('Zeugnis fehlgeschlagen', e); R.card = null; R.take = []; }
  renderMoments();
}
// Tags beider Seiten (S.tags enthält nur die eigene Seite, wenn sie bekannt ist)
function tagsAll() { return [...(S.tags?.values() || [])]; }

// ---------- Zeugnis im Übersichts-Reiter ----------
export function summaryExtra() {
  if (!R.card || !S.rv?.classes) return '';
  const nRetry = retryList(S.game, S.rv, R.side).length;
  const who = R.side === 'w' ? S.game.white.name : S.game.black.name;
  const rows = R.card.areas.map(a => `<div class="r2-area${a.score == null ? ' none' : ''}" title="${esc(a.hint)}">
      <span class="r2-aname">${esc(a.name)}</span>
      ${a.score == null ? '<span class="muted small">–</span>' : `<span class="r2-bar"><i class="g-${a.grade.cls}" style="width:${a.score}%"></i></span><span class="r2-sc">${a.score}</span>`}
      ${a.detail ? `<span class="r2-det muted">${esc(a.detail)}</span>` : ''}</div>`).join('');
  const tk = R.take.map(t => `<li${t.i != null ? ` data-r2="go" data-ply="${t.i + 1}" class="link"` : ''}>${esc(t.text)}</li>`).join('');
  return `<div class="r2-card">
      <div class="r2-h"><span>Zeugnis</span><span class="muted small">${esc(who)}</span></div>
      ${rows}
    </div>
    <div class="r2-take"><div class="r2-h"><span>Das nimmst du mit</span></div><ul>${tk}</ul></div>
    <div class="r2-actions">
      <button class="btn ghost sm" data-r2="moments">Schlüsselmomente (${R.moments.length})</button>
      ${nRetry ? `<button class="btn ghost sm" data-r2="retry">Fehler nochmal versuchen (${nRetry})</button>` : ''}
    </div>`;
}

// ---------- Reiter „Momente“ ----------
export function renderMoments() {
  const el = $('#moments');
  if (!el) return;
  const g = S.game;
  if (!g || g.free) { el.innerHTML = '<p class="muted pad">Schlüsselmomente gibt es für geladene Partien.</p>'; return; }
  if (!S.rv?.classes) { el.innerHTML = '<div class="sumwait"><div class="spinner"></div><p>Die Partie wird analysiert …</p></div>'; return; }
  const items = R.moments.map(m => {
    const c = S.rv.classes[m.i];
    const sw = m.before != null && m.after != null ? `${Math.round(m.before * 100)} → ${Math.round(m.after * 100)} %` : '';
    const mine = m.color === R.side;
    return `<button class="r2-mom${S.cur === m.ply && !S.vari ? ' cur' : ''}" data-r2="go" data-ply="${m.ply}">
      ${badge(c.cls)}<span class="r2-mmv">${moveLabel(g.plies[m.i])}</span>
      <span class="r2-mk">${esc(KIND_TEXT[m.kind])}${mine ? '' : ' (Gegner)'}${m.turned ? ' · Wendepunkt' : ''}${m.critical ? ' · Kritisch' : ''}${m.tricky ? ' · Knifflig' : ''}</span>
      <span class="r2-sw muted">${sw}</span></button>`;
  }).join('') || '<p class="muted small">Keine großen Ausschläge in dieser Partie.</p>';
  const chips = PAUSE_TYPES.map(p => `<button class="chip${R.pause.has(p.k) ? ' on' : ''}" data-r2="pause" data-k="${p.k}">${p.name}</button>`).join('');
  const nRetry = retryList(g, S.rv, R.side).length;
  el.innerHTML = `
    <div class="r2-sec">
      <div class="r2-h"><span>Schlüsselmomente</span><span class="muted small">Aus Sicht der Gewinnchance</span></div>
      <div class="r2-moms">${items}</div>
      <div class="r2-nav"><button class="btn ghost sm" data-r2="prev">← Voriger</button><button class="btn ghost sm" data-r2="next">Nächster Moment →</button></div>
    </div>
    <div class="r2-sec">
      <div class="r2-h"><span>Rundgang</span><button class="btn ${R.play ? 'ghost' : 'primary'} sm" data-r2="play">${R.play ? 'Anhalten' : 'Abspielen'}</button></div>
      <p class="muted small">Spielt die Partie ab und hält bei diesen Zügen an:</p>
      <div class="chips">${chips}</div>
      <label class="r2-check"><input type="checkbox" data-r2="mine" ${R.pauseMine ? 'checked' : ''}> Nur bei meinen Zügen anhalten</label>
    </div>
    <div class="r2-sec">
      <div class="r2-h"><span>Nochmal versuchen</span></div>
      ${nRetry ? `<p class="muted small">Spiele deine ${nRetry} größten Fehler noch einmal. Am Ende siehst du, wie genau die Partie dann gewesen wäre.</p>
        <button class="btn primary wide" data-r2="retry">Fehler nochmal versuchen</button>` : '<p class="muted small">Keine Fehler zum Wiederholen. Stark gespielt!</p>'}
    </div>`;
}

// „5.“ bzw. „5…“ plus Zug mit Figurensymbol
function moveLabel(p) {
  const full = numbered(p.fen, [p.san]);
  const no = full.slice(0, full.length - p.san.length);
  return `${esc(no)}${fig(p.san, p.color)}`;
}

function nextMoment(dir) {
  if (!R.moments.length) return;
  stopPlay();
  const cur = S.vari ? S.vari.base : S.cur;
  const list = dir > 0 ? R.moments.filter(m => m.ply > cur) : R.moments.filter(m => m.ply < cur).reverse();
  const m = list[0] || (dir > 0 ? R.moments[0] : R.moments.at(-1));
  exitVariation(false);
  goTo(m.ply);
  setPtab('moves');
  R.whyOpen = true; renderCoach();
}

// ---------- Rundgang mit Pause-Filter ----------
function togglePause(k) {
  if (R.pause.has(k)) R.pause.delete(k); else R.pause.add(k);
  lsSet('pauseOn', [...R.pause]);
  renderMoments();
}
function shouldPause(i) {
  const c = S.rv?.classes?.[i];
  if (!c) return false;
  if (R.pauseMine && R.side && S.game.plies[i].color !== R.side) {
    // Brillant/Großartig des Gegners interessiert auch nicht
    return false;
  }
  if (R.pause.has(c.cls)) return true;
  if (R.pause.has('crit') && R.marks[i]?.critical) return true;
  return false;
}
function togglePlay() { if (R.play) stopPlay(); else startPlay(); }
function startPlay() {
  if (!S.game || R.retry) return;
  if (S.vari) exitVariation(false);
  if (S.cur >= S.game.plies.length) goTo(0);
  setPtab('moves');
  R.whyOpen = false;
  const tick = () => {
    if (!R.play) return;
    if (S.cur >= S.game.plies.length) { stopPlay(); return; }
    goTo(S.cur + 1);
    if (shouldPause(S.cur - 1)) { stopPlay(); R.whyOpen = true; renderCoach(); return; }
    R.play = setTimeout(tick, 1100);
  };
  R.play = setTimeout(tick, 350);
  paintPlay();
}
export function stopPlay() {
  if (R.play) clearTimeout(R.play);
  R.play = null;
  paintPlay();
}
const PLAY_ICON = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/><path d="M3 5h2v14H3z" opacity=".5"/></svg>';
const PAUSE_ICON = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
function paintPlay() {
  const b = $('#cPlay');
  if (b) { b.innerHTML = R.play ? PAUSE_ICON : PLAY_ICON; b.classList.toggle('on', !!R.play); }
  const mb = $('#moments [data-r2="play"]');
  if (mb) { mb.textContent = R.play ? 'Anhalten' : 'Abspielen'; mb.className = `btn ${R.play ? 'ghost' : 'primary'} sm`; }
}

// ---------- Drohungen und Pfeile ----------
function toggleThreats() {
  R.threats = !R.threats; lsSet('threats', R.threats);
  $('#cThreat')?.classList.toggle('off', !R.threats);
  setShapes();
}
// Zusätzliche Pfeile für das Brett (von board.setShapes aufgerufen)
export function extraShapes() {
  const out = [];
  if (R.retry) {
    const t = R.retry;
    if (t.hint && t.phase === 'ask') out.push({ orig: t.hint, brush: 'best' });
    if (t.phase === 'shown' || t.phase === 'done') {
      const best = S.evals[t.list[t.k].i]?.lines?.[0]?.pv?.[0];
      if (best) out.push({ orig: best.slice(0, 2), dest: best.slice(2, 4), brush: 'best' });
    }
    return out;
  }
  if (!R.threats || !S.game) return out;
  const fen = curFen();
  const turn = fen.split(' ')[1];
  // Was droht die Seite, die gerade gezogen hat? (roter Pfeil)
  const th = threats(fen, turn === 'w' ? 'b' : 'w')[0];
  if (th && (th.kind === 'matt' || th.value >= 2)) out.push({ orig: th.from, dest: th.to, brush: 'threat' });
  return out;
}
export const SHAPE_BRUSHES = {
  threat: { key: 'threat', color: '#e5484d', opacity: 0.8, lineWidth: 10 },
};
export const retryActive = () => !!R.retry;

// ---------- Marken in der Zugliste ----------
export function moveMarks(i) {
  const m = R.marks[i];
  if (!m) return '';
  return (m.critical ? '<i class="r2-crit" title="Kritisch: nur ein Zug hält die Stellung"></i>' : '') +
    (m.tricky ? '<i class="r2-trk" title="Knifflig: schwer zu sehen"></i>' : '');
}

// ---------- Coach-Ergänzungen ----------
// Liefert zusätzliches HTML für den Coach bei Halbzug S.cur (Partie, keine Variante)
export function coachExtra() {
  if (!S.game || S.vari || S.cur === 0 || !S.rv?.classes) return '';
  const i = S.cur - 1;
  const p = S.game.plies[i];
  const c = S.rv.classes[i];
  const m = R.marks[i] || {};
  const labels = [];
  if (m.critical) labels.push('<span class="r2-lab crit">Kritischer Moment</span>');
  if (m.tricky) labels.push('<span class="r2-lab trk">Knifflig</span>');
  const mom = R.moments.find(x => x.i === i);
  if (mom?.turned) labels.push('<span class="r2-lab turn">Wendepunkt</span>');
  const err = ['C', 'D', 'F', 'V'].includes(c.cls) && p.color === R.side && c.best;
  let html = labels.length ? `<div class="r2-labs">${labels.join('')}</div>` : '';
  html += `<div class="r2-cbtns"><button class="btn ghost sm" data-r2="why">${R.whyOpen ? 'Erklärung ausblenden' : 'Warum?'}</button>
    ${err ? `<button class="btn ghost sm" data-r2="retry" data-i="${i}">Nochmal versuchen</button>` : ''}
    ${R.moments.length ? '<button class="btn ghost sm" data-r2="next">Nächster Moment →</button>' : ''}</div>`;
  if (R.whyOpen) html += whyHtml(i);
  return html;
}

const whyCache = new Map();
function whyHtml(i) {
  const key = `${S.game.id}|${i}|${S.rv.classes[i].cls}`;
  let secs = whyCache.get(key);
  if (!secs) {
    const p = S.game.plies[i];
    try { secs = explainMove(p, S.rv.classes[i], S.evals[i]?.lines?.[0]?.pv || [], S.evals[i + 1]?.lines?.[0]?.pv || []); }
    catch (e) { console.warn(e); secs = []; }
    whyCache.set(key, secs);
    if (whyCache.size > 300) whyCache.delete(whyCache.keys().next().value);
  }
  if (!secs.length) return '';
  return `<div class="r2-why">${secs.map(s => `<div class="r2-ws"><b>${esc(s.title)}</b><ul>${s.points.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}
    <div class="muted small">Regelbasierte Erklärung aus Engine-Linien und Stellungsmerkmalen.</div></div>`;
}

// Erklärung für das freie Brett/Varianten: nur Stellungsbild
export function positionHtml(fen) {
  const color = fen.split(' ')[1];
  const pts = positionReport(fen, color);
  if (!pts.length) return '';
  return `<div class="r2-why"><ul>${pts.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></div>`;
}

// ---------- Nochmal versuchen ----------
function startRetry(onlyI = null) {
  const g = S.game;
  if (!g || !S.rv?.classes) return;
  stopPlay();
  let list = retryList(g, S.rv, R.side);
  if (onlyI != null) {
    const one = list.find(x => x.i === onlyI) || { i: onlyI, cls: S.rv.classes[onlyI].cls, loss: S.rv.classes[onlyI].loss };
    list = [one, ...list.filter(x => x.i > onlyI)];
  }
  if (!list.length) return;
  S.live.token++; S.engine?.stop();
  exitVariation(false);
  R.retry = { list, k: 0, tries: 0, results: new Map(), phase: 'ask', hint: null, msg: '', gen: R.gen, single: onlyI != null };
  S.orient = R.side === 'b' ? 'black' : 'white';
  setPtab('moves');
  showRetry();
}
function showRetry() {
  const t = R.retry;
  const it = t.list[t.k];
  S.cur = it.i;
  refresh();
  if (t.phase === 'ask') {
    // Nur die eigene Seite darf ziehen
    cg.set({ movable: { color: R.side === 'w' ? 'white' : 'black' } });
  }
}
// Vom Brett aufgerufen: true, wenn der Zug hier behandelt wurde
export function retryMove(from, to) {
  const t = R.retry;
  if (!t || S.vari) return false;
  if (t.phase !== 'ask') { updateBoard(); return true; }
  const it = t.list[t.k];
  const fen = fens(S.game)[it.i];
  const c = new Chess(fen);
  const piece = c.get(from);
  const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
  let m;
  try { m = c.move({ from, to, promotion: promo }); } catch { updateBoard(); return true; }
  const uci = m.lan;
  const ev = S.evals[it.i];
  const played = S.game.plies[it.i].uci;
  let j = judgeRetry(ev, uci, { played });
  if (j.needEngine) {
    t.phase = 'wait'; t.msg = `${m.san} wird geprüft …`;
    renderCoach();
    const gen = R.gen;
    evalAfter(c).then(lines => {
      if (R.retry !== t || gen !== R.gen) return;
      j = judgeRetry(ev, uci, { played, afterLines: lines });
      t.phase = 'ask';
      afterJudge(t, it, m, j);
    });
    return true;
  }
  afterJudge(t, it, m, j);
  return true;
}
async function evalAfter(c) {
  if (c.isCheckmate()) return [{ mate: 0 }];
  if (c.isDraw()) return [{ cp: 0 }];
  try {
    const eng = await getEngine();
    eng.stop();
    const r = await eng.analyze(c.fen(), { depth: Math.min(16, S.depth), multipv: 1, movetime: 1200 });
    return r?.lines?.length ? r.lines : null;
  } catch { return null; }
}
function afterJudge(t, it, m, j) {
  if (j.ok) {
    t.results.set(it.i, { solved: true, tries: t.tries + 1, acc: retryAcc(j.Wb, j.Wp), san: m.san });
    t.phase = 'done';
    t.msg = j.best ? `${m.san} ist der beste Zug!` : `${m.san} ist gut (−${Math.round((j.loss || 0) * 100)} %). Bester Zug war ${sanOf(fens(S.game)[it.i], S.evals[it.i].lines[0].pv[0])}.`;
    // Zug auf dem Brett stehen lassen
    renderCoach(); setShapes();
    return;
  }
  t.tries++;
  if (j.same) t.msg = `${m.san} war dein Partiezug. Finde etwas Besseres.`;
  else if (j.loss != null) t.msg = `${m.san} kostet ${Math.round(j.loss * 100)} % Gewinnchance. Versuch es nochmal.`;
  else t.msg = `${m.san} ist nicht gut genug. Versuch es nochmal.`;
  if (t.tries >= 2 && !t.hint) retryHint(false);
  if (t.tries >= 3) { retryReveal(); return; }
  updateBoard();
  cg.set({ movable: { color: R.side === 'w' ? 'white' : 'black' } });
  renderCoach();
}
function retryHint(paint = true) {
  const t = R.retry;
  if (!t) return;
  const it = t.list[t.k];
  const best = S.evals[it.i]?.lines?.[0]?.pv?.[0];
  if (!best) return;
  t.hint = best.slice(0, 2);
  if (paint) { setShapes(); renderCoach(); }
}
function retryReveal() {
  const t = R.retry;
  if (!t) return;
  const it = t.list[t.k];
  t.results.set(it.i, { solved: false, tries: t.tries });
  t.phase = 'shown';
  const best = S.evals[it.i]?.lines?.[0]?.pv?.[0];
  t.msg = best ? `Die Lösung war ${sanOf(fens(S.game)[it.i], best)}.` : '';
  updateBoard();
  cg.set({ movable: { color: undefined } });
  setShapes(); renderCoach();
}
function retryNext(keep) {
  const t = R.retry;
  if (!t) return;
  const it = t.list[t.k];
  if (!keep && !t.results.has(it.i)) t.results.set(it.i, { solved: false, tries: t.tries, skipped: true });
  t.k++; t.tries = 0; t.hint = null; t.msg = ''; t.phase = 'ask';
  if (t.k >= t.list.length) { t.phase = 'end'; t.k = t.list.length - 1; updateBoard(); cg.set({ movable: { color: undefined } }); setShapes(); renderCoach(); return; }
  showRetry();
}
function endRetry() {
  R.retry = null;
  refresh();
}

// Coach-Inhalt während „Nochmal versuchen“
export function retryCoach() {
  const t = R.retry;
  if (!t) return null;
  const g = S.game;
  if (t.phase === 'end') {
    const solved = [...t.results.values()].filter(r => r.solved).length;
    const old = S.rv.summary?.[R.side]?.acc;
    const neu = accAfterRetry(g, S.rv.classes, R.side, t.results);
    const rows = t.list.map(it => {
      const r = t.results.get(it.i) || {};
      return `<li>${badge(it.cls, 'sm')} ${moveLabel(g.plies[it.i])} → ${r.solved ? `<b class="ok">${esc(r.san)}</b>${r.tries > 1 ? ` <span class="muted">(${r.tries}. Versuch)</span>` : ''}` : '<span class="muted">nicht gelöst</span>'}</li>`;
    }).join('');
    return `<div class="r2-retry end">
      <div class="r2-h"><span>Geschafft: ${solved} von ${t.list.length} gelöst</span></div>
      ${old != null && neu != null ? `<div class="r2-accs"><div><span class="muted small">Genauigkeit</span><b>${old.toFixed(1)}</b></div><span class="r2-arrow">→</span><div><span class="muted small">Mit deinen Lösungen</span><b class="ok">${neu.toFixed(1)}</b></div></div>` : ''}
      <ul class="r2-rlist">${rows}</ul>
      <button class="btn primary wide" data-r2="r-end">Zurück zur Analyse</button></div>`;
  }
  const it = t.list[t.k];
  const p = g.plies[it.i];
  const head = `<div class="r2-h"><span>Nochmal versuchen ${t.single && t.list.length === 1 ? '' : `· ${t.k + 1} von ${t.list.length}`}</span><span class="muted small">${CLASSES[it.cls].name}</span></div>`;
  const task = `<p>In der Partie kam ${moveLabel(p)} (${badge(it.cls, 'sm')}). Finde einen besseren Zug für ${p.color === 'w' ? 'Weiß' : 'Schwarz'}.</p>`;
  const msg = t.msg ? `<div class="r2-msg ${t.phase === 'done' ? 'good' : t.phase === 'shown' ? 'bad' : t.phase === 'wait' ? 'wait' : 'try'}">${esc(t.msg)}</div>` : '';
  let btns;
  if (t.phase === 'done' || t.phase === 'shown') btns = `<button class="btn primary sm" data-r2="r-next">${t.k + 1 < t.list.length ? 'Weiter' : 'Auswertung'}</button>${t.phase === 'done' ? '<button class="btn ghost sm" data-r2="why">Warum?</button>' : ''}`;
  else btns = `<button class="btn ghost sm" data-r2="r-hint"${t.hint ? ' disabled' : ''}>Tipp</button><button class="btn ghost sm" data-r2="r-solve">Lösung zeigen</button><button class="btn ghost sm" data-r2="r-skip">Überspringen</button>`;
  const dots = t.list.map((x, k) => { const r = t.results.get(x.i); return `<i class="${r ? (r.solved ? 'yes' : 'no') : k === t.k ? 'cur' : ''}"></i>`; }).join('');
  const why = (t.phase === 'done' || t.phase === 'shown') && R.whyOpen ? whyHtml(it.i) : '';
  return `<div class="r2-retry">${head}<div class="r2-dots">${dots}</div>${task}${msg}<div class="r2-cbtns">${btns}<button class="btn ghost sm" data-r2="r-end">Beenden</button></div>${why}</div>`;
}
