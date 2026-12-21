// Tagesrätsel: jeden Tag dieselbe Aufgabe für alle, Serie, Teilen wie bei
// Wordle, Archiv der letzten 30 Tage zum Nachholen.
import { esc } from '../ui.js';
import * as pool from './pool.js';
import * as st from './state.js';
import { dayKey, addDays, dailyIndex, dailyStreak, shareText } from './logic.js';
import { themeName, THEME_INFO } from './themes.js';
import { boardLayout, share, sideName, miniBoard, finalPosition } from './kit.js';
import { lineText } from './board.js';

const fmtDay = k => { const [y, m, d] = k.split('-'); return `${+d}.${+m}.${y}`; };

export async function dailyPuzzle(key = dayKey()) {
  const [ix, list] = await Promise.all([pool.index(), pool.daily()]);
  return pool.decode(list[dailyIndex(key, list.length || ix.daily || 1)]);
}

/** Kurzinfo für Übersicht/Cockpit: { day, solved, streak, done } */
export function dailyStatus() {
  const s = st.get(), d = dayKey();
  return { day: d, done: !!s.daily[d], solved: !!s.daily[d]?.solved, streak: dailyStreak(onTime(s.daily), d) };
}
// Für die Serie zählen nur Rätsel, die am eigenen Tag gelöst wurden
const onTime = res => Object.fromEntries(Object.entries(res).filter(([, v]) => !v.late));

