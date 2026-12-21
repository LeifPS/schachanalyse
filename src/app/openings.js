// Eröffnungen lernen: Linien ansehen, dann aus dem Kopf spielen, mit Wiederholung.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc } from './ui.js';
import { lsGet, lsSet, idbList } from './store.js';

const DAY = 86400000;
const GAPS = [DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
const nextMidnight = () => { const d = new Date(); d.setHours(24, 0, 0, 0); return +d; };
const famOf = n => n.split(':')[0].trim();
const lkey = (l, side) => `${l[0]}|${l[1]}|${side}`;

export function initOpenings() {
  const root = $('#openings');
  const O = { lines: null, fams: null, prog: lsGet('oplearn', {}), mine: [], cg: null, d: null, q: '', open: null };
  const save = () => lsSet('oplearn', O.prog);

  async function load() {
    if (!O.lines) {
      O.lines = await (await fetch('lines.json')).json();
      O.fams = new Map();
      for (const l of O.lines) { const f = famOf(l[1]); if (!O.fams.has(f)) O.fams.set(f, []); O.fams.get(f).push(l); }
    }
    // Eigene Eröffnungen aus den analysierten Partien
    const recs = await idbList('tags|'), m = new Map();
    for (const [, r] of recs) {
      if (!r.opening || !r.side) continue;
      const f = famOf(r.opening), k = f + '|' + r.side;
      const e = m.get(k) || { fam: f, side: r.side, n: 0, loss: 0, pts: 0 };
      e.n++; e.loss += r.sum?.openLoss || 0; e.pts += r.sum?.score ?? 0; m.set(k, e);
    }
    O.mine = [...m.values()].sort((a, b) => b.n - a.n);
  }

  const sideName = s => (s === 'w' || s === 'white' ? 'Weiß' : 'Schwarz');
  const sideKey = s => (s === 'w' || s === 'white' ? 'w' : 'b');
  const due = () => Object.entries(O.prog).filter(([, p]) => p.due <= Date.now()).map(([k]) => k);

  async function overview() {
    O.d = null;
    root.innerHTML = '<div class="tpad"><p class="muted">Lade Eröffnungen …</p></div>';
    await load();
    if (O.pending) { const [l, side] = O.pending; O.pending = null; return startDrill(l, side, []); }
    const dueKeys = due();
    const lineByKey = new Map();
    for (const l of O.lines) for (const s of ['w', 'b']) lineByKey.set(lkey(l, s), [l, s]);
    const learned = Object.keys(O.prog).length;
    const q = O.q.trim().toLowerCase();
    const fams = [...O.fams.entries()].filter(([f]) => !q || f.toLowerCase().includes(q)).sort((a, b) => b[1].length - a[1].length);
    root.innerHTML = `<div class="tpad opad">
      <div class="thead"><div><h2>Eröffnungen lernen</h2><p class="muted">Erst ansehen, dann aus dem Kopf spielen. Gelernte Linien kommen später wieder.</p></div></div>
      <div class="tstat"><div><b>${learned}</b><span>Linien gelernt</span></div><div><b>${dueKeys.length}</b><span>heute fällig</span></div><div><b>${O.mine.length}</b><span>deine Eröffnungen</span></div></div>
      ${dueKeys.length ? `<button class="btn primary big" id="oDue">${dueKeys.length} fällige Linien wiederholen</button>` : ''}
      ${O.mine.length ? `<h3>Deine Eröffnungen</h3><div class="ogrid">${O.mine.slice(0, 6).map((e, i) => `<button class="ocard" data-m="${i}"><b>${esc(e.fam)}</b><span>${sideName(e.side)} · ${e.n} Partien</span><span class="${e.loss / e.n > 0.06 ? 'bad' : 'ok'}">Ø ${(e.loss / e.n * 100).toFixed(1)} % Verlust pro Zug</span></button>`).join('')}</div>` : '<p class="muted">Sobald du Partien analysiert hast, siehst du hier deine eigenen Eröffnungen mit ihren Kosten.</p>'}
      <h3>Alle Eröffnungen</h3>
      <input id="oSearch" class="osearch" placeholder="Suchen, z. B. Sizilianisch" value="${esc(O.q)}">
      <div class="ogrid">${fams.slice(0, 60).map(([f, ls], i) => `<button class="ocard" data-f="${esc(f)}"><b>${esc(f)}</b><span>${ls.length} Varianten</span></button>`).join('')}</div>
      ${fams.length > 60 ? `<p class="muted">… und ${fams.length - 60} weitere, nutze die Suche.</p>` : ''}</div>`;
    $('#oDue')?.addEventListener('click', () => { const [l, s] = lineByKey.get(dueKeys[0]); startDrill(l, s, dueKeys.slice(1).map(k => lineByKey.get(k))); });
    $$('#openings [data-f]').forEach(b => b.onclick = () => famView(b.dataset.f));
    $$('#openings [data-m]').forEach(b => b.onclick = () => famView(O.mine[+b.dataset.m].fam, sideKey(O.mine[+b.dataset.m].side)));
    const s = $('#oSearch');
    s.oninput = () => { O.q = s.value; const pos = s.selectionStart; overview().then(() => { const n = $('#oSearch'); n.focus(); n.setSelectionRange(pos, pos); }); };
  }

  function famView(f, side) {
    const ls = (O.fams.get(f) || []).slice().sort((a, b) => a[2].split(' ').length - b[2].split(' ').length);
    side = side || O.fside || 'w'; O.fside = side;
    root.innerHTML = `<div class="tpad opad"><button class="btn ghost" id="oBack">← Zurück</button>
      <div class="thead"><div><h2>${esc(f)}</h2><p class="muted">${ls.length} Varianten, kurze zuerst</p></div></div>
      <div class="seg"><button class="${side === 'w' ? 'on' : ''}" data-s="w">Als Weiß</button><button class="${side === 'b' ? 'on' : ''}" data-s="b">Als Schwarz</button></div>
      <div class="olist">${ls.map((l, i) => { const p = O.prog[lkey(l, side)]; return `<button class="orow" data-i="${i}"><span class="eco">${l[0]}</span><span class="on">${esc(l[1])}<small>${esc(l[2])}</small></span><span class="obox">${p ? '●'.repeat(p.box + 1) : 'neu'}</span></button>`; }).join('')}</div></div>`;
    $('#oBack').onclick = overview;
    $$('#openings .seg button').forEach(b => b.onclick = () => famView(f, b.dataset.s));
    $$('#openings .orow').forEach(b => b.onclick = () => startDrill(ls[+b.dataset.i], side, []));
  }

  // ---------- Üben ----------
  function startDrill(l, side, rest, mode) {
    const sans = l[2].split(' ');
    const p = O.prog[lkey(l, side)];
    O.d = { l, side, rest, sans, ply: 0, tries: 0, miss: 0, mode: mode || (p ? 'drill' : 'learn'), c: new Chess(), done: false };
    root.innerHTML = `<div class="review trainer"><div class="boardcol"><div class="boardbox"><div id="obd" class="cg-wrap-host"></div></div></div><aside class="panel tpanel"><div id="oinfo"></div></aside></div>`;
    O.cg = Chessground($('#obd'), {
      coordinates: false, orientation: side === 'w' ? 'white' : 'black', animation: { enabled: true, duration: 220 },
      highlight: { lastMove: true, check: true }, premovable: { enabled: false },
      movable: { free: false, showDests: true, events: { after: (o, d2) => userMove(o, d2) } },
      drawable: { enabled: true, visible: true },
    });
    new ResizeObserver(() => O.cg?.redrawAll()).observe($('#obd'));
    sync(); step();
  }

  const mine = () => O.d.c.turn() === O.d.side;
  function sync(last) {
    const c = O.d.c, m = new Map();
    if (mine() && !O.d.done && O.d.mode === 'drill') for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); }
    O.cg.set({ fen: c.fen(), turnColor: c.turn() === 'w' ? 'white' : 'black', lastMove: last, check: c.inCheck(), movable: { color: m.size ? (c.turn() === 'w' ? 'white' : 'black') : undefined, dests: m } });
  }
  function play(san) {
    const mv = O.d.c.move(san); O.d.ply++;
    sync([mv.from, mv.to]);
    return mv;
  }
  function step() {
    const d = O.d;
    if (d.ply >= d.sans.length) return finish();
    if (d.mode === 'learn') return info();
    if (!mine()) { info(); setTimeout(() => { if (O.d === d && !d.done) { play(d.sans[d.ply]); step(); } }, 450); return; }
    info();
  }
  function userMove(o, t) {
    const d = O.d, tmp = new Chess(d.c.fen());
    let exp; try { exp = tmp.move(d.sans[d.ply]); } catch { return; }
    if (o === exp.from && t === exp.to) { d.tries = 0; play(d.sans[d.ply]); return step(); }
    d.tries++; d.miss++;
    sync();
    d.msg = d.tries >= 2 ? `Richtig wäre ${d.sans[d.ply]}.` : 'Nicht der Linienzug. Versuch es noch einmal.';
    if (d.tries >= 2) { O.cg.setShapes([{ orig: exp.from, dest: exp.to, brush: 'green' }]); }
    info();
  }
  function info() {
    const d = O.d, total = d.sans.length;
    const dots = d.sans.map((_, i) => `<i class="${i < d.ply ? 'on' : ''}"></i>`).join('');
    const moves = d.sans.slice(0, d.ply).map((s, i) => `${i % 2 ? '' : `<b>${i / 2 + 1}.</b> `}${esc(s)} `).join('');
    let body;
    if (d.mode === 'learn') {
      body = `<p class="tq">Schau dir die Linie an. Mit „Weiter“ geht es Zug für Zug.</p><div class="row"><button class="btn primary" id="oNext">${d.ply ? 'Weiter' : 'Los'}</button><button class="btn ghost" id="oSelf">Selbst spielen</button></div>`;
    } else {
      body = `<p class="tq">${mine() ? 'Du bist dran. Spiele den Linienzug.' : 'Der Gegner zieht …'}</p>${d.msg ? `<div class="tmsg bad">${esc(d.msg)}</div>` : ''}<div class="row"><button class="btn ghost" id="oHint" ${mine() ? '' : 'disabled'}>Tipp</button><button class="btn ghost" id="oShow">Zeigen</button></div>`;
    }
    $('#oinfo').innerHTML = `<div class="tpanelin"><div class="pthead2"><span>${esc(d.l[1])}</span></div><p class="muted">${d.l[0]} · ${sideName(d.side)} · ${d.mode === 'learn' ? 'Ansehen' : 'Üben'}</p><div class="tdots">${dots}</div><p class="omoves">${moves || '&nbsp;'}</p>${body}<div class="row" style="margin-top:12px"><button class="btn ghost" id="oQuit">Beenden</button></div></div>`;
    $('#oNext')?.addEventListener('click', () => { if (d.ply < total) { play(d.sans[d.ply]); step(); } });
    $('#oSelf')?.addEventListener('click', () => startDrill(d.l, d.side, d.rest, 'drill'));
    $('#oHint')?.addEventListener('click', () => { const t = new Chess(d.c.fen()); const mv = t.move(d.sans[d.ply]); d.miss++; O.cg.setShapes([{ orig: mv.from, brush: 'green' }]); });
    $('#oShow')?.addEventListener('click', () => { d.miss += 3; d.showed = true; d.mode = 'learn'; d.c = new Chess(); d.ply = 0; d.msg = ''; O.cg.setShapes([]); sync(); info(); });
    $('#oQuit')?.addEventListener('click', overview);
  }

  function finish() {
    const d = O.d; d.done = true; sync();
    const k = lkey(d.l, d.side), p = O.prog[k] || { box: 0, due: 0, hits: 0 };
    let line;
    if (d.mode === 'learn' && !d.showed) { O.prog[k] = { box: 0, due: Date.now(), hits: 0, seen: 1 }; line = 'Jetzt spiel die Linie selbst aus dem Kopf.'; }
    else if (d.miss === 0) { p.box = Math.min(4, p.box + 1); p.due = Date.now() + GAPS[p.box]; p.hits++; O.prog[k] = p; line = `Fehlerfrei. Kommt in ${Math.round(GAPS[p.box] / DAY)} Tagen wieder.`; }
    else { p.box = 0; p.due = nextMidnight(); O.prog[k] = p; line = `${d.miss} Fehlgriffe. Die Linie kommt morgen wieder.`; }
    save();
    const nxt = d.rest[0];
    $('#oinfo').innerHTML = `<div class="tpanelin tdone"><h3>Linie geschafft</h3><p>${esc(d.l[1])}</p><p class="muted">${line}</p><div class="row" style="margin-top:14px">${d.mode === 'learn' && !d.showed ? '<button class="btn primary" id="oDrill">Selbst spielen</button>' : nxt ? '<button class="btn primary" id="oNextL">Nächste fällige Linie</button>' : ''}<button class="btn ghost" id="oHome">Übersicht</button></div></div>`;
    $('#oDrill')?.addEventListener('click', () => { startDrill(d.l, d.side, d.rest, 'drill'); });
    $('#oNextL')?.addEventListener('click', () => startDrill(nxt[0], nxt[1], d.rest.slice(1)));
    $('#oHome').onclick = overview;
  }

  // drill: beim nächsten Öffnen direkt diese Linie üben (für den Tagesplan)
  return { show: overview, drill(l, side) { O.pending = [l, side]; } };
}
