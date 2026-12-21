// Training: Deine eigenen Fehler als Aufgaben, mit Wiederholung nach Leitner-Art.
// Richtig → kommt nach 3, 7, 21, 60 Tagen wieder. Falsch → morgen wieder.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc, fig } from './ui.js';
import { lsGet, lsSet, idbList } from './store.js';
import { MOTIVES } from './tags.js';
import { explainBox, budget } from './explain.js';
import { onboardCard, wireOnboard } from './onboard.js';

const DAY = 86400000;
const GAPS = [DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY]; // Abstand nach Fach 0..4
const MIN_LOSS = 0.1; // nur Fehler, die wirklich etwas gekostet haben
const SESSION = 10;
const PHASE = { open: 'Eröffnung', mid: 'Mittelspiel', end: 'Endspiel' };

const nextMidnight = () => { const d = new Date(); d.setHours(24, 0, 0, 0); return +d; };

export function initTrain(api) {
  const root = $('#train');
  const T = {
    items: [], prog: lsGet('train', {}), motif: null, queue: [], idx: 0, cur: null, state: null,
    hits: 0, results: [], cg: null, loaded: false,
  };
  const key = it => `${it.gid}:${it.i}`;
  const save = () => lsSet('train', T.prog);

  async function load() {
    const recs = await idbList('tags|');
    const items = [];
    for (const [, r] of recs) {
      if (!r?.tags || !r.side) continue; // nur Partien, in denen klar ist, welche Seite du warst
      for (const t of r.tags) {
        if (t.loss < MIN_LOSS || !t.best || t.cls === 'V' && t.motif === 'gegnerfehler' && t.loss < 0.15) continue;
        items.push({ ...t, gid: r.id, pgn: r.pgn, meta: r.meta, white: r.white, black: r.black, date: r.date, side: r.side });
      }
    }
    T.items = items;
    T.loaded = true;
  }

  const st = it => T.prog[key(it)] || { box: 0, due: 0, seen: 0, ok: 0 };
  const isDue = it => st(it).due <= Date.now();
  const mastered = it => st(it).box >= 3;
  const pool = () => T.items.filter(it => !T.motif || it.motif === T.motif);

  function buildQueue() {
    const due = pool().filter(isDue);
    // Zuerst, was zuletzt falsch war, dann die teuersten Fehler
    due.sort((a, b) => (st(b).seen > 0 && st(b).box === 0) - (st(a).seen > 0 && st(a).box === 0) || b.loss - a.loss);
    // Nicht mehrere Aufgaben aus derselben Stellung
    const seen = new Set(), q = [];
    for (const it of due) { const f = it.fen; if (seen.has(f)) continue; seen.add(f); q.push(it); if (q.length >= SESSION) break; }
    return q;
  }

  // ---------- Übersicht ----------
  function overview() {
    T.cur = null; T.state = null;
    const all = T.items, due = all.filter(isDue), done = all.filter(mastered);
    if (!all.length) {
      root.innerHTML = `<div class="tpad"><h1>Training</h1>${onboardCard('Dein Training startet mit deinen Partien', 'Gib einmal deinen chess.com-Namen ein. Afterchess analysiert deine letzten Partien und baut daraus Aufgaben aus deinen eigenen Fehlern, mit Wiederholung.')}</div>`;
      wireOnboard(root);
      return;
    }
    const by = {};
    for (const it of all) { const o = by[it.motif] ||= { n: 0, due: 0, loss: 0 }; o.n++; o.loss += it.loss; if (isDue(it)) o.due++; }
    const motifs = Object.entries(by).sort((a, b) => b[1].n - a[1].n);
    const top = motifs[0];
    const share = (f) => Math.round(all.filter(f).length / all.length * 100);
    const withTime = all.filter(t => t.spent != null);
    const fast = withTime.length >= 8 ? Math.round(withTime.filter(t => t.flags.includes('hastig')).length / withTime.length * 100) : null;
    const phases = ['open', 'mid', 'end'].map(p => [p, share(t => t.phase === p)]);
    const pool_ = pool(), dueN = pool_.filter(isDue).length;
    const maxN = Math.max(...motifs.map(([, o]) => o.n));
    root.innerHTML = `<div class="tpad">
      <div class="thead"><div><h1>Training</h1><p class="muted">Deine eigenen Fehler, immer wieder, bis sie sitzen.</p></div>
        <div class="tstats"><div class="tstat"><b>${due.length}</b><span>heute fällig</span></div><div class="tstat"><b>${all.length}</b><span>Fehler gesamt</span></div><div class="tstat"><b>${done.length}</b><span>sitzen</span></div></div></div>
      <div class="tgrid">
        <div class="card tmain"><h3>Heute üben</h3>
          <div class="chips" id="tChips"><button class="chip${T.motif ? '' : ' on'}" data-m="">Alle</button>${motifs.map(([m, o]) => `<button class="chip${T.motif === m ? ' on' : ''}" data-m="${m}">${esc(MOTIVES[m].name)}${o.due ? ` · ${o.due}` : ''}</button>`).join('')}</div>
          <p class="muted small" style="margin:12px 0 16px">${dueN ? `${Math.min(dueN, SESSION)} Aufgaben in dieser Runde${dueN > SESSION ? `, ${dueN} fällig` : ''}.` : 'Für heute ist alles erledigt. Morgen kommen die nächsten dran.'}</p>
          <button class="btn primary" id="tStart" ${dueN ? '' : 'disabled'}>Runde starten</button>
          <p class="muted small" id="tBudget" style="margin-top:14px"></p>
          ${!dueN && pool_.length ? '<button class="btn ghost" id="tAny" style="margin-left:8px">Trotzdem üben</button>' : ''}
        </div>
        <div class="card"><h3>Wo deine Fehler passieren</h3>
          <div class="mbars">${motifs.map(([m, o]) => `<div class="mbar" title="${esc(MOTIVES[m].hint)}"><span class="mname">${esc(MOTIVES[m].name)}</span><span class="mtrack"><i style="width:${Math.round(o.n / maxN * 100)}%"></i></span><span class="mnum">${o.n}</span></div>`).join('')}</div>
          <p class="small muted" style="margin-top:12px">${top && top[0] !== 'sonst' ? `Dein häufigstes Muster: <b>${esc(MOTIVES[top[0]].name)}</b> (${Math.round(top[1].n / all.length * 100)} % aller Fehler). ` : ''}Phase: ${phases.map(([p, v]) => `${PHASE[p]} ${v} %`).join(' · ')}.${fast != null ? ` Bei ${fast} % deiner Fehler hast du unter 2 Sekunden überlegt.` : ''}</p>
        </div>
      </div></div>`;
    budget().then(b => { const el = $('#tBudget'); if (el && b) el.textContent = `Haiku-Erklärungen: noch ${(b.left * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} von ${(b.limit * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} ct übrig (${b.calls} Anfragen bisher).`; });
    $$('#tChips .chip').forEach(b => b.onclick = () => { T.motif = b.dataset.m || null; overview(); });
    $('#tStart')?.addEventListener('click', () => start(false));
    $('#tAny')?.addEventListener('click', () => start(true));
  }

  // ---------- Runde ----------
  function start(any) {
    let q = buildQueue();
    if (any || !q.length) {
      const seen = new Set();
      q = pool().slice().sort((a, b) => b.loss - a.loss).filter(it => !seen.has(it.fen) && seen.add(it.fen)).slice(0, SESSION);
    }
    if (!q.length) return overview();
    T.queue = q; T.idx = 0; T.hits = 0; T.results = [];
    shell();
    next();
  }

  function shell() {
    root.innerHTML = `<div class="review trainer">
      <div class="boardcol"><div class="boardbox"><div id="tboard" class="cg-wrap-host"></div></div></div>
      <aside class="panel tpanel"><div id="tinfo"></div></aside></div>`;
    T.cg = Chessground($('#tboard'), {
      coordinates: false, animation: { enabled: true, duration: 200 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => answer(o, d) } },
      premovable: { enabled: false },
      drawable: { enabled: true, visible: true, brushes: { best: { key: 'best', color: '#81b64c', opacity: 0.9, lineWidth: 11 }, bad: { key: 'bad', color: '#ff7769', opacity: 0.8, lineWidth: 9 } } },
    });
    const bs = $('#tboard');
    new ResizeObserver(() => T.cg?.redrawAll()).observe(bs);
  }

  function dests(fen) {
    const c = new Chess(fen), m = new Map();
    for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); }
    return m;
  }

  function next() {
    if (T.idx >= T.queue.length) return finish();
    const it = T.cur = T.queue[T.idx];
    T.state = { tries: 0, hint: false, done: false };
    const c = new Chess(it.fen), turn = c.turn() === 'w' ? 'white' : 'black';
    T.cg.set({
      fen: it.fen, orientation: turn, turnColor: turn, lastMove: undefined, check: c.inCheck() ? turn : false,
      movable: { color: turn, dests: dests(it.fen) }, drawable: { shapes: [] },
    });
    info();
  }

  const opp = it => (it.side === 'white' ? it.black : it.white);
  function info(msg) {
    const it = T.cur, s = T.state, n = T.queue.length;
    const dots = T.queue.map((_, k) => `<i class="${k < T.idx ? (T.results[k] ? 'ok' : 'no') : k === T.idx ? 'cur' : ''}"></i>`).join('');
    let body;
    if (!s.done) {
      body = `<p class="tq">Finde den besten Zug für <b>${it.color === 'white' ? 'Weiß' : 'Schwarz'}</b>.</p>
        <p class="muted small">Aus deiner Partie gegen ${esc(opp(it))} · Zug ${Math.floor(it.i / 2) + 1}${it.date ? ' · ' + esc(it.date.replace(/\./g, '-')) : ''}</p>
        ${msg ? `<div class="tmsg bad">${msg}</div>` : ''}
        ${s.hint ? `<div class="tmsg hint">Tipp: ${esc(MOTIVES[it.motif].hint)}</div>` : ''}
        <div class="row" style="margin-top:16px"><button class="btn ghost" id="tHint" ${s.hint ? 'disabled' : ''}>Tipp</button><button class="btn ghost" id="tShow">Lösung zeigen</button></div>`;
    } else {
      const ok = T.results[T.idx];
      const c = new Chess(it.fen);
      const bestSan = san(it.fen, it.best);
      body = `<div class="tmsg ${ok ? 'good' : 'bad'} pop">${ok ? 'Richtig.' : 'Das war es nicht.'} Der beste Zug ist <b>${fig(bestSan, it.color === 'white' ? 'w' : 'b')}</b>.</div>
        <p class="small" style="margin:12px 0 4px">In der Partie hast du <b>${fig(it.move, it.color === 'white' ? 'w' : 'b')}</b> gespielt (−${Math.round(it.loss * 100)} % Gewinnchance).</p>
        <p class="small"><span class="tag">${esc(MOTIVES[it.motif].name)}</span> <span class="tag">${PHASE[it.phase]}</span>${it.spent != null ? ` <span class="tag">${Math.round(it.spent)} s überlegt</span>` : ''}${it.flags.includes('zeitnot') ? ' <span class="tag warn">Zeitnot</span>' : ''}</p>
        <p class="muted small">${esc(MOTIVES[it.motif].hint)}</p>
        ${it.bestPv?.length > 1 ? `<p class="muted small">Weiter ging es so: ${esc(line(it.fen, it.bestPv))}</p>` : ''}
        <div class="coachexpl" id="tExpl"></div>
        <div class="row" style="margin-top:16px"><button class="btn primary" id="tNext">${T.idx + 1 >= n ? 'Fertig' : 'Weiter'}</button><button class="btn ghost" id="tOpen">Partie öffnen</button></div>`;
    }
    $('#tinfo').innerHTML = `<div class="tpanelin"><div class="tdots">${dots}</div><div class="tcount muted small">Aufgabe ${Math.min(T.idx + 1, n)} von ${n}</div>${body}</div>`;
    if (s.done) explainBox($('#tExpl'), it.gid, it);
    $('#tHint')?.addEventListener('click', () => { s.hint = true; info(); });
    $('#tShow')?.addEventListener('click', () => resolve(false));
    $('#tNext')?.addEventListener('click', () => { T.idx++; next(); });
    $('#tOpen')?.addEventListener('click', () => api.openGame(it.pgn, it.meta, it.i + 1));
  }

  function san(fen, uci) {
    try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
  }
  function line(fen, pv) {
    const c = new Chess(fen), out = [];
    pv.slice(0, 5).forEach((u, k) => {
      const num = c.moveNumber(), white = c.turn() === 'w';
      try { const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); out.push((white ? `${num}. ` : k === 0 ? `${num}... ` : '') + m.san); } catch {}
    });
    return out.join(' ');
  }

  function answer(from, to) {
    const it = T.cur, s = T.state;
    if (s.done) return;
    const c = new Chess(it.fen);
    const piece = c.get(from);
    const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
    const uci = from + to + (promo || '');
    if (uci === it.best || (it.alt && uci === it.alt)) { resolve(true); return; }
    s.tries++;
    if (s.tries >= 2) { resolve(false); return; }
    // Erster Fehlversuch: Brett zurücksetzen, nochmal probieren
    const turn = c.turn() === 'w' ? 'white' : 'black';
    setTimeout(() => { T.cg.set({ fen: it.fen, turnColor: turn, lastMove: undefined, movable: { color: turn, dests: dests(it.fen) } }); }, 350);
    info('Nicht ganz. Du hast noch einen Versuch.');
  }

  function resolve(ok) {
    const it = T.cur, s = T.state;
    s.done = true;
    T.results[T.idx] = ok;
    if (ok) T.hits++;
    const p = st(it);
    const box = ok && s.tries === 0 ? Math.min(p.box + 1, 4) : 0;
    T.prog[key(it)] = { box, due: ok && s.tries === 0 ? Date.now() + GAPS[box] : nextMidnight(), seen: p.seen + 1, ok: p.ok + (ok ? 1 : 0), last: Date.now() };
    save();
    // Lösung zeigen
    T.cg.set({ movable: { color: undefined }, drawable: { shapes: [{ orig: it.best.slice(0, 2), dest: it.best.slice(2, 4), brush: 'best' }] } });
    info();
  }

  function finish() {
    const n = T.queue.length;
    const by = {};
    T.queue.forEach((it, k) => { const o = by[it.motif] ||= [0, 0]; o[1]++; if (T.results[k]) o[0]++; });
    root.innerHTML = `<div class="tpad"><div class="card tdone pop"><h1>${T.hits} von ${n} richtig</h1>
      <p class="muted">${T.hits === n ? 'Sauber, alle sitzen.' : 'Die falschen kommen morgen wieder, die richtigen in ein paar Tagen.'}</p>
      <div class="mbars">${Object.entries(by).map(([m, [a, b]]) => `<div class="mbar"><span class="mname">${esc(MOTIVES[m].name)}</span><span class="mtrack"><i style="width:${Math.round(a / b * 100)}%"></i></span><span class="mnum">${a}/${b}</span></div>`).join('')}</div>
      <div class="row" style="margin-top:20px"><button class="btn primary" id="tBack">Zur Übersicht</button></div></div></div>`;
    $('#tBack').onclick = overview;
  }

  return {
    async open() { await load(); if (T.autostart) { T.autostart = false; T.motif = null; start(false); } else overview(); },
    // Für den Tagesplan: beim nächsten Öffnen direkt eine Runde starten
    autostart() { T.autostart = true; },
    async dueCount() { await load(); T.motif = null; return new Set(pool().filter(isDue).map(it => it.fen)).size; },
  };
}
