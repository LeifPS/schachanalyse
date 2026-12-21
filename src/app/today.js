// „Heute“: Der persönliche Tagesplan. Aus deinem Profil (chess.com-Wertung, eigene Fehler,
// Repertoire) entsteht jeden Tag ein Plan: eigene Fehler wiederholen, Taktik zu deiner
// größten Schwäche, eine Eröffnungslinie aus deinem Repertoire, eine Herausforderung.
// Die Aufgaben-Schwierigkeit folgt einer eigenen Trainings-Wertung, die nach jeder Aufgabe nachzieht.
import { Chessground } from '@lichess-org/chessground';
import { Chess } from 'chess.js';
import { $, $$, esc } from './ui.js';
import { lsGet, lsSet } from './store.js';
import { MOTIVES } from './tags.js';
import { loadProfile } from './training/profile.js';
import {
  rankThemes, rankRepertoire, targetRating, updateRating, pickPuzzles, pickMixed, pickOpeningLine,
  dailyPlan, bumpStreak, THEME_NAMES,
} from './training/plan.js';
import { onboardCard, wireOnboard } from './onboard.js';
import { sym } from './core/icons.js';

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const sideName = s => (s === 'w' ? 'Weiß' : 'Schwarz');

let PUZ = null, LINES = null;
const puzzles = async () => (PUZ ||= await (await fetch('/puzzles.json')).json());
const lines = async () => (LINES ||= await (await fetch('/lines.json')).json());

