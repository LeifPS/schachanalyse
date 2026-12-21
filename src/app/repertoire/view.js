// Repertoire-Werkstatt: Ansicht. Tabs: Übersicht, Aufbauen, Üben, Abweichungen,
// Verbessern, Verwalten (PGN, aus Partien, Export).
import { Chess } from 'chess.js';
import { $, $$, esc } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import * as M from './model.js';
import { query, setOwnGames, bandFor, openingName } from './explorer-bridge.js';
import { myGames, myRating, resetGames } from './games.js';
import { makeBoard, arrow } from './board.js';
import { injectStyle } from './style.js';
import { sym } from '../core/icons.js';

const SIDE_NAME = { w: 'Weiß', b: 'Schwarz' };
const pct = v => (v == null ? '–' : Math.round(v * 100) + ' %');

function movesText(sans, from = 0) {
  return sans.map((s, i) => { const p = from + i; return (p % 2 === 0 ? `${p / 2 + 1}. ` : i === 0 ? `${(p - 1) / 2 + 1}… ` : '') + s; }).join(' ');
}
function fenAfter(sans) { const c = new Chess(); for (const s of sans) c.move(s); return c.fen(); }
const scoreFor = (side, m) => { const t = (m.white || 0) + (m.draws || 0) + (m.black || 0); if (!t) return null; return ((side === 'w' ? m.white : m.black) + m.draws / 2) / t; };

