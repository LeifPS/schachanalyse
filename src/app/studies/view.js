// Seite „Studien“ (#/studien): eigene Studien mit Kapiteln, Varianten, Kommentaren,
// Zeichen und Pfeilen (Rechtsklick aufs Brett). Speicher: localStorage „studies“
// (über Konto abgeglichen). Kapitel aus leerem Brett, FEN, PGN oder der aktuellen Analyse.
import { esc } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { makeBoard } from '../repertoire/board.js';
import * as M from './model.js';
import { injectStudyStyles } from './style.js';

const KEY = 'studies';

/** api: { currentGame(): { pgn, name } | null, openGame(pgn) } */
export function initStudies(api = {}) {
  injectStudyStyles();
  const root = document.getElementById('studies');
  const X = { list: lsGet(KEY, []), study: null, ch: 0, path: [], board: null, timer: 0 };
  const save = () => { if (X.study) X.study.updated = Date.now(); clearTimeout(X.timer); X.timer = setTimeout(() => lsSet(KEY, X.list), 300); };
  const chapter = () => X.study?.chapters[X.ch];
  const cur = () => M.nodeAt(chapter().root, X.path) || chapter().root;

  // ---------- Übersicht ----------
  function overview() {
    X.board?.destroy(); X.board = null; X.study = null;
    X.list = lsGet(KEY, []);
    const list = X.list.slice().sort((a, b) => b.updated - a.updated);
    root.innerHTML = `<div class="st-page">
      <div class="st-head"><div><h1>Studien</h1><p class="muted">Eigene Analysen, Eröffnungs-Notizen und Lieblingspartien, mit Varianten, Kommentaren und Pfeilen. Wie Lichess-Studien, nur für dich.</p></div>
        <div class="st-acts"><button class="btn primary" data-new>Neue Studie</button><label class="btn ghost">PGN importieren<input type="file" accept=".pgn,.txt" hidden data-file></label></div></div>
      ${list.length ? `<div class="st-grid">${list.map(s => `<button class="st-card card" data-open="${s.id}"><b>${esc(s.name)}</b><span class="muted small">${s.chapters.length} ${s.chapters.length === 1 ? 'Kapitel' : 'Kapitel'} · ${s.chapters.reduce((a, c) => a + M.countMoves(c.root), 0)} Züge</span><span class="muted tiny">geändert ${new Date(s.updated).toLocaleDateString('de-DE')}</span></button>`).join('')}</div>`
        : '<div class="card st-empty"><p>Noch keine Studie. Lege eine an oder importiere eine PGN-Datei (mehrere Partien werden zu Kapiteln).</p></div>'}
    </div>`;
    root.querySelector('[data-new]').onclick = () => { const s = M.newStudy(`Studie ${X.list.length + 1}`); X.list.push(s); save(); open(s.id); };
    root.querySelector('[data-file]').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const chs = M.chaptersFromPgnFile(await f.text());
      if (!chs.length) return;
      const s = M.newStudy(f.name.replace(/\.\w+$/, ''));
      s.chapters = chs; X.list.push(s); save(); open(s.id);
    };
    root.querySelectorAll('[data-open]').forEach(b => b.onclick = () => open(b.dataset.open));
  }

  function open(id, ch = 0) {
    X.study = X.list.find(s => s.id === id);
    if (!X.study) return overview();
    X.ch = Math.min(ch, X.study.chapters.length - 1); X.path = [];
    layout();
  }

  // ---------- Studie ----------
  function layout() {
    X.board?.destroy();
    root.innerHTML = `<div class="st-page st-study">
      <div class="st-bar"><button class="linkbtn" data-back>← Alle Studien</button><input class="st-name" value="${esc(X.study.name)}" aria-label="Name der Studie">
        <div class="st-acts"><button class="btn ghost sm" data-export>PGN exportieren</button><button class="btn ghost sm" data-del>Löschen</button></div></div>
      <div class="st-main">
        <aside class="st-chs card"><div class="chead"><h3>Kapitel</h3></div><ol id="stChs"></ol>
          <details class="st-add"><summary class="btn ghost sm">+ Kapitel</summary>
            <div class="st-addbox"><button class="btn sm" data-add="empty">Leeres Brett</button>${api.currentGame ? '<button class="btn sm" data-add="game">Aktuelle Analyse</button>' : ''}
            <textarea id="stPaste" rows="3" placeholder="PGN oder FEN einfügen"></textarea><button class="btn sm primary" data-add="paste">Übernehmen</button><p class="error small" id="stErr"></p></div></details></aside>
        <div class="st-boardcol"><div class="st-board" id="stBoard"></div>
          <div class="controls st-ctl"><button class="ctl" data-nav="first" title="Anfang"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14l-10-7z"/></svg></button><button class="ctl" data-nav="prev" title="Zurück (←)"><svg viewBox="0 0 24 24"><path d="M17 5v14L6 12z"/></svg></button><button class="ctl" data-nav="next" title="Vor (→)"><svg viewBox="0 0 24 24"><path d="M7 5v14l11-7z"/></svg></button><button class="ctl" data-nav="last" title="Ende"><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l10-7z"/></svg></button><button class="ctl" data-flip title="Brett drehen"><svg viewBox="0 0 24 24"><path d="M7 4l-4 4 4 4V9h10V7H7zM17 12v3H7v2h10v3l4-4z"/></svg></button></div></div>
        <div class="st-side card"><div class="st-moves" id="stMoves"></div>
          <div class="st-node"><div class="st-nags" id="stNags"></div>
            <textarea id="stComment" rows="4" placeholder="Kommentar zu dieser Stellung …"></textarea>
            <div class="st-nodeacts"><button class="btn ghost sm" data-promote>Zur Hauptlinie</button><button class="btn ghost sm" data-cut>Ab hier löschen</button>${api.openGame ? '<button class="btn ghost sm" data-analyse>Analysieren</button>' : ''}</div>
            <p class="muted tiny">Züge auf dem Brett spielen legt Varianten an. Rechtsklick (oder Shift/Alt + Rechtsklick für andere Farben) zeichnet Pfeile und Kreise, die mit der Stellung gespeichert werden.</p></div></div>
      </div></div>`;
    X.board = makeBoard(root.querySelector('#stBoard'), { orientation: chapter().orient, onMove: uci => { const p = M.play(chapter().root, X.path, uci); if (p) { X.path = p; save(); } render(); } });
    // Gezeichnete Pfeile am Knoten speichern
    X.board.cg.set({ drawable: { enabled: true, visible: true, onChange: shapes => { const n = cur(); n.shapes = shapes.map(s => ({ orig: s.orig, dest: s.dest, brush: s.brush })).filter(s => s.orig); if (!n.shapes.length) delete n.shapes; save(); renderMoves(); } } });
    wire();
    render();
  }

  function render() {
    const ch = chapter(), n = cur();
    const ln = M.line(ch.root, X.path);
    const last = n.uci ? [n.uci.slice(0, 2), n.uci.slice(2, 4)] : undefined;
    X.board.set(n.fen, { last });
    X.board.cg.setShapes((n.shapes || []).map(s => ({ ...s })));
    X.board.orient(ch.orient);
    root.querySelector('#stChs').innerHTML = X.study.chapters.map((c, i) => `<li class="${i === X.ch ? 'on' : ''}"><button data-ch="${i}">${esc(c.name)}</button>${i === X.ch ? `<span><button class="iconbtn" data-rename title="Umbenennen"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></button>${X.study.chapters.length > 1 ? '<button class="iconbtn" data-delch title="Kapitel löschen"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>' : ''}</span>` : ''}</li>`).join('');
    root.querySelector('#stComment').value = n.comment || '';
    root.querySelector('#stNags').innerHTML = n.san ? M.NAGS.map(g => `<button class="st-nag${n.nag === g.id ? ' on' : ''}" data-nag="${g.id}" title="${esc(g.name)}">${g.s}</button>`).join('') : '<span class="muted small">Startstellung</span>';
    root.querySelector('[data-promote]').disabled = !X.path.some(i => i > 0);
    root.querySelector('[data-cut]').disabled = !X.path.length;
    renderMoves();
    void ln;
  }

  // Zugliste mit Varianten
  function renderMoves() {
    const ch = chapter();
    const key = p => p.join('.');
    const curKey = key(X.path);
    const mv = (n, parent, path, force) => {
      const w = parent.fen.split(' ')[1] === 'w', no = +parent.fen.split(' ')[5];
      return `<span class="st-mv${key(path) === curKey ? ' on' : ''}" data-p="${key(path)}">${w ? `<i>${no}.</i>` : force ? `<i>${no}…</i>` : ''}${esc(n.san)}${n.nag ? `<b class="st-nagt">${M.nagSymbol(n.nag)}</b>` : ''}${n.shapes?.length ? '<sup class="st-arr" title="mit Pfeilen"></sup>' : ''}</span>${n.comment ? `<span class="st-cmt">${esc(n.comment)}</span>` : ''}`;
    };
    const lineHtml = (start, path, force) => {
      let out = '', n = start, p = path, f = force;
      while (n.children.length) {
        const [main, ...vars] = n.children;
        out += mv(main, n, [...p, 0], f);
        f = !!main.comment;
        if (vars.length) {
          out += vars.map((v, k) => `<div class="st-var">${mv(v, n, [...p, k + 1], true)}${lineHtml(v, [...p, k + 1], !!v.comment)}</div>`).join('');
          f = true;
        }
        n = main; p = [...p, 0];
      }
      return out;
    };
    const rootC = ch.root.comment ? `<span class="st-cmt">${esc(ch.root.comment)}</span>` : '';
    const html = rootC + lineHtml(ch.root, [], true);
    const box = root.querySelector('#stMoves');
    box.innerHTML = html || '<p class="muted small">Spiele einen Zug auf dem Brett.</p>';
    box.querySelector('.st-mv.on')?.scrollIntoView({ block: 'nearest' });
  }

  function go(path) { X.path = path; render(); }
  function wire() {
    const q = s => root.querySelector(s);
    q('[data-back]').onclick = overview;
    q('.st-name').onchange = e => { X.study.name = e.target.value.trim() || X.study.name; save(); };
    q('[data-del]').onclick = () => {
      const b = q('[data-del]');
      if (b.dataset.sure) { X.list = X.list.filter(s => s !== X.study); lsSet(KEY, X.list); overview(); }
      else { b.dataset.sure = 1; b.textContent = 'Wirklich löschen?'; setTimeout(() => { b.textContent = 'Löschen'; delete b.dataset.sure; }, 3000); }
    };
    q('[data-export]').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([M.studyPgn(X.study)], { type: 'application/x-chess-pgn' }));
      a.download = `${X.study.name.replace(/[^\wäöüÄÖÜß-]+/g, '_')}.pgn`; document.body.appendChild(a); a.click(); a.remove();
    };
    q('#stChs').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.ch != null) { X.ch = +b.dataset.ch; X.path = []; render(); }
      if (b.hasAttribute('data-rename')) { const name = prompt('Name des Kapitels', chapter().name); if (name?.trim()) { chapter().name = name.trim(); save(); render(); } }
      if (b.hasAttribute('data-delch')) { X.study.chapters.splice(X.ch, 1); X.ch = Math.max(0, X.ch - 1); X.path = []; save(); render(); }
    };
    root.querySelector('.st-addbox').onclick = e => {
      const a = e.target.closest('[data-add]')?.dataset.add; if (!a) return;
      const err = q('#stErr'); err.textContent = '';
      let ch = null;
      try {
        if (a === 'empty') ch = M.newChapter(`Kapitel ${X.study.chapters.length + 1}`);
        if (a === 'game') { const g = api.currentGame?.(); if (!g) { err.textContent = 'Gerade ist keine Partie in der Analyse geöffnet.'; return; } ch = M.chapterFromPgn(g.pgn, g.name); }
        if (a === 'paste') {
          const t = q('#stPaste').value.trim(); if (!t) return;
          ch = /^[rnbqkpRNBQKP1-8/]+ [wb] /.test(t) ? M.newChapter(`Stellung ${X.study.chapters.length + 1}`, t, t.split(' ')[1] === 'b' ? 'black' : 'white') : M.chapterFromPgn(t);
          if (!ch.root.children.length && !/^[rnbqkpRNBQKP1-8/]+ [wb] /.test(t)) throw new Error('Keine Züge erkannt.');
        }
      } catch (x) { err.textContent = 'Das ließ sich nicht lesen: ' + (x.message || x); return; }
      X.study.chapters.push(ch); X.ch = X.study.chapters.length - 1; X.path = []; q('#stPaste').value = ''; q('.st-add').open = false; save(); render();
    };
    q('#stMoves').onclick = e => { const m = e.target.closest('[data-p]'); if (m) go(m.dataset.p ? m.dataset.p.split('.').map(Number) : []); };
    q('#stComment').oninput = e => { const n = cur(); const v = e.target.value; if (v.trim()) n.comment = v; else delete n.comment; save(); clearTimeout(X.mt); X.mt = setTimeout(renderMoves, 400); };
    q('#stNags').onclick = e => { const b = e.target.closest('[data-nag]'); if (!b) return; const n = cur(); n.nag = n.nag === +b.dataset.nag ? undefined : +b.dataset.nag; if (!n.nag) delete n.nag; save(); render(); };
    q('[data-promote]').onclick = () => { X.path = M.promote(chapter().root, X.path); save(); render(); };
    q('[data-cut]').onclick = () => { X.path = M.remove(chapter().root, X.path); save(); render(); };
    q('[data-analyse]')?.addEventListener('click', () => api.openGame(M.chapterPgn({ ...chapter(), root: mainOnly(chapter().root) })));
    q('[data-flip]').onclick = () => { chapter().orient = chapter().orient === 'white' ? 'black' : 'white'; save(); render(); };
    root.querySelector('.st-ctl').onclick = e => {
      const n = e.target.closest('[data-nav]')?.dataset.nav; if (!n) return;
      if (n === 'first') go([]);
      if (n === 'prev') go(X.path.slice(0, -1));
      if (n === 'next' && cur().children.length) go([...X.path, 0]);
      if (n === 'last') go(M.mainlineEnd(chapter().root, X.path));
    };
  }
  addEventListener('keydown', e => {
    if (!X.study || root.closest('[hidden]') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { go(X.path.slice(0, -1)); e.preventDefault(); }
    if (e.key === 'ArrowRight' && cur().children.length) { go([...X.path, 0]); e.preventDefault(); }
  });

  return { open() { if (X.study) layout(); else overview(); } };
}

// Nur die Hauptlinie (für die Engine-Analyse)
function mainOnly(n) { return { ...n, children: n.children.length ? [mainOnly(n.children[0])] : [] }; }
