// Insights-Ansicht: sechs Kategorien im Vergleich zu Spielern deiner Wertung,
// Stärken und Schwächen, Beispiele aus deinen Partien und ein Wochenplan.
import { $, $$, esc } from '../ui.js';
import { lsGet, lsSet } from '../store.js';
import { ROUTES, show } from '../core/router.js';
import { benchmarks, collectRecords, clockRecords } from './data.js';
import { insightReport, timeClasses, focusOf, metricLine, TC_LABEL, MIN_GAMES } from './analyze.js';
import { CATS, CAT_ORDER, METRICS, levelOf, LEVEL_TEXT } from './metrics.js';
import { weekPlan, catName } from './plan.js';
import { CSS } from './style.js';
import { sym } from '../core/icons.js';

const OFFSETS = [[0, 'Meine Wertung'], [200, 'Ziel: +200'], [400, 'Ziel: +400']];
const fmtDate = d => (d ? String(d).replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$3.$2.$1') : '');
const pct = s => (s == null ? '–' : Math.round(s));

/**
 * @param api { openings(): object|null, openGame(pgn, meta, ply) }
 */
export function initInsights(api) {
  const root = $('#insightsView');
  const st = lsGet('insights', { tc: null, offset: 0, sel: null });
  const save = () => lsSet('insights', st);
  let data = null, bench = null, clocks = [], loading = false, err = '';

  if (!document.getElementById('insights-css')) {
    const s = document.createElement('style'); s.id = 'insights-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  async function load() {
    if (loading) return;
    loading = true; err = '';
    root.innerHTML = `<div class="ins"><div class="sumwait"><div class="spinner"></div><p id="insProg">Deine Partien werden ausgewertet …</p></div></div>`;
    try {
      [bench, data, clocks] = await Promise.all([
        benchmarks(),
        collectRecords({ openings: api.openings(), onProgress: (k, n) => { const p = $('#insProg'); if (p) p.textContent = `Deine Partien werden ausgewertet … ${k} / ${n}`; } }),
        clockRecords(),
      ]);
    } catch (e) { err = e.message || String(e); }
    loading = false;
    render();
  }

  const has = id => ROUTES.some(r => r.id === id);

  function render() {
    if (err) { root.innerHTML = `<div class="ins"><p class="error pad">${esc(err)}</p></div>`; return; }
    if (!data) return;
    const tcs = timeClasses(data.records);
    if (!tcs.length || tcs[0].games < MIN_GAMES) { root.innerHTML = emptyState(tcs[0]?.games || 0); wireEmpty(); return; }
    if (!st.tc || !tcs.some(t => t.tc === st.tc && t.games >= MIN_GAMES)) st.tc = tcs[0].tc;
    const rep = insightReport(data.records, bench, { tc: st.tc, offset: st.offset, profileRecords: clocks });
    if (!rep.enough) { root.innerHTML = emptyState(rep.games); wireEmpty(); return; }
    if (st.offset === 0) {
      lsSet('insightsFocus', { ...focusOf(rep), ts: Date.now() });
      document.dispatchEvent(new CustomEvent('afterchess:insights', { detail: focusOf(rep) }));
    }
    const sel = st.sel && CATS[st.sel] ? st.sel : rep.weakest || 'tac';
    const plan = weekPlan(rep, has);
    const week = lsGet('insWeek', { week: '', done: {} });
    if (week.week !== plan.week) { week.week = plan.week; week.done = {}; lsSet('insWeek', week); }

    root.innerHTML = `<div class="ins">
      <div class="thead">
        <div><h1>Insights</h1><p class="muted">Deine letzten ${rep.games} ${TC_LABEL[rep.tc]}-Partien im Vergleich zu Spielern deiner Stärke.</p></div>
        <div class="ins-ctl">
          <div class="chips" id="insTc">${tcs.map(t => `<button class="chip${t.tc === st.tc ? ' on' : ''}" data-tc="${t.tc}" ${t.games < MIN_GAMES ? 'disabled' : ''}>${TC_LABEL[t.tc] || t.tc} · ${t.games}</button>`).join('')}</div>
          <div class="chips" id="insOff">${OFFSETS.map(([o, l]) => `<button class="chip${o === st.offset ? ' on' : ''}" data-o="${o}">${l}</button>`).join('')}</div>
        </div>
      </div>

      <div class="ins-hero card">
        <div class="ins-overall">
          ${ring(rep.overall)}
          <div>
            <div class="ins-big">${rep.overall == null ? 'Noch zu wenig Daten' : `Besser als ${pct(rep.overall)} %`}</div>
            <p class="muted small">${groupText(rep)}</p>
            ${rep.strongest && rep.weakest && rep.strongest !== rep.weakest ? `<div class="ins-sw">
              <span class="ins-pill good">Stärke: ${CATS[rep.strongest].name}</span>
              <span class="ins-pill bad">Baustelle: ${CATS[rep.weakest].name}</span></div>` : ''}
          </div>
        </div>
        <div class="ins-radar">${radar(rep)}</div>
      </div>

      <div class="ins-grid">${CAT_ORDER.map(id => catCard(rep, id, id === sel)).join('')}</div>

      <div class="card ins-detail" id="insDetail">${detail(rep, sel)}</div>

      <div class="card ins-plan">
        <div class="ins-plan-head"><div><h3>Dein Wochenplan</h3>
          <p class="muted small">Schwerpunkte: ${plan.focus.map(c => `<b>${catName(c)}</b>`).join(', ')}. Jeden Tag etwa 25 Minuten. Neue Woche am Montag.</p></div>
          <span class="ins-weekdone">${Object.values(week.done).filter(Boolean).length} / ${plan.days.reduce((n, d) => n + d.tasks.length, 0)} erledigt</span></div>
        <div class="ins-days">${plan.days.map((d, i) => dayCard(d, i, week)).join('')}</div>
      </div>

      <p class="muted small ins-foot">So rechnen wir: Gemessen wird der Verlust an Gewinnchance je Zug (Stockfish), getrennt nach Situation. Die Vergleichsgruppe sind Stichproben von je ${bench.sample || 40} Partien aus ${fmtNum(bench.games)} analysierten Lichess-Partien (${esc(bench.source || 'Lichess-Datenbank')}), gleiche Zeitklasse, Wertung umgerechnet von chess.com. 50 % heißt: genau wie der Durchschnitt deiner Gruppe.</p>
    </div>`;
    wire(rep, plan, week);
  }

  function wire(rep, plan, week) {
    $$('#insTc .chip').forEach(b => b.onclick = () => { st.tc = b.dataset.tc; save(); render(); });
    $$('#insOff .chip').forEach(b => b.onclick = () => { st.offset = +b.dataset.o; save(); render(); });
    $$('.ins-cat').forEach(b => b.onclick = () => {
      st.sel = b.dataset.cat; save();
      $$('.ins-cat').forEach(x => x.classList.toggle('on', x === b));
      $('#insDetail').innerHTML = detail(rep, st.sel); wireDetail();
      $('#insDetail').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    wireDetail();
    $$('.ins-task input').forEach(c => c.onchange = () => { week.done[c.dataset.id] = c.checked; lsSet('insWeek', week); render(); });
    $$('.ins-task .go').forEach(b => b.onclick = () => {
      const t = plan.days[+b.dataset.d].tasks[+b.dataset.t];
      if (t.route === 'insights') { st.sel = t.detail || st.sel; save(); render(); $('#insDetail')?.scrollIntoView({ behavior: 'smooth' }); }
      else show(t.route);
    });
  }

  function wireDetail() {
    $$('#insDetail .ins-ex').forEach(b => b.onclick = () => {
      const g = data.games.get(b.dataset.id);
      if (g) api.openGame(g.pgn, g.meta, +b.dataset.i);
    });
    $$('#insDetail [data-route]').forEach(b => b.onclick = () => show(b.dataset.route));
  }

  function wireEmpty() {
    $$('.ins [data-route]').forEach(b => b.onclick = () => show(b.dataset.route));
  }

  function emptyState(n) {
    return `<div class="ins"><div class="thead"><div><h1>Insights</h1><p class="muted">Deine Stärken und Schwächen im Vergleich zu Spielern deiner Wertung.</p></div></div>
      <div class="card ins-empty">
        <div class="ins-empty-ic">${sym('chart')}</div>
        <h3>Noch ${n ? `nur ${n} analysierte Partie${n === 1 ? '' : 'n'}` : 'keine analysierten Partien'}</h3>
        <p class="muted">Für einen aussagekräftigen Vergleich brauchen wir mindestens ${MIN_GAMES} mit Stockfish analysierte Partien in einer Zeitklasse, besser 30 oder mehr. Lade deine chess.com-Partien in der Statistik und lass sie analysieren.</p>
        <div class="row"><button class="btn primary" data-route="stats">Partien analysieren</button><button class="btn ghost" data-route="start">Einzelne Partie laden</button></div>
        <div class="ins-preview">${CAT_ORDER.map(id => `<div><span>${sym(CATS[id].icon)}</span><b>${CATS[id].name}</b><span class="muted small">${CATS[id].text}</span></div>`).join('')}</div>
      </div></div>`;
  }

  return {
    open() { if (!data || Date.now() - (data.at || 0) > 60_000) { data = null; load().then(() => data && (data.at = Date.now())); } else render(); },
  };
}

// ---------- Bausteine ----------

function fmtNum(n) { return (n || 0).toLocaleString('de-DE'); }

function groupText(rep) {
  if (!rep.group) return 'Keine Vergleichsgruppe für deine Wertung gefunden.';
  const cc = rep.site === 'lichess' ? '' : ` (≈ chess.com ${rep.rating}${rep.offset ? ` + ${rep.offset}` : ''})`;
  return `Vergleich mit Lichess-Spielern um ${rep.group.band}–${rep.group.band + 99}${cc}${rep.offset ? ', also deinem Ziel' : ''}. Partien ${fmtDate(rep.from)} bis ${fmtDate(rep.to)}.`;
}

function colorOf(s) {
  if (s == null) return 'var(--ink3)';
  if (s >= 65) return 'var(--green)';
  if (s >= 40) return 'var(--accent)';
  return 'var(--bad)';
}

function ring(s) {
  const r = 34, c = 2 * Math.PI * r, v = s == null ? 0 : s / 100;
  return `<svg class="ins-ring" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--line2)" stroke-width="8"/>
    <circle cx="42" cy="42" r="${r}" fill="none" stroke="${colorOf(s)}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 42 42)"/>
    <text x="42" y="47" text-anchor="middle" font-size="20" font-weight="800" fill="var(--ink)">${pct(s)}</text></svg>`;
}

function radar(rep) {
  const W = 340, cx = W / 2, cy = 140, R = 98;
  const pt = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [cx + Math.cos(a) * R * v, cy + Math.sin(a) * R * v]; };
  const poly = vals => vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' ');
  const rings = [0.25, 0.5, 0.75, 1].map(f => `<polygon points="${poly(CAT_ORDER.map(() => f))}" fill="none" stroke="var(--line2)" stroke-width="${f === 0.5 ? 1.5 : 1}" ${f === 0.5 ? 'stroke-dasharray="4 3"' : ''}/>`).join('');
  const axes = CAT_ORDER.map((_, i) => { const [x, y] = pt(i, 1); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--line)"/>`; }).join('');
  const vals = CAT_ORDER.map(id => (rep.cats[id].score ?? 50) / 100);
  const labels = CAT_ORDER.map((id, i) => {
    const [x, y] = pt(i, 1.2);
    const s = rep.cats[id].score;
    return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="600" fill="var(--ink2)">${CATS[id].name}</text>
      <text x="${x.toFixed(1)}" y="${(y + 14).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${colorOf(s)}">${pct(s)}</text>`;
  }).join('');
  const dots = CAT_ORDER.map((id, i) => { const [x, y] = pt(i, vals[i]); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${colorOf(rep.cats[id].score)}"/>`; }).join('');
  return `<svg viewBox="0 0 ${W} 290" role="img" aria-label="Deine sechs Kategorien im Vergleich, die gestrichelte Linie ist der Durchschnitt deiner Gruppe">
    ${rings}${axes}<polygon points="${poly(vals)}" fill="#f2b53a2e" stroke="var(--accent)" stroke-width="2"/>${dots}${labels}</svg>`;
}

function trendTag(rep, id) {
  const t = rep.trend?.[id];
  if (t == null || Math.abs(t) < 5) return '';
  return `<span class="ins-trend ${t > 0 ? 'up' : 'down'}" title="Neuere gegen ältere Hälfte deiner Partien">${t > 0 ? '▲' : '▼'} ${Math.abs(Math.round(t))}</span>`;
}

function catCard(rep, id, on) {
  const c = rep.cats[id], s = c.score, lv = levelOf(s);
  const main = CATS[id].metrics.map(k => [k, rep.metrics[k]]).find(([, m]) => m.v != null) || [CATS[id].metrics[0], rep.metrics[CATS[id].metrics[0]]];
  const ml = metricLine(main[0], main[1]);
  return `<button class="card ins-cat${on ? ' on' : ''}" data-cat="${id}">
    <div class="ins-cat-top"><span class="ins-ic">${sym(CATS[id].icon)}</span><span class="ins-cname">${CATS[id].name}</span>${trendTag(rep, id)}</div>
    <div class="ins-score" style="color:${colorOf(s)}">${s == null ? '–' : `${pct(s)}<small> %</small>`}</div>
    <div class="ins-lv">${s == null ? 'Zu wenig Daten' : LEVEL_TEXT[lv]}</div>
    <div class="ins-bar"><i style="width:${s ?? 0}%;background:${colorOf(s)}"></i><b></b></div>
    <div class="ins-main small"><span>${esc(ml.name)}</span><span><b>${ml.you}</b> <span class="muted">· Gruppe ${ml.peer}</span></span></div>
  </button>`;
}

const ADVICE = {
  open: 'Lerne die Linien, die du wirklich spielst, statt neuer Systeme. Ziel nach Zug 12: ausgeglichen oder besser stehen und keine Zeit verloren haben.',
  tac: 'Vor jedem Zug drei Fragen: Was droht der Gegner? Welche Figur hängt? Gibt es Schach, Schlagen, Drohung für mich? Nach einem Gegnerfehler extra Zeit nehmen.',
  end: 'König aktivieren, Freibauern schieben, Opposition und Turmendspiele kennen. Im Endspiel zählt Genauigkeit mehr als Tempo.',
  conv: 'Im Vorteil: Figuren tauschen, Gegenspiel verhindern, keine unnötigen Risiken. Erst die Drohungen des Gegners prüfen, dann den eigenen Plan.',
  def: 'In schlechten Stellungen nicht aufgeben: Komplikationen suchen, Figuren aktivieren, auf Remis-Festungen und Dauerschach achten.',
  time: 'Eröffnung zügig, Zeit für die kritischen Momente aufheben. Faustregel: nach Zug 20 noch mindestens die Hälfte der Zeit.',
};

function detail(rep, id) {
  const cat = CATS[id];
  const ex = rep.examples[id] || [];
  const rows = cat.metrics.map(k => {
    const m = rep.metrics[k], l = metricLine(k, m), def = METRICS[k];
    const s = m.score;
    return `<tr><td>${esc(l.name)}${def.better === 'low' ? ' <span class="muted small">(weniger ist besser)</span>' : ''}</td>
      <td class="num"><b>${l.you}</b>${!m.enough && m.v != null ? ' <span class="muted small" title="Noch zu wenige Fälle für einen fairen Vergleich">(${m.n})</span>' : ''}</td>
      <td class="num">${l.peer}</td><td class="num">${l.target ?? '–'}</td>
      <td class="num" style="color:${colorOf(s)}">${s == null ? '–' : `${pct(s)} %`}</td></tr>`;
  }).join('');
  const route = { tac: ['path', 'Taktik üben'], open: ['openings', 'Eröffnungen üben'], end: ['train', 'Eigene Fehler üben'], conv: ['train', 'Eigene Fehler üben'], def: ['train', 'Eigene Fehler üben'], time: ['train', 'Eigene Fehler üben'] }[id];
  const special = { tac: 'puzzles', end: 'lessons', conv: 'trainers', def: 'trainers', open: 'repertoire' }[id];
  const r = special && ROUTES.some(x => x.id === special) ? [special, ROUTES.find(x => x.id === special).title] : route;
  return `<div class="ins-dhead"><div><h3>${sym(cat.icon)} ${cat.name}</h3><p class="muted small">${cat.text}</p></div>
      <button class="btn primary sm" data-route="${r[0]}">${esc(r[1])}</button></div>
    <table class="otable stack ins-table"><thead><tr><th>Kennzahl</th><th>Du</th><th>Gruppe (Mitte)</th><th>Ziel +200</th><th>Besser als</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="ins-advice">${sym('bulb')} ${ADVICE[id]}</p>
    <h4>Aus deinen Partien</h4>
    ${ex.length ? `<div class="ins-exs">${ex.map(e => `<button class="ins-ex${e.good ? ' good' : ''}" data-id="${esc(e.id)}" data-i="${e.i}">
      <span class="ins-exw">${esc(e.what)}</span>
      <span class="muted small">${e.san ? `${Math.floor(e.i / 2) + 1}${e.i % 2 ? '…' : '.'} ${esc(e.san)} · ` : ''}gegen ${esc(e.opp || '?')}${e.date ? ` · ${fmtDate(e.date)}` : ''}</span>
      <span class="ins-exgo">Ansehen →</span></button>`).join('')}</div>` : '<p class="muted small">Keine auffälligen Stellen in diesem Bereich. Gut so.</p>'}`;
}

function dayCard(d, i, week) {
  const today = (new Date().getDay() + 6) % 7 === i;
  return `<div class="ins-day${today ? ' today' : ''}"><div class="ins-dname">${d.name}${today ? ' <span class="ins-pill">Heute</span>' : ''}</div>
    <div class="muted small">${d.cat ? catName(d.cat) : 'Mischung'}</div>
    ${d.tasks.map((t, k) => `<div class="ins-task${week.done[`${i}-${k}`] ? ' done' : ''}">
      <label><input type="checkbox" data-id="${i}-${k}" ${week.done[`${i}-${k}`] ? 'checked' : ''}><span><b>${esc(t.title)}</b> <span class="muted small">${t.min} Min</span><br><span class="muted small">${esc(t.text)}</span></span></label>
      <button class="btn ghost sm go" data-d="${i}" data-t="${k}">Los</button></div>`).join('')}</div>`;
}