export function initRepertoire(deps = {}) {
  const root = $('#repertoire');
  const X = {
    rep: M.normalizeRep(lsGet('rep', null)), cards: lsGet('repcards', {}) || {},
    side: lsGet('repSide', 'w'), tab: 'home', band: null, rating: null,
    ed: { path: [] }, board: null, games: null, msg: null,
  };
  const save = () => { X.rep.upd = Date.now(); lsSet('rep', X.rep); };
  const saveCards = () => lsSet('repcards', X.cards);
  document.addEventListener('afterchess:profile', () => { resetGames(); X.games = null; });

  async function ensureGames() {
    if (!X.games) { X.games = await myGames(); setOwnGames(X.games); }
    if (X.rating == null) { X.rating = await myRating(); X.band = bandFor(X.rating); }
    return X.games;
  }

  function dropBoard() { X.board?.destroy(); X.board = null; }

  // ---------- Rahmen ----------
  function shell(body) {
    const st = M.stats(X.rep, X.side);
    const ms = M.mastery(X.rep, X.side, X.cards);
    const due = M.planSession(X.rep, X.side, X.cards).dueCount;
    const tabs = [['home', 'Übersicht'], ['build', 'Aufbauen'], ['train', 'Üben', due], ['dev', 'Abweichungen'], ['imp', 'Verbessern'], ['manage', 'Verwalten']];
    root.innerHTML = `<div class="tpad rp">
      <div class="rp-head"><div><h2>Repertoire-Werkstatt</h2><p class="muted">Dein eigenes Repertoire: aufbauen, gegen echte Antworten üben und mit deinen Partien abgleichen.</p></div>
        <div class="rp-side">${['w', 'b'].map(s => `<button data-side="${s}" class="${X.side === s ? 'on' : ''}"><i class="${s}"></i>${SIDE_NAME[s]}</button>`).join('')}</div></div>
      <div class="rp-tiles">
        <div class="rp-tile"><b>${st.lines}</b><span>Linien</span></div>
        <div class="rp-tile"><b>${st.myPositions}</b><span>eigene Stellungen</span></div>
        <div class="rp-tile"><b>${st.replies}</b><span>vorbereitete Gegnerzüge</span></div>
        <div class="rp-tile"><b>${due}</b><span>Linien fällig</span></div>
        <div class="rp-tile"><b>${ms.total ? Math.round(ms.solid / ms.total * 100) : 0} %</b><span>sicher gelernt</span><div class="bar"><i style="width:${ms.total ? ms.solid / ms.total * 100 : 0}%"></i></div></div>
      </div>
      <div class="rp-tabs" role="tablist">${tabs.map(([k, n, c]) => `<button role="tab" data-tab="${k}" class="${X.tab === k ? 'on' : ''}">${n}${c ? `<span class="n">${c}</span>` : ''}</button>`).join('')}</div>
      <div id="rpBody">${body || ''}</div></div>`;
    $$('#repertoire [data-side]').forEach(b => b.onclick = () => { X.side = b.dataset.side; lsSet('repSide', X.side); X.ed.path = []; go(X.tab); });
    $$('#repertoire [data-tab]').forEach(b => b.onclick = () => go(b.dataset.tab));
    return $('#rpBody');
  }

  function go(tab, opts = {}) {
    dropBoard();
    X.tab = tab;
    ({ home, build, train, dev, imp, manage }[tab] || home)(opts);
  }

  const emptyBox = () => `<div class="rp-card hl rp-empty"><h3>Noch kein Repertoire für ${SIDE_NAME[X.side]}</h3><p>Erzeuge es aus deinen Partien, lade eine PGN oder baue es Zug für Zug auf.</p>
    <div class="rp-inline" style="justify-content:center;margin-top:10px"><button class="btn primary" data-go="manage">Aus meinen Partien erzeugen</button><button class="btn ghost" data-go="build">Selbst aufbauen</button></div></div>`;
  const wireGo = el => el.querySelectorAll('[data-go]').forEach(b => b.onclick = () => go(b.dataset.go));

  // ---------- Übersicht ----------
  async function home() {
    const body = shell('<p class="muted">Lade …</p>');
    const plan = M.planSession(X.rep, X.side, X.cards);
    const empty = !X.rep[X.side].pos[M.START];
    let devHtml = '';
    try {
      const games = await ensureGames();
      if (!empty && games.length) {
        const r = M.deviationReport(X.rep, X.side, games);
        devHtml = `<div class="rp-card"><h3>Abgleich mit deinen Partien</h3><p>${r.games} Partien mit ${SIDE_NAME[X.side]}. ${pct(r.inRep)} liefen bis zum Ende deiner Vorbereitung, im Schnitt ${r.avgDepth.toFixed(1)} Halbzüge im Repertoire.</p>
          <p>${r.deviated.length} Stellen, an denen du abgewichen bist, ${r.novelty.length} Gegnerzüge ohne Antwort.</p><button class="btn ghost sm" data-go="dev">Ansehen</button></div>`;
      }
    } catch {}
    if (X.tab !== 'home') return;
    body.innerHTML = empty ? emptyBox() : `<div class="rp-cards">
      <div class="rp-card hl"><h3>Heute üben</h3><p>${plan.dueCount} fällige Linien, ${plan.newCount} neue Linien.</p><button class="btn primary" data-go="train">Training starten</button></div>
      <div class="rp-card"><h3>Sparring</h3><p>Der Gegner antwortet wie echte Spieler deiner Stärke. Lücken in deiner Vorbereitung werden sofort sichtbar.</p><button class="btn ghost sm" id="rpSpar">Sparring starten</button></div>
      ${devHtml}
      <div class="rp-card"><h3>Verbessern</h3><p>Wo spielst du Züge, mit denen Spieler deiner Stärke schlechter abschneiden als mit der Alternative?</p><button class="btn ghost sm" data-go="imp">Vorschläge ansehen</button></div>
    </div>`;
    wireGo(body);
    $('#rpSpar')?.addEventListener('click', () => startSparring());
  }

  // ---------- Aufbauen (Editor) ----------
  function build(opts = {}) {
    if (opts.path) X.ed.path = opts.path.slice();
    const body = shell(`<div class="review trainer" style="padding:0;justify-content:start"><div class="boardcol"><div class="boardbox"><div id="rpBd" class="cg-wrap-host"></div></div></div><aside class="panel rp-panel" id="rpEd"></aside></div>`);
    void body;
    X.board = makeBoard($('#rpBd'), { orientation: X.side === 'w' ? 'white' : 'black', onMove: uci => edMove(uci) });
    if (opts.add) { const k = M.posKey(fenAfter(X.ed.path)); M.addMove(X.rep, X.side, k, opts.add); save(); X.ed.path.push(opts.add); }
    edRender();
  }
  const edKey = () => M.posKey(fenAfter(X.ed.path));
  function edMove(uci) {
    const key = edKey();
    const st = M.step(key, uci);
    if (!st) return edRender();
    if (!X.rep[X.side].pos[key]?.[st.san]) { M.addMove(X.rep, X.side, key, uci); save(); }
    X.ed.path.push(st.san);
    edRender();
  }
  async function edRender() {
    const path = X.ed.path, fen = fenAfter(path), key = M.posKey(fen);
    const mine = M.isMyTurn(X.side, key);
    const list = M.moveList(X.rep, X.side, key);
    const c = new Chess(fen);
    const last = (() => { if (!path.length) return undefined; const c2 = new Chess(fenAfter(path.slice(0, -1))); const m = c2.move(path[path.length - 1]); return [m.from, m.to]; })();
    X.board.set(fen, { last, shapes: list.map((m, i) => arrow(m.uci, i === 0 ? (mine ? 'green' : 'blue') : 'paleBlue')) });
    const op = openingName(deps.openings?.(), fen);
    const crumbs = path.map((s, i) => `${i % 2 === 0 ? `<b>${i / 2 + 1}.</b>` : ''}<button data-ply="${i + 1}" class="${i === path.length - 1 ? 'cur' : ''}">${esc(s)}</button>`).join('');
    const note = X.rep[X.side].notes[key] || '';
    $('#rpEd').innerHTML = `
      <div><h4>Stellung</h4><div class="rp-crumbs"><button data-ply="0" class="${path.length ? '' : 'cur'}">Start</button>${crumbs}</div>${op ? `<p class="muted small" style="margin:6px 0 0">${esc(op[0])} · ${esc(op[1])}</p>` : ''}</div>
      <div class="rp-nav"><button class="btn ghost sm" id="rpFirst" aria-label="Zum Anfang">${sym('first')}</button><button class="btn ghost sm" id="rpBack" aria-label="Zurück">${sym('back')}</button><button class="btn ghost sm" id="rpFwd" aria-label="Vor">${sym('forward')}</button></div>
      <div><h4>${mine ? 'Dein Zug hier' : 'Vorbereitete Gegnerzüge'}</h4>
        ${list.length ? list.map((m, i) => `<div class="rp-mv"><span class="san" data-goto="${esc(m.san)}">${esc(m.san)}</span>${i === 0 && mine ? '<span class="rp-pill main">Hauptzug</span>' : ''}<span class="rp-grow"></span>
          ${i > 0 && mine ? `<button class="btn ghost sm" data-main="${esc(m.san)}">Hauptzug</button>` : ''}<button class="btn ghost sm" data-del="${esc(m.san)}" title="Zug und alles danach entfernen">✕</button></div>`).join('')
        : `<p class="muted small" style="margin:4px 0">${c.isGameOver() ? 'Partie zu Ende.' : mine ? 'Noch nicht festgelegt. Spiel deinen Zug auf dem Brett oder wähle unten.' : 'Spiel Gegnerzüge auf dem Brett oder nimm die häufigsten aus der Liste unten.'}</p>`}
        ${list.length && mine && list.length > 1 ? '<p class="muted small" style="margin:6px 0 0">Mehrere eigene Züge: Beim Üben wird der Hauptzug verlangt.</p>' : ''}</div>
      <div><h4>Was hier gespielt wird <span id="rpSrc"></span></h4><div id="rpX" class="small muted">Lade …</div></div>
      <div><h4>Engine</h4><div id="rpEng" class="rp-eng"><button class="btn ghost sm" id="rpEngGo" ${deps.getEngine ? '' : 'disabled'}>Stockfish fragen</button></div></div>
      <div><h4>Notiz zur Stellung</h4><textarea id="rpNote" class="rp-note" placeholder="Plan, Idee, Falle …">${esc(note)}</textarea></div>`;
    $$('#rpEd [data-ply]').forEach(b => b.onclick = () => { X.ed.path = path.slice(0, +b.dataset.ply); edRender(); });
    $$('#rpEd [data-goto]').forEach(b => b.onclick = () => { X.ed.path.push(b.dataset.goto); edRender(); });
    $$('#rpEd [data-main]').forEach(b => b.onclick = () => { M.setMain(X.rep, X.side, key, b.dataset.main); save(); edRender(); });
    $$('#rpEd [data-del]').forEach(b => b.onclick = () => { M.removeMove(X.rep, X.side, key, b.dataset.del); save(); edRender(); });
    $('#rpFirst').onclick = () => { X.ed.path = []; edRender(); };
    $('#rpBack').onclick = () => { X.ed.path.pop(); edRender(); };
    $('#rpFwd').onclick = () => { if (list[0]) { X.ed.path.push(list[0].san); edRender(); } };
    $('#rpNote').onchange = e => { M.setNote(X.rep, X.side, key, e.target.value); save(); };
    $('#rpEngGo')?.addEventListener('click', () => engineLines(fen, $('#rpEng'), san => { edMove(M.step(key, san).uci); }));
    await ensureGames().catch(() => {});
    const b = await query(fen, X.band);
    if (edKey() !== key || !$('#rpX')) return;
    explorerList($('#rpX'), $('#rpSrc'), b, key, san => edMove(M.step(key, san).uci));
  }

  function explorerList(el, srcEl, b, key, onAdd) {
    if (!b?.moves?.length) { el.innerHTML = 'Keine Daten zu dieser Stellung.'; return; }
    const SRC = { explorer: 'Spieler deiner Stärke', mine: 'deine Partien', book: 'Eröffnungsbibliothek' };
    if (srcEl) srcEl.innerHTML = `<span class="rp-pill src">${SRC[b.source] || ''}</span>`;
    const inRep = X.rep[X.side].pos[key] || {};
    el.classList.remove('muted');
    el.innerHTML = b.moves.slice(0, 8).map(m => {
      const t = (m.white || 0) + (m.draws || 0) + (m.black || 0);
      const wdl = t ? `<span class="wdl" title="Weiß ${pct(m.white / t)} · Remis ${pct(m.draws / t)} · Schwarz ${pct(m.black / t)}"><i style="width:${m.white / t * 100}%"></i><i style="width:${m.draws / t * 100}%"></i><i style="width:${m.black / t * 100}%"></i></span>` : '<span class="muted small">ohne Ergebnis</span>';
      const has = !!inRep[m.san];
      return `<div class="rp-x ${has ? 'mine' : ''}"><span class="san" data-xs="${esc(m.san)}">${esc(m.san)}</span>${wdl}<span class="pct">${pct(m.share ?? m.games / b.total)}</span><button class="add ${has ? 'in' : ''}" data-xa="${esc(m.san)}" title="${has ? 'Im Repertoire' : 'Ins Repertoire'}">${has ? '✓' : '+'}</button></div>`;
    }).join('');
    el.querySelectorAll('[data-xa],[data-xs]').forEach(x => x.onclick = () => onAdd(x.dataset.xa || x.dataset.xs));
  }

  async function engineLines(fen, el, onAdd) {
    el.innerHTML = '<span class="muted small">Stockfish rechnet …</span>';
    try {
      const eng = await deps.getEngine();
      const r = await eng.analyze(fen, { depth: 18, multipv: 3, movetime: 4000 });
      const white = fen.split(' ')[1] === 'w';
      el.innerHTML = r.lines.map(l => {
        const c = new Chess(fen), sans = [];
        for (const u of l.pv.slice(0, 6)) { try { sans.push(c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; } }
        const v = l.mate != null ? `#${(white ? 1 : -1) * l.mate}` : (((white ? 1 : -1) * l.cp) / 100).toFixed(2);
        return `<div><span class="ev">${l.mate == null && (white ? l.cp : -l.cp) > 0 ? '+' : ''}${v}</span><span class="pv">${esc(sans.join(' '))}</span><button class="btn ghost sm" data-ea="${esc(sans[0] || '')}">+</button></div>`;
      }).join('') || '<span class="muted small">Keine Züge.</span>';
      el.querySelectorAll('[data-ea]').forEach(b => b.onclick = () => b.dataset.ea && onAdd(b.dataset.ea));
    } catch { el.innerHTML = '<span class="muted small">Engine nicht verfügbar.</span>'; }
  }

  // ---------- Üben ----------
  function train() {
    const plan = M.planSession(X.rep, X.side, X.cards);
    const empty = !X.rep[X.side].pos[M.START];
    const body = shell();
    if (empty) { body.innerHTML = emptyBox(); return wireGo(body); }
    body.innerHTML = `<div class="rp-cards">
      <div class="rp-card hl"><h3>Wiederholen</h3><p>${plan.dueCount ? `${plan.dueCount} Linien sind fällig.` : 'Nichts fällig. Gut gemacht.'}</p><button class="btn primary" id="rpDue" ${plan.dueCount ? '' : 'disabled'}>Fällige üben</button></div>
      <div class="rp-card"><h3>Neue Linien lernen</h3><p>${plan.newCount ? `${plan.newCount} Linien noch nie geübt. Pro Runde bis zu 5.` : 'Alle Linien schon gesehen.'}</p><button class="btn ghost sm" id="rpNew" ${plan.newCount ? '' : 'disabled'}>Lernen</button></div>
      <div class="rp-card"><h3>Sparring gegen echte Antworten</h3><p>Der Gegner zieht so, wie Spieler deiner Stärke wirklich ziehen, auch abseits deiner Vorbereitung.</p><button class="btn ghost sm" id="rpSpar2">Starten</button></div>
      <div class="rp-card"><h3>Alles durchgehen</h3><p>Jede Linie einmal, unabhängig von der Fälligkeit (${plan.totalLines} Linien).</p><button class="btn ghost sm" id="rpAll">Alle Linien</button></div></div>`;
    $('#rpDue')?.addEventListener('click', () => startDrill(plan.due.map(d => ({ line: d.line, learn: false }))));
    $('#rpNew')?.addEventListener('click', () => startDrill(plan.fresh.map(d => ({ line: d.line, learn: true }))));
    $('#rpSpar2').onclick = () => startSparring();
    $('#rpAll').onclick = () => startDrill(M.lines(X.rep, X.side).sort(() => Math.random() - .5).slice(0, 30).map(line => ({ line, learn: false })));
  }

  function trainerShell() {
    dropBoard();
    root.innerHTML = `<div class="review trainer rp-train"><div class="boardcol"><div class="boardbox"><div id="rpTb" class="cg-wrap-host"></div></div></div><aside class="panel tpanel"><div class="tpanelin" id="rpTi"></div></aside></div>`;
    injectStyle();
  }

  // Linien-Drill (MoveTrainer): Gegnerzüge kommen automatisch, eigene Züge aus dem Kopf
  function startDrill(queue, focusKey) {
    if (!queue.length) return go('train');
    trainerShell();
    const S = { queue, qi: 0, ply: 0, tries: 0, ok: 0, bad: 0, chess: new Chess(), msg: null, focusKey };
    X.board = makeBoard($('#rpTb'), { orientation: X.side === 'w' ? 'white' : 'black', onMove: uci => mv(uci) });
    X.board.gate(() => S.chess.turn() === X.side && !S.done);
    const cur = () => S.queue[S.qi];
    function lastOf(m) { return m ? [m.from, m.to] : undefined; }
    function startLine() { S.ply = 0; S.tries = 0; S.chess = new Chess(); S.msg = null; S.lineBad = 0; S.done = false; S.last = undefined; adv(); }
    function adv() {
      const L = cur().line;
      if (S.ply >= L.sans.length) return lineDone();
      if (S.chess.turn() !== X.side) {
        draw(); info();
        setTimeout(() => { if (cur()?.line !== L) return; const m = S.chess.move(L.sans[S.ply]); S.ply++; S.last = lastOf(m); adv(); }, 420);
        return;
      }
      draw(); info();
    }
    function draw(shapes = []) {
      const L = cur().line;
      const hint = cur().learn && S.chess.turn() === X.side && S.ply < L.sans.length ? (() => { const c = new Chess(S.chess.fen()); const m = c.move(L.sans[S.ply]); return [arrow(m.from + m.to)]; })() : [];
      X.board.set(S.chess.fen(), { last: S.last, shapes: [...hint, ...shapes] });
    }
    function mv(uci) {
      const L = cur().line, key = M.posKey(S.chess.fen());
      const st = M.step(key, uci);
      if (st && st.san === L.sans[S.ply]) {
        const k = M.cardKey(X.side, key);
        if (cur().learn && !X.cards[k]) X.cards[k] = { box: 0, due: Date.now() + M.GAPS[0], seen: 1, hits: 0, last: Date.now() };
        else M.grade(X.cards, k, S.tries === 0);
        saveCards();
        if (S.tries === 0) S.ok++;
        const m = S.chess.move(st.san); S.ply++; S.tries = 0; S.msg = null; S.last = lastOf(m);
        return adv();
      }
      S.tries++;
      if (S.tries === 1) S.bad++, S.lineBad++;
      const alt = st && X.rep[X.side].pos[key]?.[st.san];
      S.msg = alt ? { t: 'hint', s: `${st.san} steht auch in deinem Repertoire, hier üben wir aber ${L.sans[S.ply]}.` } : S.tries >= 2 ? { t: 'bad', s: `Richtig wäre ${L.sans[S.ply]}.` } : { t: 'bad', s: 'Nicht dein Repertoirezug. Noch ein Versuch.' };
      if (alt) { S.tries--; if (S.tries === 0) { S.bad--; S.lineBad--; } }
      let shapes = [];
      if (S.tries >= 2) { const c = new Chess(S.chess.fen()); const m = c.move(L.sans[S.ply]); shapes = [arrow(m.from + m.to)]; }
      draw(shapes); info();
    }
    function info() {
      const L = cur().line, key = M.posKey(S.chess.fen());
      const note = X.rep[X.side].notes[key];
      $('#rpTi').innerHTML = `<div class="pthead2"><span>Linie ${S.qi + 1} von ${S.queue.length}</span></div>
        <div class="rp-prog"><i style="width:${(S.qi / S.queue.length) * 100}%"></i></div>
        <p class="muted small">${SIDE_NAME[X.side]} · ${cur().learn ? 'Neu: folge dem Pfeil' : 'Aus dem Kopf'}</p>
        <p class="omoves">${esc(movesText(L.sans.slice(0, S.ply))) || '&nbsp;'}</p>
        <p class="tq">${S.chess.turn() === X.side ? 'Dein Zug.' : 'Der Gegner zieht …'}</p>
        ${S.msg ? `<div class="rp-msg ${S.msg.t}">${esc(S.msg.s)}</div>` : ''}${note ? `<div class="rp-msg">${esc(note)}</div>` : ''}
        <div class="rp-inline"><button class="btn ghost sm" id="rpHint">Tipp</button><button class="btn ghost sm" id="rpQuit">Beenden</button></div>`;
      $('#rpHint').onclick = () => { if (S.chess.turn() !== X.side) return; if (S.tries === 0) { S.tries = 1; S.bad++; S.lineBad++; } const c = new Chess(S.chess.fen()); const m = c.move(L.sans[S.ply]); draw([{ orig: m.from, brush: 'green' }]); };
      $('#rpQuit').onclick = () => go('train');
    }
    function lineDone() {
      S.done = true; draw();
      const nxt = S.qi + 1 < S.queue.length;
      $('#rpTi').innerHTML = `<h3>${S.lineBad ? 'Linie geschafft' : 'Fehlerfrei'}</h3><p class="muted">${esc(movesText(cur().line.sans))}</p>
        <p>${S.lineBad ? `${S.lineBad} Fehlgriff${S.lineBad > 1 ? 'e' : ''}. Diese Stellungen kommen bald wieder.` : 'Kommt erst später wieder.'}</p>
        <div class="rp-inline">${nxt ? '<button class="btn primary" id="rpNext">Nächste Linie</button>' : '<button class="btn primary" id="rpEnd">Fertig</button>'}<button class="btn ghost sm" id="rpEdit">Im Editor öffnen</button></div>`;
      $('#rpNext')?.addEventListener('click', () => { S.qi++; startLine(); });
      $('#rpEnd')?.addEventListener('click', () => summary());
      $('#rpEdit').onclick = () => go('build', { path: cur().line.sans });
    }
    function summary() {
      $('#rpTi').innerHTML = `<h3>Runde beendet</h3><p>${S.queue.length} Linien, ${S.ok} Züge auf Anhieb richtig, ${S.bad} Fehlgriffe.</p><div class="rp-inline"><button class="btn primary" id="rpBackT">Zurück</button></div>`;
      $('#rpBackT').onclick = () => go('train');
    }
    startLine();
  }

  // Sparring: Gegner zieht wie echte Spieler (Explorer), Lücken werden gesammelt
  async function startSparring() {
    if (!X.rep[X.side].pos[M.START]) return go('train');
    await ensureGames().catch(() => {});
    trainerShell();
    const S = { chess: new Chess(), sans: [], ok: 0, bad: 0, tries: 0, gaps: [], msg: null, state: 'play' };
    X.board = makeBoard($('#rpTb'), { orientation: X.side === 'w' ? 'white' : 'black', onMove: uci => mv(uci) });
    X.board.gate(() => S.chess.turn() === X.side && (S.state === 'play' || S.state === 'free'));
    const key = () => M.posKey(S.chess.fen());
    function draw(shapes = []) { X.board.set(S.chess.fen(), { last: S.last, shapes }); }
    async function adv() {
      draw();
      const k = key();
      if (S.chess.isGameOver()) return end('Partie zu Ende.');
      if (S.chess.turn() === X.side) {
        if (!M.moveList(X.rep, X.side, k).length) return end('Hier endet deine Vorbereitung.');
        return info();
      }
      info();
      const b = await query(S.chess.fen(), X.band);
      const pick = M.pickReply(X.rep, X.side, k, b, { repOnly: false });
      if (!pick) return end('Hier endet deine Vorbereitung.');
      await new Promise(r => setTimeout(r, 380));
      const share = b?.moves?.find(m => m.san === pick)?.share;
      const m = S.chess.move(pick); S.sans.push(m.san); S.last = [m.from, m.to];
      if (!X.rep[X.side].pos[k]?.[m.san]) {
        S.gaps.push({ path: S.sans.slice(), san: m.san, share });
        S.state = 'gap';
        S.msg = { t: 'bad', s: `Der Gegner spielt ${m.san}${share ? ` (${pct(share)} der Partien)` : ''}. Darauf hast du nichts vorbereitet.` };
        draw(); return info();
      }
      adv();
    }
    function mv(uci) {
      const k = key(), st = M.step(k, uci);
      if (!st) return draw();
      if (S.state === 'free') {
        const m = S.chess.move(st.san); S.sans.push(m.san); S.last = [m.from, m.to];
        S.state = 'freeDone'; draw(); return freeCheck(k, st.san);
      }
      const list = M.moveList(X.rep, X.side, k);
      if (list.some(m => m.san === st.san)) {
        M.grade(X.cards, M.cardKey(X.side, k), S.tries === 0); saveCards();
        if (S.tries === 0) S.ok++;
        S.tries = 0; S.msg = null;
        const m = S.chess.move(st.san); S.sans.push(m.san); S.last = [m.from, m.to];
        return adv();
      }
      S.tries++; if (S.tries === 1) S.bad++;
      S.msg = S.tries >= 2 ? { t: 'bad', s: `Dein Repertoire sagt ${list[0].san}.` } : { t: 'bad', s: 'Nicht dein Repertoirezug. Noch ein Versuch.' };
      draw(S.tries >= 2 ? [arrow(list[0].uci)] : []); info();
    }
    async function freeCheck(k, san) {
      S.msg = { t: 'hint', s: `Du hast ${san} gespielt. Stockfish prüft …` }; info();
      let txt = '';
      try {
        const eng = await deps.getEngine();
        const r = await eng.analyze(M.keyFen(k), { depth: 16, multipv: 3, movetime: 3000 });
        const best = r.lines[0];
        const c = new Chess(M.keyFen(k));
        const bestSan = c.move({ from: best.pv[0].slice(0, 2), to: best.pv[0].slice(2, 4), promotion: best.pv[0][4] }).san;
        const mineLine = r.lines.find(l => M.step(k, l.pv[0])?.san === san);
        txt = bestSan === san ? `${san} ist auch der Zug von Stockfish.` : mineLine ? `${san} ist unter den besten drei. Stockfish bevorzugt ${bestSan}.` : `Stockfish empfiehlt ${bestSan}.`;
        S.engineBest = bestSan;
      } catch { txt = 'Engine nicht verfügbar.'; }
      S.msg = { t: 'hint', s: txt }; S.freeSan = san; S.freeKey = k; info();
    }
    function info() {
      const gapBtns = S.state === 'gap' ? `<div class="rp-inline"><button class="btn primary" id="rpFree">Antwort selbst finden</button><button class="btn ghost sm" id="rpGapEd">Im Editor vorbereiten</button><button class="btn ghost sm" id="rpGoOn">Weiter (neue Partie)</button></div>` : '';
      const freeBtns = S.state === 'freeDone' && S.freeSan ? `<div class="rp-inline"><button class="btn primary" id="rpTake">${esc(S.freeSan)} ins Repertoire</button>${S.engineBest && S.engineBest !== S.freeSan ? `<button class="btn ghost sm" id="rpTakeE">${esc(S.engineBest)} ins Repertoire</button>` : ''}<button class="btn ghost sm" id="rpGoOn">Neue Partie</button></div>` : '';
      $('#rpTi').innerHTML = `<div class="pthead2"><span>Sparring · ${SIDE_NAME[X.side]}</span></div>
        <p class="muted small">Gegner wie echte Spieler${X.rating ? ` um ${X.rating}` : ''}. ${S.ok} richtig, ${S.bad} Fehlgriffe, ${S.gaps.length} Lücken.</p>
        <p class="omoves">${esc(movesText(S.sans)) || '&nbsp;'}</p>
        <p class="tq">${S.state === 'free' ? 'Was würdest du hier spielen?' : S.state === 'play' ? (S.chess.turn() === X.side ? 'Dein Zug.' : 'Der Gegner überlegt …') : ''}</p>
        ${S.msg ? `<div class="rp-msg ${S.msg.t}">${esc(S.msg.s)}</div>` : ''}${gapBtns}${freeBtns}
        <div class="rp-inline"><button class="btn ghost sm" id="rpQuit">Beenden</button></div>`;
      $('#rpFree')?.addEventListener('click', () => { S.state = 'free'; S.msg = null; draw(); info(); });
      $('#rpGapEd')?.addEventListener('click', () => go('build', { path: S.sans }));
      $('#rpGoOn')?.addEventListener('click', restart);
      $('#rpTake')?.addEventListener('click', () => take(S.freeSan));
      $('#rpTakeE')?.addEventListener('click', () => take(S.engineBest));
      $('#rpQuit').onclick = () => go('train');
    }
    function take(san) {
      // Gegnerzug und Antwort ins Repertoire
      const prev = S.sans.slice(0, -1);
      M.addLine(X.rep, X.side, [...prev, san]);
      M.setMain(X.rep, X.side, M.posKey(fenAfter(prev)), san);
      save();
      S.msg = { t: 'good', s: `${san} steht jetzt in deinem Repertoire.` }; S.state = 'saved'; info();
      $('#rpTi .rp-inline').insertAdjacentHTML('afterbegin', '<button class="btn primary" id="rpGoOn2">Neue Partie</button>');
      $('#rpGoOn2').onclick = restart;
    }
    function end(why) {
      S.state = 'end'; draw();
      $('#rpTi').innerHTML = `<h3>${esc(why)}</h3><p class="muted">${esc(movesText(S.sans))}</p><p>${S.ok} Züge richtig, ${S.bad} Fehlgriffe.</p>
        ${S.gaps.length ? `<h4>Gefundene Lücken</h4><div class="rp-gaps">${S.gaps.map((g, i) => `<div class="rp-mv"><span class="rp-grow">${esc(movesText(g.path))}</span><button class="btn ghost sm" data-gp="${i}">Vorbereiten</button></div>`).join('')}</div>` : ''}
        <div class="rp-inline"><button class="btn primary" id="rpGoOn">Neue Partie</button><button class="btn ghost sm" id="rpQuit">Beenden</button></div>`;
      $$('#rpTi [data-gp]').forEach(b => b.onclick = () => go('build', { path: S.gaps[+b.dataset.gp].path }));
      $('#rpGoOn').onclick = restart; $('#rpQuit').onclick = () => go('train');
    }
    function restart() { Object.assign(S, { chess: new Chess(), sans: [], tries: 0, msg: null, state: 'play', last: undefined, freeSan: null, engineBest: null }); adv(); }
    adv();
  }

  // ---------- Abweichungen ----------
  async function dev() {
    const body = shell('<p class="muted">Gleiche deine Partien ab …</p>');
    const games = await ensureGames().catch(() => []);
    if (X.tab !== 'dev') return;
    if (!X.rep[X.side].pos[M.START]) { body.innerHTML = emptyBox(); return wireGo(body); }
    if (!games.length) { body.innerHTML = `<div class="rp-card rp-empty"><h3>Noch keine Partien</h3><p>Lade deine chess.com-Partien im Profil, dann zeigt dir die Werkstatt, wo du von deinem Repertoire abweichst.</p><button class="btn primary" id="rpProf" style="align-self:center">Zum Profil</button></div>`; $('#rpProf').onclick = () => deps.show?.('profile'); return; }
    const r = M.deviationReport(X.rep, X.side, games);
    const byId = new Map(games.map(g => [g.id, g]));
    const row = (e, i, kind) => {
      const path = (M.pathTo(X.rep, X.side, e.key) || []);
      const t = kind === 'deviated'
        ? `Zug ${e.label} Du spieltest <b>${esc(e.played)}</b> statt <b>${esc(e.expected)}</b>`
        : `Zug ${e.label} Gegner spielte <b>${esc(e.played)}</b><span class="rp-pill gap">keine Antwort</span>`;
      return `<div class="rp-row"><div><div class="t">${t}</div><div class="s">${e.n} Partie${e.n > 1 ? 'n' : ''} · <span class="${e.score < 0.45 ? 'bad' : e.score > 0.55 ? 'ok' : ''}">${pct(e.score)} Punkte</span></div></div>
        <div class="acts">${kind === 'deviated'
          ? `<button class="btn ghost sm" data-k="${kind}" data-i="${i}" data-a="drill">Üben</button><button class="btn ghost sm" data-k="${kind}" data-i="${i}" data-a="take">${esc(e.played)} übernehmen</button>`
          : `<button class="btn primary sm" data-k="${kind}" data-i="${i}" data-a="prep">Antwort festlegen</button>`}
          ${byId.get(e.games[0]?.id)?.pgn && deps.openGame ? `<button class="btn ghost sm" data-k="${kind}" data-i="${i}" data-a="game">Partie</button>` : ''}</div>
        <div class="path">${esc(movesText(path))}</div></div>`;
    };
    body.innerHTML = `<div class="rp-tiles" style="margin-bottom:12px">
        <div class="rp-tile"><b>${r.games}</b><span>Partien mit ${SIDE_NAME[X.side]}</span></div>
        <div class="rp-tile"><b>${pct(r.inRep)}</b><span>bis zum Ende im Repertoire</span><div class="bar"><i style="width:${r.inRep * 100}%"></i></div></div>
        <div class="rp-tile"><b>${r.avgDepth.toFixed(1)}</b><span>Halbzüge im Repertoire (Ø)</span></div></div>
      <h3>Hier bist du abgewichen</h3>
      <div class="rp-list">${r.deviated.slice(0, 25).map((e, i) => row(e, i, 'deviated')).join('') || '<p class="muted">Keine Abweichungen. Du hältst dich an dein Repertoire.</p>'}</div>
      <h3 style="margin-top:18px">Gegnerzüge ohne Antwort</h3>
      <div class="rp-list">${r.novelty.slice(0, 25).map((e, i) => row(e, i, 'novelty')).join('') || '<p class="muted">Keine Lücken in deinen Partien.</p>'}</div>`;
    $$('#rpBody [data-a]').forEach(b => b.onclick = () => {
      const e = r[b.dataset.k][+b.dataset.i], path = M.pathTo(X.rep, X.side, e.key) || [];
      if (b.dataset.a === 'drill') {
        const line = M.lines(X.rep, X.side, { max: 50 }).find(l => l.keys.includes(e.key)) || { sans: [...path, e.expected], keys: [] };
        startDrill([{ line, learn: false }]);
      } else if (b.dataset.a === 'take') { M.addMove(X.rep, X.side, e.key, e.played, { main: true }); save(); dev(); }
      else if (b.dataset.a === 'prep') go('build', { path, add: e.played });
      else if (b.dataset.a === 'game') { const g = byId.get(e.games[0].id); deps.openGame(g.pgn, { id: g.id, url: g.url }, e.games[0].ply); }
    });
  }

  // ---------- Verbessern ----------
  async function imp() {
    const body = shell('<p class="muted">Suche Stellungen, an denen ein anderer Zug mehr bringt …</p>');
    const games = await ensureGames().catch(() => []);
    if (X.tab !== 'imp') return;
    if (!games.length) { body.innerHTML = `<div class="rp-card rp-empty"><h3>Noch keine Partien</h3><p>Der Verbesserer braucht deine Partien aus dem Profil.</p><button class="btn primary" id="rpProf" style="align-self:center">Zum Profil</button></div>`; $('#rpProf').onclick = () => deps.show?.('profile'); return; }
    const tree = M.positionStats(games, X.side, 20);
    const book = new Map();
    const keys = [...tree].filter(([k, n]) => M.isMyTurn(X.side, k) && n.n >= 2).map(([k]) => k);
    for (const k of keys) book.set(k, await query(M.keyFen(k), X.band));
    if (X.tab !== 'imp') return;
    const cands = M.improverCandidates(tree, X.side, k => book.get(k)).slice(0, 20);
    body.innerHTML = cands.length ? `<p class="muted">Sortiert nach Wirkung: wie oft du die Stellung hattest und wie viel der bessere Zug bringt.</p><div class="rp-list">${cands.map((c, i) => {
      const path = tree.get(c.key).path;
      const inRep = X.rep[X.side].pos[c.key] || {};
      return `<div class="rp-row"><div><div class="t">Statt <b>${esc(c.played)}</b> ${c.best ? `lieber <b>${esc(c.best.san)}</b>` : 'etwas anderes'}</div>
        <div class="s">Du: ${c.n}× gespielt, ${pct(c.myScore)} Punkte${c.bookMine != null ? ` · Spieler deiner Stärke: ${esc(c.played)} ${pct(c.bookMine)}` : ''}${c.best ? `, ${esc(c.best.san)} ${pct(c.best.exp)}` : ''}</div><div class="s" id="rpIe${i}"></div></div>
        <div class="acts">${c.best && !(Object.keys(inRep)[0] === c.best.san) ? `<button class="btn primary sm" data-ia="take" data-i="${i}">${esc(c.best.san)} ins Repertoire</button>` : c.best ? '<span class="rp-pill main">im Repertoire</span>' : ''}
          ${deps.getEngine ? `<button class="btn ghost sm" data-ia="eng" data-i="${i}">Engine</button>` : ''}<button class="btn ghost sm" data-ia="ed" data-i="${i}">Ansehen</button></div>
        <div class="path">Nach ${esc(movesText(path)) || 'dem Start'}</div></div>`;
    }).join('')}</div>` : '<div class="rp-card rp-empty"><h3>Nichts zu verbessern gefunden</h3><p>In den Stellungen, die du öfter hattest, spielst du Züge, die mindestens so gut abschneiden wie die Alternativen.</p></div>';
    $$('#rpBody [data-ia]').forEach(b => b.onclick = async () => {
      const c = cands[+b.dataset.i], path = tree.get(c.key).path;
      if (b.dataset.ia === 'take') {
        if (!M.pathTo(X.rep, X.side, c.key)) M.addLine(X.rep, X.side, path);
        M.addMove(X.rep, X.side, c.key, c.best.san, { main: true }); save(); b.outerHTML = '<span class="rp-pill main">im Repertoire</span>';
      } else if (b.dataset.ia === 'ed') go('build', { path });
      else {
        const el = $(`#rpIe${b.dataset.i}`); el.textContent = 'Stockfish rechnet …';
        try {
          const eng = await deps.getEngine();
          const ev = async san => { const st = M.step(c.key, san); const r = await eng.analyze(M.keyFen(st.to), { depth: 16, multipv: 1, movetime: 2500 }); const l = r.lines[0]; return l.mate != null ? -Math.sign(l.mate) * 10000 : -l.cp; };
          const a = await ev(c.played), z = c.best ? await ev(c.best.san) : null;
          el.textContent = `Stockfish: ${c.played} ${(a / 100).toFixed(2)}${z != null ? `, ${c.best.san} ${(z / 100).toFixed(2)}` : ''} (aus deiner Sicht)`;
        } catch { el.textContent = 'Engine nicht verfügbar.'; }
      }
    });
  }

  // ---------- Verwalten ----------
  function manage() {
    const body = shell();
    body.innerHTML = `<div class="rp-cards">
      <div class="rp-card"><h3>Aus meinen Partien erzeugen</h3><p>Nimmt deine meistgespielten Züge und die häufigsten Antworten deiner Gegner. Bestehende Linien bleiben.</p>
        <div class="rp-inline"><label class="small">Mindestens <select id="rpMin"><option>2</option><option selected>3</option><option>5</option></select> Partien</label>
        <label class="small">Tiefe <select id="rpDepth"><option value="10">5 Züge</option><option value="16" selected>8 Züge</option><option value="24">12 Züge</option></select></label></div>
        <button class="btn primary sm" id="rpGen">Erzeugen</button><p class="small muted" id="rpGenMsg"></p></div>
      <div class="rp-card"><h3>PGN importieren</h3><p>Mit Varianten und Kommentaren, z. B. aus Lichess-Studien, ChessBase oder Chessable. Gilt für ${SIDE_NAME[X.side]}.</p>
        <div class="rp-drop" id="rpDrop">PGN-Datei hierher ziehen oder <label class="linkbtn" style="display:inline"><input type="file" id="rpFile" accept=".pgn,text/plain" hidden>auswählen</label></div>
        <textarea id="rpPgn" class="rp-pgn" placeholder="1. e4 e5 2. Nf3 (2. Bc4) 2... Nc6 *"></textarea>
        <button class="btn primary sm" id="rpImp">Importieren</button><p class="small muted" id="rpImpMsg"></p></div>
      <div class="rp-card"><h3>Aus der Eröffnungsbibliothek</h3><p>Eine benannte Variante suchen und mit allen Zügen übernehmen.</p>
        <input id="rpLib" placeholder="z. B. Caro-Kann Advance"><div id="rpLibRes" class="rp-list"></div></div>
      <div class="rp-card"><h3>Exportieren</h3><p>Dein Repertoire für ${SIDE_NAME[X.side]} als PGN mit Varianten und Notizen.</p>
        <div class="rp-inline"><button class="btn ghost sm" id="rpDl">PGN herunterladen</button><button class="btn ghost sm" id="rpCopy">Kopieren</button></div><p class="small muted" id="rpExpMsg"></p></div>
      <div class="rp-card"><h3>Seite leeren</h3><p>Löscht das ganze Repertoire für ${SIDE_NAME[X.side]}. Exportiere es vorher, wenn du es behalten willst.</p><button class="btn ghost sm" id="rpClear">Leeren</button></div></div>`;
    $('#rpGen').onclick = async () => {
      const msg = $('#rpGenMsg'); msg.textContent = 'Lade Partien …';
      const games = await ensureGames().catch(() => []);
      if (!games.length) { msg.textContent = 'Keine Partien gefunden. Lade sie zuerst im Profil.'; return; }
      const sug = M.suggestFromGames(games, X.side, { minGames: +$('#rpMin').value, maxPly: +$('#rpDepth').value });
      let added = 0;
      for (const l of M.lines(sug, X.side)) added += M.addLine(X.rep, X.side, l.sans);
      save(); msg.textContent = `${added} Züge aus ${games.filter(g => M.sideOf(g.color) === X.side).length} Partien übernommen.`;
      setTimeout(() => go('manage'), 900);
    };
    const doImport = text => {
      const r = M.importPgn(X.rep, X.side, text); save();
      $('#rpImpMsg').textContent = `${r.added} neue Züge aus ${r.lines} Linien${r.skipped ? `, ${r.skipped} Partien mit eigener Startstellung übersprungen` : ''}${r.errors ? `, ${r.errors} unlesbare Züge` : ''}.`;
    };
    $('#rpImp').onclick = () => doImport($('#rpPgn').value);
    $('#rpFile').onchange = async e => { const f = e.target.files[0]; if (f) doImport(await f.text()); };
    const drop = $('#rpDrop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = async e => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) doImport(await f.text()); };
    let libLines = null, t;
    $('#rpLib').oninput = e => {
      clearTimeout(t);
      t = setTimeout(async () => {
        libLines ||= await (await fetch('lines.json')).json().catch(() => []);
        const q = e.target.value.trim().toLowerCase();
        const res = q.length < 3 ? [] : libLines.filter(l => l[1].toLowerCase().includes(q)).slice(0, 12);
        $('#rpLibRes').innerHTML = res.map((l, i) => `<div class="rp-mv"><span class="rp-grow"><b style="color:var(--ink)">${esc(l[1])}</b><br>${esc(movesText(l[2].split(' ')))}</span><button class="btn ghost sm" data-li="${i}">+</button></div>`).join('');
        $$('#rpLibRes [data-li]').forEach(b => b.onclick = () => { const n = M.addLine(X.rep, X.side, res[+b.dataset.li][2].split(' ')); save(); b.textContent = n ? `+${n}` : '✓'; b.disabled = true; });
      }, 200);
    };
    $('#rpDl').onclick = () => {
      const blob = new Blob([M.exportPgn(X.rep, X.side)], { type: 'application/x-chess-pgn' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `repertoire-${X.side === 'w' ? 'weiss' : 'schwarz'}.pgn`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
    $('#rpCopy').onclick = async () => { try { await navigator.clipboard.writeText(M.exportPgn(X.rep, X.side)); $('#rpExpMsg').textContent = 'Kopiert.'; } catch { $('#rpExpMsg').textContent = 'Kopieren nicht möglich.'; } };
    let armed = false;
    $('#rpClear').onclick = e => {
      if (!armed) { armed = true; e.target.textContent = 'Wirklich leeren?'; e.target.classList.replace('ghost', 'primary'); return; }
      X.rep[X.side] = { pos: {}, notes: {} };
      for (const k of Object.keys(X.cards)) if (k.startsWith(X.side + '|')) delete X.cards[k];
      save(); saveCards(); go('manage');
    };
  }

  return {
    show(tab) { injectStyle(); go(tab || (X.tab === 'home' ? 'home' : X.tab)); },
    dueCount: () => M.dueCount(X.rep, X.cards),
  };
}