export async function runDaily(root, { back, day = dayKey() }) {
  const today = dayKey();
  const p = await dailyPuzzle(day);
  const { board, panel } = boardLayout(root);
  const s = st.get();
  const prev = s.daily[day];
  const D = { marks: [], hint: 0, state: prev ? 'review' : 'play', wrong: null };

  function start() {
    D.marks = []; D.hint = 0; D.state = 'play'; D.wrong = null; D.gaveUp = false;
    board.load(p, {
      onSolved: () => done(true),
      onWrong: w => { D.wrong = w; D.marks.push('bad'); render(); },
      onStep: x => { if (x.by === 'me') { D.marks.push(D.hint ? 'hint' : 'ok'); D.hint = 0; D.wrong = null; } },
      onTurn: render,
    });
    render();
  }

  function done(solved) {
    D.state = 'done';
    if (!s.daily[day]) {
      s.daily[day] = { solved, marks: D.marks.slice(), ts: Date.now(), ...(day !== today ? { late: true } : {}) };
      st.recordAttempt(p, solved && D.marks.every(m => m === 'ok'));
      s.xp += solved ? 15 : 2;
      st.save();
    }
    if (!solved) board.fail(D.wrong?.uci);
    render();
  }

  function render() {
    const res = s.daily[day];
    const streak = dailyStreak(onTime(s.daily), today);
    const head = `<div class="pthead2"><span>Tagesrätsel · ${fmtDay(day)}</span><span class="pz-streak" title="Tage in Folge">🔥 ${streak}</span></div>`;
    let body;
    if (D.state === 'review' && res) {
      body = `<div class="tmsg ${res.solved ? 'good' : 'bad'}">${res.solved ? 'Schon gelöst.' : 'Heute nicht gelöst.'} ${res.marks.map(m => m === 'ok' ? '🟩' : m === 'hint' ? '🟨' : '🟥').join('')}</div>
        <div class="row"><button class="btn primary" data-a="replay">Nochmal spielen</button><button class="btn ghost" data-a="share">Teilen</button><button class="btn ghost" data-a="sol">Lösung zeigen</button></div>`;
    } else if (D.state === 'play') {
      body = `<p class="tq">${board.busy && board.ply === 0 ? 'Der Gegner zieht …' : `${sideName(board.player)} am Zug.`}</p>
        <p class="muted small">Schwierigkeit ${p.rating}. Fehler sind erlaubt, jeder zählt aber im Ergebnis.</p>
        <div class="pz-marks">${D.marks.map(m => m === 'ok' ? '🟩' : m === 'hint' ? '🟨' : '🟥').join('')}</div>
        ${D.wrong ? `<div class="tmsg bad">${D.wrong.san ? esc(D.wrong.san) + ' ist es nicht.' : 'Nicht der richtige Zug.'} Versuch es nochmal.</div>` : ''}
        <div class="row"><button class="btn ghost" data-a="hint">Tipp</button><button class="btn ghost" data-a="give">Aufgeben</button></div>`;
    } else {
      const r = s.daily[day];
      const ok = D.marks.length && !D.gaveUp;
      body = `<div class="tmsg ${ok ? 'good' : 'bad'} pop">${ok ? (D.marks.every(m => m === 'ok') ? 'Auf Anhieb gelöst!' : 'Gelöst!') : 'Diesmal nicht.'}</div>
        <div class="pz-marks big">${(r?.marks || D.marks).map(m => m === 'ok' ? '🟩' : m === 'hint' ? '🟨' : '🟥').join('')}</div>
        <p class="muted small">Lösung: ${esc(lineText(p.fen, p.moves))}<br>Themen: ${p.themes.filter(t => THEME_INFO[t]).map(themeName).map(esc).join(', ')}</p>
        <div class="row"><button class="btn primary" data-a="share">Ergebnis teilen</button>${day === today ? '<button class="btn ghost" data-a="more">Mehr Aufgaben</button>' : ''}</div>`;
    }
    panel.innerHTML = head + body + archive() + `<div class="row pz-foot"><button class="btn ghost sm" data-a="back">← Übersicht</button></div>`;
  }

  function archive() {
    const days = Array.from({ length: 14 }, (_, k) => addDays(today, -k));
    return `<h4 class="pz-h4">Archiv</h4><div class="pz-cal">${days.map(k => {
      const r = s.daily[k];
      const cls = r ? (r.solved ? (r.late ? 'late' : 'ok') : 'no') : '';
      return `<button class="${cls}${k === day ? ' sel' : ''}" data-day="${k}" title="${fmtDay(k)}"><small>${['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'][new Date(k + 'T12:00').getDay()]}</small>${+k.slice(8)}</button>`;
    }).join('')}</div>`;
  }

  panel.addEventListener('click', async e => {
    const b = e.target.closest('[data-a],[data-day]');
    if (!b) return;
    if (b.dataset.day) { board.destroy(); return runDaily(root, { back, day: b.dataset.day }); }
    const a = b.dataset.a;
    if (a === 'back' || a === 'more') { board.destroy(); return back(a === 'more' ? 'rated' : null); }
    if (a === 'replay') return start();
    if (a === 'hint') { D.hint++; board.hint(D.hint > 1); return; }
    if (a === 'give') { D.gaveUp = true; D.marks.push('bad'); return done(false); }
    if (a === 'sol') { board.load(p, { delay: 0 }); setTimeout(() => board.playSolution(), 500); return; }
    if (a === 'share') {
      const r = s.daily[day] || { marks: D.marks, solved: false };
      const how = await share(shareText({ day, marks: r.marks, solved: r.solved, streak: dailyStreak(onTime(s.daily), today), url: location.origin + '/#/aufgaben' }));
      b.textContent = how === 'copied' ? 'In die Zwischenablage kopiert' : how === 'shared' ? 'Geteilt' : 'Teilen ging nicht';
    }
  });

  if (D.state === 'review') {
    const f = finalPosition(p);
    board.showFen(f.fen, { orientation: f.player === 'w' ? 'white' : 'black', lastMove: [f.last.from, f.last.to] });
    render();
  } else start();
}

/** Karte für die Übersicht */
export async function dailyCard() {
  const d = dailyStatus();
  let p = null;
  try { p = await dailyPuzzle(d.day); } catch {}
  const pos = p ? (() => { const c = p.fen.split(' '); return { fen: p.fen, flip: c[1] === 'w' }; })() : null;
  return `<button class="card pz-daily" data-go="daily">
    ${pos ? miniBoard(pos.fen, { flip: pos.flip }) : ''}
    <div><p class="eyebrow">Tagesrätsel</p><h3>${d.done ? (d.solved ? 'Gelöst ✓' : 'Heute geschafft') : 'Heute noch offen'}</h3>
    <p class="muted small">${p ? `Schwierigkeit ${p.rating}` : ''}${d.streak ? ` · 🔥 ${d.streak} Tage in Folge` : ''}</p>
    <span class="btn ${d.done ? 'ghost' : 'primary'} sm">${d.done ? 'Ansehen und teilen' : 'Jetzt lösen'}</span></div></button>`;
}
