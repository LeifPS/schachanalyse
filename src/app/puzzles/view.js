// Aufgaben: Übersicht aller Puzzle-Modi (Ansicht „puzzles“, Adresse #/aufgaben).
// Gewertete Aufgaben mit Perzentil, Für dich, Puzzle Rush, Tagesrätsel, freie
// Themenwahl, Mattbilder-Karten, Blind-Taktik, Visualisierung, Koordinaten.
import { esc } from '../ui.js';
import * as pool from './pool.js';
import * as st from './state.js';
import { dayKey, percentile, startRating, themeStrengths, cardLevel, RUSH_MODES } from './logic.js';
import { groupThemes, matePatterns, themeName, themeDesc } from './themes.js';
import { sparkline, miniBoard, finalPosition } from './kit.js';
import { ratedSession } from './rated.js';
import { rushMenu, runRush } from './rush.js';
import { runDaily, dailyCard, dailyStatus } from './daily.js';
import { runBlind, runVis, runCoords } from './drills.js';
import { injectStyles } from './style.js';

/**
 * api: { profile: () => Promise<TrainingProfile|null>, ranking: () => Promise<[{id, score}]> }
 * Beides optional; ohne Profil startet die Wertung bei 1200 und „Für dich“ nutzt nur die eigenen Aufgaben-Ergebnisse.
 */