export function initToday(api) {
  const root = $('#today');
  const D = lsGet('daily', { tr: null, seen: {}, streak: 0, last: '', days: {}, hist: [] });
  const save = () => lsSet('daily', D);
  let profile = null, plan = null, R = null, cg = null;

  const day = () => (D.days[today()] ||= { done: {} });

  async function build() {
    profile = await loadProfile();
    if (D.tr == null) D.tr = targetRating(profile);
    const [, ls, due] = await Promise.all([puzzles(), lines(), api.mistakesDue()]);
    const opening = pickOpeningLine(ls, profile, lsGet('oplearn', {}));
    plan = dailyPlan({ profile, date: today(), tr: D.tr, mistakesDue: due, opening });
    // Alte Tage aufräumen (nur 30 behalten)
    const keys = Object.keys(D.days).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - 30))) delete D.days[k];
    save();
  }

  // ---------- Übersicht ----------
  async function overview() {
    R = null;
    root.innerHTML = '<div class="tpad"><p class="muted">Stelle deinen Plan zusammen …</p></div>';
    await build();
    const dd = day();
    const doneN = plan.blocks.filter(b => dd.done[b.id]).length;
    const all = doneN === plan.blocks.length;
    const ranked = rankThemes(profile).slice(0, 4);
    const rep = rankRepertoire(profile).slice(0, 3);
    const maxS = Math.max(...ranked.map(t => t.score), 0.01);
    const topMotifs = Object.entries(profile.motifs).sort((a, b) => b[1].loss - a[1].loss).slice(0, 3);
    const streakOn = D.last === today() || bumpStreak({ last: D.last, streak: D.streak }, today()).streak > 1;
    const icon = { mistakes: sym('retry'), puzzles: sym('sparkle'), mixed: sym('star'), opening: sym('knight') };

    root.innerHTML = `<div class="tpad today">
      <div class="thead"><div><h1>Dein Training heute</h1><p class="muted">${profile.username ? `Für <b>${esc(profile.username)}</b>, zugeschnitten auf deine Partien.` : 'Zugeschnitten auf dein Spiel.'}</p></div>
        <div class="tstats">
          <div class="tstat" title="Deine Trainings-Wertung, passt sich nach jeder Aufgabe an"><b>${D.tr}</b><span>Trainings-Wertung</span></div>
          <div class="tstat"><b>${profile.rating ?? '–'}</b><span>chess.com</span></div>
          <div class="tstat"><b>${streakOn ? D.streak : 0}</b><span>Tage in Serie</span></div>
        </div></div>
      ${!profile.games ? `${onboardCard('Mach den Plan persönlich', 'Gib deinen chess.com-Namen ein. Afterchess analysiert deine letzten Partien und baut den Tagesplan dann aus deinen eigenen Schwächen und deinem Repertoire. Bis dahin gibt es einen Grundlagen-Plan.')}` : ''}
      <div class="tgrid">
        <div class="card dplan"><div class="dphead"><h3>Plan für heute</h3><span class="muted small">${doneN} von ${plan.blocks.length} erledigt</span></div>
          <div class="pbar2"><i style="width:${Math.round(doneN / plan.blocks.length * 100)}%"></i></div>
          ${all ? '<div class="tmsg good pop" style="margin-top:12px">Alles erledigt. Morgen gibt es einen neuen Plan.</div>' : ''}
          <ol class="dblocks">${plan.blocks.map((b, i) => `<li class="dblock${dd.done[b.id] ? ' done' : ''}">
            <span class="dicon">${dd.done[b.id] ? sym('check') : icon[b.kind]}</span>
            <div class="dtext"><b>${esc(b.title)}</b><span class="muted small">${esc(b.why)}</span>
              <span class="small dmeta">${b.kind === 'opening' ? `${sideName(b.opening.side)} · ${b.opening.line[2].split(' ').length} Halbzüge${b.opening.due ? ' · Wiederholung' : ' · neu'}` : `${b.n} ${b.n === 1 ? 'Aufgabe' : 'Aufgaben'}${b.target ? ` · um ${Math.round(b.target / 50) * 50}` : ''}`}</span></div>
            <button class="btn ${dd.done[b.id] || i !== plan.blocks.findIndex(x => !dd.done[x.id]) ? 'ghost' : 'primary'} sm" data-b="${b.id}">${dd.done[b.id] ? 'Nochmal' : 'Start'}</button></li>`).join('')}</ol>
          ${plan.tips.length ? `<div class="dtips">${plan.tips.map(t => `<p class="tmsg hint">${esc(t)}</p>`).join('')}</div>` : ''}
        </div>
        <div class="card dprof"><h3>Was dein Spiel ausmacht</h3>
          ${profile.games ? `<p class="muted small">Aus ${profile.games} analysierten Partien.</p>` : '<p class="muted small">Noch keine eigenen Partien analysiert, die Gewichtung folgt deiner Wertung.</p>'}
          <h4>Woran du heute arbeitest</h4>
          <div class="mbars">${ranked.map(t => `<div class="mbar"><span class="mname">${esc(THEME_NAMES[t.id])}</span><span class="mtrack"><i style="width:${Math.round(t.score / maxS * 100)}%"></i></span><span class="mnum">${t.share ? Math.round(t.share * 100) + ' %' : ''}</span></div>`).join('')}</div>
          ${topMotifs.length ? `<h4>Deine teuersten Fehler</h4><p class="small">${topMotifs.map(([m, o]) => `<span class="tag">${esc(MOTIVES[m]?.name || m)} · ${o.n}×</span>`).join(' ')}</p>` : ''}
          ${rep.length ? `<h4>Dein Repertoire</h4><div class="drep">${rep.map(e => `<div><b>${esc(e.fam)}</b><span class="muted small">${sideName(e.side)} · ${e.n} Partien · ${Math.round(e.score * 100)} % Punkte</span></div>`).join('')}</div>` : ''}
          ${D.hist.length > 1 ? `<h4>Trainings-Wertung</h4>${spark(D.hist.map(h => h[1]))}` : ''}
        </div>
      </div></div>`;
    wireOnboard(root);
    $$('#today [data-b]').forEach(btn => btn.onclick = () => run(plan.blocks.find(b => b.id === btn.dataset.b)));
  }

  function spark(vals) {
    const v = vals.slice(-60), lo = Math.min(...v) - 10, hi = Math.max(...v) + 10, w = 280, h = 54;
    const pts = v.map((x, i) => `${(i / Math.max(1, v.length - 1) * w).toFixed(1)},${(h - (x - lo) / (hi - lo) * h).toFixed(1)}`).join(' ');
    return `<svg class="dspark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}"/></svg>`;
  }

  function markDone(id) {
    const dd = day();
    dd.done[id] = true;
    if (plan.blocks.every(b => dd.done[b.id])) { const s = bumpStreak({ last: D.last, streak: D.streak }, today()); D.last = s.last; D.streak = s.streak; }
    save();
  }

  async function run(b) {
    if (b.kind === 'mistakes') { markDone(b.id); return api.openMistakes(); }
    if (b.kind === 'opening') { markDone(b.id); return api.openDrill(b.opening.line, b.opening.side); }
    const data = await puzzles();
    const list = b.kind === 'mixed'
      ? pickMixed(data.themes, b.themes, D.tr + b.offset, D.seen, b.n)
      : pickPuzzles(data.themes[b.theme] || [], D.tr + b.offset, D.seen, b.n).map(p => [...p, b.theme]);
    startSet(b, list);
  }

  // ---------- Aufgaben ----------
  const dests = fen => { const c = new Chess(fen), m = new Map(); for (const mv of c.moves({ verbose: true })) { if (!m.has(mv.from)) m.set(mv.from, []); m.get(mv.from).push(mv.to); } return m; };
  const uciMove = (c, u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

  function startSet(block, list) {
    R = { block, list, idx: 0, ok: 0, tr0: D.tr };
    root.innerHTML = `<div class="review trainer">
      <div class="boardcol"><div class="boardbox"><div id="dboard" class="cg-wrap-host"></div></div></div>
      <aside class="panel tpanel"><div id="dinfo"></div></aside></div>`;
    cg = Chessground($('#dboard'), {
      coordinates: false, animation: { enabled: true, duration: 220 }, highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: (o, d) => userMove(o, d) } }, premovable: { enabled: false },
      drawable: { enabled: true, visible: true, brushes: { best: { key: 'best', color: '#81b64c', opacity: 0.9, lineWidth: 11 } } },
    });
    new ResizeObserver(() => cg?.redrawAll()).observe($('#dboard'));
    load();
  }

  function load() {
    const [id, fen, moves, rating, theme] = R.list[R.idx];
    Object.assign(R, { id, rating, theme, chess: new Chess(fen), moves: moves.split(' '), ply: 0, miss: 0, busy: true, done: false, failed: false, msg: '', hint: false });
    const me = R.chess.turn() === 'w' ? 'black' : 'white';
    cg.set({ fen, orientation: me, turnColor: R.chess.turn() === 'w' ? 'white' : 'black', movable: { color: undefined }, lastMove: undefined, drawable: { shapes: [] }, check: false });
    info();
    setTimeout(() => { if (R?.id !== id) return; playOpp(); R.busy = false; setTurn(); }, 600);
  }
  function playOpp() { const m = uciMove(R.chess, R.moves[R.ply]); R.ply++; cg.move(m.from, m.to); if (m.promotion) cg.set({ fen: R.chess.fen() }); }
  function setTurn() {
    const turn = R.chess.turn() === 'w' ? 'white' : 'black';
    cg.set({ fen: R.chess.fen(), turnColor: turn, check: R.chess.inCheck() ? turn : false, movable: { color: turn, dests: dests(R.chess.fen()) } });
    info();
  }

  function userMove(from, to) {
    if (!R || R.busy || R.done) return;
    const piece = R.chess.get(from);
    const promo = piece?.type === 'p' && (to[1] === '8' || to[1] === '1') ? 'q' : undefined;
    const uci = from + to + (promo || '');
    const want = R.moves[R.ply];
    let mates = false;
    try { const t = new Chess(R.chess.fen()); uciMove(t, uci); mates = t.isCheckmate(); } catch {}
    if (uci === want || (promo && uci.slice(0, 4) === want.slice(0, 4)) || mates) {
      uciMove(R.chess, uci); R.ply++;
      cg.set({ fen: R.chess.fen(), movable: { color: undefined }, check: R.chess.inCheck() ? (R.chess.turn() === 'w' ? 'white' : 'black') : false });
      if (mates || R.ply >= R.moves.length) return finishPuzzle(true);
      R.busy = true;
      setTimeout(() => { playOpp(); R.busy = false; setTurn(); }, 450);
      return;
    }
    R.miss++;
    if (R.miss >= 2) return finishPuzzle(false);
    R.msg = 'Nicht der richtige Zug. Noch ein Versuch.';
    setTimeout(() => setTurn(), 300);
    info();
  }

  function finishPuzzle(ok) {
    R.done = true; R.failed = !ok;
    if (ok) R.ok++;
    const before = D.tr;
    D.tr = updateRating(D.tr, R.rating, ok, R.miss === 0);
    D.seen[R.id] = Date.now();
    D.hist.push([Date.now(), D.tr]); if (D.hist.length > 400) D.hist.splice(0, D.hist.length - 400);
    save();
    const d = D.tr - before;
    R.msg = `${ok ? (R.miss ? 'Gelöst, im zweiten Versuch.' : 'Gelöst!') : 'Leider nicht.'} Trainings-Wertung ${d >= 0 ? '+' : ''}${d}.`;
    cg.set({ movable: { color: undefined } });
    if (!ok) { const sol = R.moves[R.ply]; cg.set({ drawable: { shapes: [{ orig: sol.slice(0, 2), dest: sol.slice(2, 4), brush: 'best' }] } }); }
    info();
  }

  function info() {
    const n = R.list.length;
    const dots = R.list.map((_, k) => `<i class="${k < R.idx ? 'ok' : k === R.idx ? 'cur' : ''}"></i>`).join('');
    let body;
    if (R.done) {
      const last = R.idx + 1 >= n;
      body = `<div class="tmsg ${R.failed ? 'bad' : 'good'} pop">${esc(R.msg)}</div>${R.failed ? '<p class="muted small">Der grüne Pfeil zeigt den Zug.</p>' : ''}
        <div class="row" style="margin-top:16px"><button class="btn primary" id="dNext">${last ? 'Abschließen' : 'Weiter'}</button></div>`;
    } else {
      body = `<p class="tq">${R.chess.turn() === 'w' ? 'Weiß' : 'Schwarz'} ist am Zug.</p>
        <p class="muted small">${R.busy ? 'Der Gegner zieht …' : `Finde ${R.moves.length - R.ply > 2 ? 'die Zugfolge' : 'den besten Zug'}.`}</p>
        ${R.msg ? `<div class="tmsg bad">${esc(R.msg)}</div>` : ''}
        ${R.hint ? `<div class="tmsg hint">Thema: ${esc(THEME_NAMES[R.theme] || '')}</div>` : ''}
        <div class="row" style="margin-top:14px"><button class="btn ghost" id="dHint" ${R.hint || R.block.kind !== 'mixed' ? 'hidden' : ''}>Tipp</button><button class="btn ghost" id="dQuit">Beenden</button></div>`;
    }
    $('#dinfo').innerHTML = `<div class="tpanelin"><div class="pthead2"><span>${esc(R.block.title)}</span><span class="muted small">${D.tr}</span></div>
      <div class="tdots">${dots}</div><div class="tcount muted small">Aufgabe ${R.idx + 1} von ${n} · Schwierigkeit ${R.rating}</div>${body}</div>`;
    $('#dHint')?.addEventListener('click', () => { R.hint = true; info(); });
    $('#dQuit')?.addEventListener('click', overview);
    $('#dNext')?.addEventListener('click', () => { R.idx++; R.idx >= n ? finishSet() : load(); });
  }

  function finishSet() {
    markDone(R.block.id);
    const d = D.tr - R.tr0;
    const next = plan.blocks.find(b => !day().done[b.id]);
    root.innerHTML = `<div class="tpad"><div class="card tdone pop"><h1>${R.ok} von ${R.list.length} gelöst</h1>
      <p class="muted">${esc(R.block.title)}. Trainings-Wertung ${D.tr} (${d >= 0 ? '+' : ''}${d}).</p>
      <div class="row" style="margin-top:20px">${next ? `<button class="btn primary" id="dGo">Weiter: ${esc(next.title)}</button>` : ''}<button class="btn ${next ? 'ghost' : 'primary'}" id="dBack">Zum Plan</button></div></div></div>`;
    $('#dBack').onclick = overview;
    $('#dGo')?.addEventListener('click', () => run(next));
  }

  return { open: overview };
}
