// Gewertete Aufgaben: Wertung steigt und fällt wie bei Lichess/chess.com.
// Optional mit festem Thema (freie Themenwahl, Mattbilder) oder „Für dich“:
// Themen nach den eigenen Schwächen gewichtet.
import { esc } from '../ui.js';
import * as pool from './pool.js';
import * as st from './state.js';
import { rate, percentile, weightedTheme } from './logic.js';
import { themeName, THEME_INFO } from './themes.js';
import { boardLayout, sideName } from './kit.js';
import { lineText } from './board.js';

/**
 * opts: { theme, forYou:boolean, ranking:()=>Promise<[{id,score}]>, title, back }
 */
export async function ratedSession(root, opts) {
  const ix = await pool.index();
  const { board, panel } = boardLayout(root);
  const S = { results: [], streak: 0, cur: null, state: 'idle', score: null, hints: 0, change: null, wrong: null };
  let ranking = [];
  if (opts.forYou) try { ranking = await opts.ranking(); } catch {}

  async function nextPuzzle() {
    const r = st.ratingOf();
    const theme = opts.theme || (opts.forYou ? weightedTheme(ranking) : null);
    // Etwas Streuung, damit es nicht monoton wird
    const target = r.r + Math.round((Math.random() - 0.5) * 160);
    S.cur = await pool.next({ target, theme, seen: st.seenSet(), spread: 100 });
    S.forTheme = theme;
    if (!S.cur) { panel.innerHTML = '<p>Keine passenden Aufgaben gefunden.</p>'; return; }
    S.state = 'play'; S.score = null; S.hints = 0; S.change = null; S.wrong = null; S.retry = false;
    board.load(S.cur, {
      onSolved: () => finish(true),
      onWrong: w => { S.wrong = w; finish(false); },
      onTurn: render,
    });
    render();
  }

  function finish(ok) {
    if (S.state !== 'play') { if (S.retry) { S.state = ok ? 'retryok' : 'retry'; if (!ok) { board.fail(S.wrong?.uci); } render(); } return; }
    const p = S.cur;
    const score = ok ? (S.hints ? 0.5 : 1) : 0;
    const before = st.ratingOf();
    const after = rate(before, p.rating, score);
    S.change = after.r - before.r;
    st.setRating(after);
    st.recordAttempt(p, ok && !S.hints);
    if (ok) for (const t of p.themes) if (THEME_INFO[t]?.g === 'mates') { const s = st.get(); s.cards[t] = (s.cards[t] || 0) + 1; }
    st.get().xp += ok ? (S.hints ? 5 : 10) : 1;
    st.save();
    S.results.push({ ok, rating: p.rating, id: p.id });
    S.streak = ok ? S.streak + 1 : 0;
    S.state = ok ? 'solved' : 'failed';
    if (!ok) board.fail(S.wrong?.uci);
    render();
  }

  function render() {
    const r = st.ratingOf();
    const pct = percentile(r.r, ix.cdf);
    const p = S.cur;
    const ch = S.change == null ? '' : `<span class="pz-delta ${S.change >= 0 ? 'up' : 'down'}">${S.change >= 0 ? '+' : ''}${S.change}</span>`;
    const head = `<div class="pthead2"><span>${esc(opts.title || 'Gewertete Aufgaben')}</span><span class="pz-rating">${r.r}${r.rd > 110 ? '?' : ''} ${ch}</span></div>
      <div class="pz-sub muted small">${pct != null ? `Besser als ${Math.round(pct)} % der Löser` : ''}${S.streak > 1 ? ` · 🔥 ${S.streak} in Folge` : ''}</div>
      <div class="pz-dots">${S.results.slice(-20).map(x => `<i class="${x.ok ? 'ok' : 'no'}" title="${x.rating}"></i>`).join('')}</div>`;
    let body = '';
    if (!p) body = '<p class="muted">Lade Aufgabe …</p>';
    else if (S.state === 'play' || S.state === 'retry' && !board.done) {
      const you = sideName(board.player);
      body = `<p class="tq">${board.busy && board.ply === 0 ? 'Der Gegner zieht …' : `Du spielst ${you}.`}</p>
        <p class="muted small">${board.ply === 0 ? '' : `Finde ${board.remaining > 1 ? 'die beste Fortsetzung' : 'den besten Zug'}.`}${S.forTheme && opts.forYou ? '' : ''}</p>
        ${S.retry ? '<div class="tmsg hint">Neuer Versuch, ohne Wertung.</div>' : ''}
        ${S.hints ? '<div class="tmsg hint">Tipp: Die markierte Figur zieht.</div>' : ''}
        <div class="row"><button class="btn ghost" data-a="hint">${S.hints ? 'Zug zeigen' : 'Tipp'}</button><button class="btn ghost" data-a="skip">Aufgeben</button></div>`;
    } else {
      const ok = S.state === 'solved' || S.state === 'retryok';
      const themes = p.themes.filter(t => THEME_INFO[t] && !['short', 'long', 'veryLong', 'oneMove', 'crushing', 'advantage', 'middlegame', 'opening', 'endgame'].includes(t));
      body = `<div class="tmsg ${ok ? 'good' : 'bad'} pop">${ok ? (S.state === 'retryok' ? 'Jetzt stimmt’s.' : S.hints ? 'Gelöst, mit Tipp.' : 'Richtig!') : S.wrong?.san ? `${esc(S.wrong.san)} ist nicht die Lösung.` : 'Nicht gelöst.'}</div>
        <div class="pz-meta small"><div>Aufgabe <b>${p.rating}</b> · <a href="https://lichess.org/training/${esc(p.id)}" target="_blank" rel="noopener">auf Lichess</a></div>
        <div class="chips" style="margin-top:8px">${themes.map(t => `<span class="chip pz-tag" title="${esc(THEME_INFO[t].d)}">${esc(themeName(t))}</span>`).join('')}</div>
        <div class="muted" style="margin-top:8px">Lösung: ${esc(lineText(p.fen, p.moves))}</div></div>
        <div class="row"><button class="btn primary" data-a="next">Weiter</button>${ok ? '' : '<button class="btn ghost" data-a="retry">Nochmal versuchen</button><button class="btn ghost" data-a="show">Lösung zeigen</button>'}</div>`;
    }
    panel.innerHTML = head + body + `<div class="row pz-foot"><button class="btn ghost sm" data-a="back">← Übersicht</button></div>`;
  }

  panel.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) return;
    if (a === 'back') { board.destroy(); return opts.back(); }
    if (a === 'next') return nextPuzzle();
    if (a === 'hint') { S.hints++; board.hint(S.hints > 1); return render(); }
    if (a === 'skip') { if (S.state === 'play') { S.wrong = null; finish(false); } return; }
    if (a === 'show') { board.load(S.cur, { delay: 0, onSolutionEnd: render }); setTimeout(() => board.playSolution(), 650); return; }
    if (a === 'retry') {
      S.state = 'retry'; S.retry = true; S.hints = 0;
      board.load(S.cur, { delay: 300, onSolved: () => finish(true), onWrong: w => { S.wrong = w; finish(false); }, onTurn: render });
      render();
    }
  });
  addEventListener('keydown', function key(e) {
    if (!root.isConnected || !panel.isConnected) return removeEventListener('keydown', key);
    if ((e.key === 'Enter' || e.key === 'ArrowRight') && ['solved', 'failed', 'retryok'].includes(S.state) && !e.target.closest('input,textarea')) { e.preventDefault(); nextPuzzle(); }
  });
  nextPuzzle();
}