export function initPuzzles(api = {}) {
  injectStyles();
  const root = document.getElementById('puzzles');

  async function ensureRating() {
    const s = st.get();
    if (s.rating) return;
    let ratings = {};
    try { ratings = (await api.profile?.())?.ratings || {}; } catch {}
    s.rating = startRating(ratings);
    st.save();
  }

  // Schwächen: aus den eigenen Partien (Profil) und aus den eigenen Aufgaben-Ergebnissen
  async function ranking() {
    let fromGames = [];
    try { fromGames = (await api.ranking?.()) || []; } catch {}
    const { weak } = themeStrengths(st.get().themes, 6);
    const own = weak.filter(w => w.rate < 0.75).map(w => ({ id: w.id, score: (1 - w.rate) * 0.5 }));
    const m = new Map();
    for (const x of [...fromGames, ...own]) m.set(x.id, (m.get(x.id) || 0) + (x.score || 0));
    return [...m.entries()].map(([id, score]) => ({ id, score })).sort((a, b) => b.score - a.score).slice(0, 8);
  }

  const back = (to) => to === 'rated' ? go('rated') : hub();

  async function go(what, arg) {
    await ensureRating();
    window.scrollTo({ top: 0 });
    switch (what) {
      case 'rated': return ratedSession(root, { back, title: 'Gewertete Aufgaben' });
      case 'foryou': return ratedSession(root, { back, forYou: true, ranking, title: 'Für dich' });
      case 'theme': return ratedSession(root, { back: () => themes(), theme: arg, title: themeName(arg) });
      case 'rush': return arg ? runRush(root, arg, { back }) : rushMenu(root, { back });
      case 'daily': return runDaily(root, { back });
      case 'themes': return themes();
      case 'cards': return cards();
      case 'blind': return runBlind(root, { back });
      case 'vis': return runVis(root, { back });
      case 'coords': return runCoords(root, { back });
    }
  }

  async function hub() {
    root.onclick = null;
    root.innerHTML = '<div class="tpad pz-page"><p class="muted">Lade Aufgaben …</p></div>';
    let ix;
    try { ix = await pool.index(); } catch { root.innerHTML = '<div class="tpad"><p>Die Aufgaben konnten nicht geladen werden. Bist du offline?</p></div>'; return; }
    await ensureRating();
    const s = st.get(), r = st.ratingOf();
    const pct = percentile(r.r, ix.cdf);
    const hist = s.hist.map(h => h[1]);
    const rank = await ranking();
    const { strong, weak } = themeStrengths(s.themes, 5);
    const mates = matePatterns(ix.themes);
    const mastered = mates.filter(m => cardLevel(s.cards[m] || 0).level >= 1).length;
    const ds = dailyStatus();
    const bestRush = Math.max(0, ...Object.values(s.rush).map(x => x.best || 0));
    const today = s.days[dayKey()] || 0;

    const mode = (id, title, desc, extra = '', cls = '') => `<button class="pz-mode ${cls}" data-go="${id}"><b>${title}</b><span class="muted small">${desc}</span>${extra ? `<span class="pz-best">${extra}</span>` : ''}</button>`;
    root.innerHTML = `<div class="tpad pz-page">
      <div class="pz-top">
        <div class="card pz-ratingcard">
          <p class="eyebrow">Deine Aufgaben-Wertung</p>
          <div class="pz-big">${r.r}${r.rd > 110 ? '<small title="Noch unsicher, wird mit jeder Aufgabe genauer">?</small>' : ''}</div>
          <p class="muted small">${pct != null ? `Besser als <b>${Math.round(pct)} %</b> der Aufgaben-Löser auf Lichess (Schätzung aus ${(ix.total / 1e6).toFixed(1).replace('.', ',')} Mio. Aufgaben)` : ''}</p>
          ${pct != null ? `<div class="pz-pct"><i style="width:${pct}%"></i></div>` : ''}
          ${sparkline(hist.slice(-60))}
          <div class="pz-kpis"><span><b>${s.solved}</b> gelöst</span><span><b>${s.tries ? Math.round(s.solved / s.tries * 100) : 0} %</b> Quote</span><span><b>${today}</b> heute</span></div>
          <button class="btn primary wide" data-go="rated">Gewertete Aufgaben</button>
        </div>
        <div class="pz-dailyslot">${await dailyCard()}</div>
      </div>

      <h2 class="pz-h2">Modi</h2>
      <div class="pz-modes">
        ${mode('foryou', 'Für dich', rank.length ? `Mehr Aufgaben zu ${rank.slice(0, 3).map(x => esc(themeName(x.id))).join(', ')}` : 'Gewichtet nach deinen Schwächen aus Partien und Aufgaben', '', 'hl')}
        ${mode('rush', 'Puzzle Rush', '3 oder 5 Minuten, Überleben oder Serie. Immer schwerer.', bestRush ? `Rekord ${bestRush}` : '')}
        ${mode('themes', 'Themen', `Frei wählen aus ${ix.themes.length} Themen, mit deiner Quote je Thema.`)}
        ${mode('cards', 'Mattbilder-Karten', 'Die klassischen Mattmuster sammeln: Bronze, Silber, Gold.', `${mastered}/${mates.length} freigeschaltet`)}
        ${mode('blind', 'Blind-Taktik', 'Stellung einprägen, dann ohne Figuren lösen.', s.blind.level > 1 ? `Stufe ${s.blind.level}` : '')}
        ${mode('vis', 'Visualisierung', 'Züge im Kopf vorausspielen und den Gewinnzug finden.', s.vis.level > 1 ? `Stufe ${s.vis.level}` : '')}
        ${mode('coords', 'Koordinaten', 'Felder finden und benennen, 30 Sekunden.', Object.values(s.coords).length ? `Rekord ${Math.max(...Object.values(s.coords))}` : '')}
      </div>

      ${strong.length || weak.length ? `<h2 class="pz-h2">Deine Themen</h2><div class="pz-two">
        <div class="card"><h3>Stärken</h3>${themeRows(strong)}</div>
        <div class="card"><h3>Ausbaufähig</h3>${themeRows(weak)}</div></div>` : ''}

      <p class="muted small pz-src">Aufgaben aus der ${esc(ix.source)}. Das Perzentil vergleicht mit allen Lösern dort, gewichtet nach gespielten Aufgaben.</p>
    </div>`;
    root.onclick = e => {
      const t = e.target.closest('[data-go],[data-theme]');
      if (!t) return;
      if (t.dataset.theme) return go('theme', t.dataset.theme);
      go(t.dataset.go);
    };
  }

  const themeRows = rows => rows.length ? `<div class="pz-trows">${rows.map(x => `<button class="pz-trow" data-theme="${esc(x.id)}"><span>${esc(themeName(x.id))}</span><span class="pz-bar"><i style="width:${Math.round(x.rate * 100)}%"></i></span><b>${Math.round(x.rate * 100)} %</b><small class="muted">${x.n}</small></button>`).join('')}</div>` : '<p class="muted small">Noch zu wenig Aufgaben.</p>';

  async function themes() {
    const ix = await pool.index();
    const s = st.get();
    const groups = groupThemes(ix.themes);
    root.innerHTML = `<div class="tpad pz-page">
      <div><p class="eyebrow">Themen</p><h1>Woran willst du arbeiten?</h1><p class="muted">Jedes Thema hat bis zu ${Math.max(...Object.values(ix.themeCount))} Aufgaben über alle Spielstärken. Die Aufgaben richten sich nach deiner Wertung.</p></div>
      ${groups.map(g => `<section><h2 class="pz-h2">${esc(g.name)}</h2><div class="pz-themes">${g.themes.map(t => {
        const x = s.themes[t];
        const rate = x?.n ? Math.round(x.ok / x.n * 100) : null;
        return `<button class="pz-theme" data-theme="${esc(t)}" title="${esc(themeDesc(t))}"><b>${esc(themeName(t))}</b><span class="muted small">${esc(themeDesc(t))}</span><span class="pz-tmeta">${rate != null ? `<i class="${rate >= 70 ? 'good' : rate < 50 ? 'bad' : ''}">${rate} %</i> · ${x.n} versucht` : `${ix.themeCount[t]} Aufgaben`}</span></button>`;
      }).join('')}</div></section>`).join('')}
      <div class="row"><button class="btn ghost" data-go="hub">← Übersicht</button></div></div>`;
    root.onclick = e => {
      const t = e.target.closest('[data-theme],[data-go]');
      if (!t) return;
      if (t.dataset.go === 'hub') return hub();
      go('theme', t.dataset.theme);
    };
  }

  async function cards() {
    const ix = await pool.index();
    const s = st.get();
    const mates = matePatterns(ix.themes);
    // Beispielstellung je Mattbild: das Matt aus der leichtesten Aufgabe des Themas
    const examples = await Promise.all(mates.map(async m => {
      try { const l = await pool.themeList(m); const p = await pool.decode(l[Math.min(2, l.length - 1)]); return finalPosition(p); } catch { return null; }
    }));
    root.innerHTML = `<div class="tpad pz-page">
      <div><p class="eyebrow">Mattbilder-Karten</p><h1>Die Mattmuster, die man kennen muss</h1><p class="muted">Löse Aufgaben eines Musters, um die Karte aufzuwerten: Bronze ab 3, Silber ab 10, Gold ab 25 gelösten Aufgaben. Gelöste Aufgaben aus allen Modi zählen mit.</p></div>
      <div class="pz-cards">${mates.map((m, i) => {
        const n = s.cards[m] || 0, L = cardLevel(n), ex = examples[i];
        return `<button class="pz-card lv${L.level}" data-theme="${esc(m)}">
          ${ex ? miniBoard(ex.fen, { flip: ex.player === 'b', mark: ex.last ? [ex.last.to] : [] }) : ''}
          <div class="pz-cardin"><span class="pz-medal">${L.name}</span><b>${esc(themeName(m))}</b><span class="muted small">${esc(themeDesc(m))}</span>
          <span class="pz-bar"><i style="width:${Math.round(L.progress * 100)}%"></i></span><small class="muted">${n} gelöst${L.next ? ` · nächste Stufe bei ${L.next}` : ' · Höchste Stufe'}</small></div></button>`;
      }).join('')}</div>
      <div class="row"><button class="btn ghost" data-go="hub">← Übersicht</button></div></div>`;
    root.onclick = e => {
      const t = e.target.closest('[data-theme],[data-go]');
      if (!t) return;
      if (t.dataset.go === 'hub') return hub();
      ratedSession(root, { back: () => cards(), theme: t.dataset.theme, title: themeName(t.dataset.theme) });
    };
  }

  return {
    open: () => hub(),
    // Für andere Bereiche (z. B. Cockpit, Tagesplan): direkt in einen Modus springen
    start: (what, arg) => go(what, arg),
    dailyStatus,
  };
}

export { RUSH_MODES };
