// Spielerprofil-Seite: alles über einen chess.com-Spieler auf einen Blick.
import { loadProfile, cachedProfile, profileUser, trainingFocus, TC_NAMES, HOW_NAMES, PHASE_NAMES } from './index.js';
import { countryOf } from '../chesscom.js';
import { $, $$, esc, flag, fig } from '../ui.js';
import { lsGet, lsSet } from '../store.js';

const RANGES = [[3, '3 Monate'], [12, '12 Monate'], [36, '3 Jahre'], [Infinity, 'Alle']];
const pc = v => (v == null ? '–' : Math.round(v * 100) + ' %');
const n0 = v => (v == null ? '–' : Math.round(v).toLocaleString('de-DE'));
const signed = v => (v == null ? '' : v === 0 ? '±0' : (v > 0 ? '+' : '−') + Math.abs(v));
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

export function initProfile(api = {}) {
  const root = $('#profileView');
  const st = { user: profileUser(), months: lsGet('profileMonths', 12), p: null, loading: false, err: '', prog: [0, 0], tab: 'white' };
  if (st.months === null) st.months = Infinity; // JSON speichert Infinity als null

  async function refresh() {
    if (!st.user || st.loading) return;
    st.loading = true; st.err = ''; st.prog = [0, 0];
    render();
    try {
      st.p = await loadProfile(st.user, {
        months: st.months, openings: api.openings?.(),
        onProgress: (d, a) => { st.prog = [d, a]; progress(); },
      });
    } catch (e) {
      st.err = e.status === 404 || e.message === 'Nicht gefunden' ? `Den Spieler „${st.user}“ gibt es auf chess.com nicht.` : e.message;
    }
    st.loading = false;
    render();
  }

  function progress() {
    const f = $('#pfProgFill'), t = $('#pfProgText');
    const [d, a] = st.prog;
    if (f) f.style.width = (a ? (d / a) * 100 : 5) + '%';
    if (t) t.textContent = a ? `Monat ${d} von ${a} geladen …` : 'Verbinde mit chess.com …';
  }

  function head() {
    return `<div class="shead pfhead">
      <div><h1>Spielerprofil</h1><p class="muted">Dein Schach auf einen Blick: Wertungen, Eröffnungen, Stärken, Schwächen und woran du als Nächstes arbeiten solltest. Aus deinen chess.com-Partien.</p></div>
      <form class="sform card" id="pfForm">
        <input id="pfUser" placeholder="chess.com-Benutzername" value="${esc(st.user)}" autocomplete="off" autocapitalize="off" spellcheck="false" required>
        <div class="chips" id="pfRange">${RANGES.map(([k, l]) => `<button type="button" class="chip${st.months === k ? ' on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
        <button class="btn primary" type="submit" ${st.loading ? 'disabled' : ''}>${st.p && st.p.user.toLowerCase() === st.user.toLowerCase() ? 'Aktualisieren' : 'Profil erstellen'}</button>
      </form>
    </div>`;
  }

  function render() {
    let body;
    if (st.loading) body = `<div class="card"><div class="progress"><div class="pbar"><i id="pfProgFill"></i></div><span id="pfProgText"></span></div></div>${st.p ? content(st.p) : ''}`;
    else if (st.err) body = `<p class="error pad">${esc(st.err)}</p>${st.p ? content(st.p) : ''}`;
    else if (!st.p) body = `<div class="card tempty"><h3>Noch kein Profil</h3><p class="muted">Gib deinen chess.com-Namen ein. Afterchess lädt deine Partien (nur öffentliche Daten), rechnet dein Profil im Browser und merkt es sich.</p></div>`;
    else body = content(st.p);
    root.innerHTML = head() + body;
    wire();
    if (st.loading) progress();
  }

  function wire() {
    $('#pfForm').onsubmit = e => { e.preventDefault(); st.user = $('#pfUser').value.trim(); refresh(); };
    $$('#pfRange .chip').forEach(b => b.onclick = () => {
      st.months = b.dataset.k === 'Infinity' ? Infinity : +b.dataset.k; lsSet('profileMonths', Number.isFinite(st.months) ? st.months : null);
      if (st.user) refresh(); else render();
    });
    $$('.pftab').forEach(b => b.onclick = () => { st.tab = b.dataset.t; render(); });
    $$('.pfopen').forEach(b => b.onclick = () => b.closest('.pfop').classList.toggle('open'));
    $$('[data-focus]').forEach(b => b.onclick = () => {
      const f = st.focus[+b.dataset.focus];
      document.dispatchEvent(new CustomEvent('afterchess:train', { detail: f }));
      api.train?.(f);
    });
    $$('#profileView [data-tc]').forEach(b => b.onclick = () => drawRating(b.dataset.tc));
    const first = st.p && (st.p.mainTc && st.p.ratings[st.p.mainTc] ? st.p.mainTc : Object.keys(st.p.ratings)[0]);
    if (first) drawRating(first);
  }

  // ---------- Inhalte ----------
  function content(p) {
    st.focus = trainingFocus(p, 6);
    const a = p.account || {};
    const since = p.range.from ? new Date(p.range.from * 1000).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }) : null;
    return `
      <div class="card pfid">
        <div class="sav">${esc((a.username || p.user || '?')[0].toUpperCase())}<img src="/api/avatar/${encodeURIComponent((a.username || p.user).toLowerCase())}?v=2" alt="" onerror="this.remove()"></div>
        <div><div class="sname">${a.title ? `<span class="title">${esc(a.title)}</span>` : ''}${esc(a.username || p.user)}${flag(countryOf(a))}</div>
          <div class="muted small">${a.name ? esc(a.name) + ' · ' : ''}${p.range.games} Partien${since ? ' seit ' + since : ''}${a.joined ? ' · dabei seit ' + new Date(a.joined * 1000).getFullYear() : ''}</div>
          <div class="muted small">Stand: ${new Date(p.generatedAt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</div></div>
        <div class="pfstreak">${streak(p)}</div>
      </div>
      ${ratingCards(p)}
      ${p.range.games ? `
      <div class="sgrid pfkpis">
        ${kpi('Bilanz', `${p.overall.w}<small> S</small> ${p.overall.d}<small> R</small> ${p.overall.l}<small> N</small>`, wdl(p.overall))}
        ${kpi('Punkte', pc(p.overall.score), `<span class="muted small">Leistung ${n0(p.overall.perf)}</span>`)}
        ${kpi('Genauigkeit', p.accuracy.avg != null ? p.accuracy.avg.toLocaleString('de-DE') : '–', `<span class="muted small">${p.accuracy.games ? `chess.com-Analyse, ${p.accuracy.games} Partien` : 'keine chess.com-Analysen'}</span>`)}
        ${kpi('Letzte 30 Tage', pc(p.trends.last30.score), `<span class="muted small">${p.trends.last30.games} Partien${p.trends.before.games ? ` · davor ${pc(p.trends.before.score)}` : ''}</span>`)}
      </div>
      ${focusCard()}
      <div class="sgrid2">${swCard('Stärken', p.strengths, 'up')}${swCard('Schwächen', p.weaknesses, 'down')}</div>
      ${openingsCard(p)}
      <div class="sgrid2">${mistakesCard(p)}${resultsCard(p)}</div>
      <div class="sgrid2">${timeCard(p)}${opponentsCard(p)}</div>
      ${scheduleCard(p)}
      ${monthlyCard(p)}` : '<p class="muted pad">Im gewählten Zeitraum gibt es keine Partien.</p>'}`;
  }

  const kpi = (label, val, extra = '') => `<div class="card kpi"><span class="klabel">${label}</span><span class="kval">${val}</span>${extra}</div>`;
  const wdl = t => (t.games ? `<div class="wdl"><i class="w" style="width:${(t.w / t.games) * 100}%"></i><i class="d" style="width:${(t.d / t.games) * 100}%"></i><i class="l" style="width:${(t.l / t.games) * 100}%"></i></div>` : '');

  function streak(p) {
    const s = p.trends.streaks;
    if (!s.current) return '';
    const word = { win: 'Siege', loss: 'Niederlagen', draw: 'Remis' }[s.current.type];
    return `<span class="pfbadge ${s.current.type}">${s.current.len} ${s.current.len === 1 ? { win: 'Sieg', loss: 'Niederlage', draw: 'Remis' }[s.current.type] : word} in Folge</span>
      <span class="muted small">Längste Siegesserie: ${s.longestWin}</span>`;
  }

  function ratingCards(p) {
    const tcs = Object.keys(p.ratings);
    if (!tcs.length) return '';
    return `<div class="pfratings">${tcs.map(tc => {
      const r = p.ratings[tc];
      const ch = r.change30;
      return `<button class="card pfrating${tc === p.mainTc ? ' main' : ''}" data-tc="${tc}">
        <span class="klabel">${TC_NAMES[tc] || tc}</span>
        <span class="kval">${n0(r.current)}${ch != null ? ` <span class="dl ${ch > 0 ? 'up' : ch < 0 ? 'down' : ''}">${signed(ch)}</span>` : ''}</span>
        <span class="muted small">Bestwert ${n0(r.best)}${r.record ? ` · ${r.record.w + r.record.l + r.record.d} Partien insgesamt` : ''}</span>
        ${spark(r.history)}</button>`;
    }).join('')}
      ${p.puzzles?.highest ? `<div class="card pfrating"><span class="klabel">Taktik</span><span class="kval">${n0(p.puzzles.highest)}</span><span class="muted small">Höchstwert${p.puzzleRush ? ` · Puzzle Rush ${p.puzzleRush}` : ''}</span></div>` : ''}
    </div>
    <div class="card chartcard"><div class="chead"><h3 id="pfRatingTitle">Wertungsverlauf</h3></div><div class="chartbox"><svg id="pfRatingSvg"></svg></div></div>`;
  }

  function spark(h) {
    if (!h || h.length < 2) return '';
    const W = 120, H = 28, v = h.map(x => x[1]), lo = Math.min(...v), hi = Math.max(...v), s = Math.max(1, hi - lo);
    const d = v.map((y, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * W).toFixed(1)} ${(H - 2 - ((y - lo) / s) * (H - 4)).toFixed(1)}`).join(' ');
    return `<svg class="pfspark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="${d}"/></svg>`;
  }

  function drawRating(tc) {
    const svg = $('#pfRatingSvg'); if (!svg || !st.p?.ratings[tc]) return;
    $$('#profileView .pfrating[data-tc]').forEach(b => b.classList.toggle('on', b.dataset.tc === tc));
    $('#pfRatingTitle').textContent = `Wertungsverlauf ${TC_NAMES[tc] || tc}`;
    const h = st.p.ratings[tc].history;
    const draw = () => {
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!W) return;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      if (h.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" class="tick" text-anchor="middle">Zu wenige gewertete Partien</text>`; return; }
      const v = h.map(x => x[1]); let lo = Math.min(...v), hi = Math.max(...v); const pad = Math.max(20, (hi - lo) * 0.1); lo -= pad; hi += pad;
      const t0 = h[0][0], t1 = h.at(-1)[0], L = 44, R = 10, T = 10, B = 22;
      const x = t => L + ((t - t0) / Math.max(1, t1 - t0)) * (W - L - R), y = r => T + (1 - (r - lo) / (hi - lo)) * (H - T - B);
      const step = niceStep((hi - lo) / 4), ticks = [];
      for (let k = Math.ceil(lo / step) * step; k <= hi; k += step) ticks.push(k);
      const d = h.map(([t, r], i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)} ${y(r).toFixed(1)}`).join(' ');
      const fmt = t => new Date(t * 1000).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
      svg.innerHTML = ticks.map(k => `<line x1="${L}" x2="${W - R}" y1="${y(k)}" y2="${y(k)}" class="grid"/><text x="${L - 8}" y="${y(k) + 4}" class="tick" text-anchor="end">${k}</text>`).join('')
        + `<path d="${d} L${x(t1)} ${H - B} L${x(t0)} ${H - B}Z" class="pfarea"/><path d="${d}" class="rline"/>`
        + `<text x="${L}" y="${H - 4}" class="tick">${fmt(t0)}</text><text x="${W - R}" y="${H - 4}" class="tick" text-anchor="end">${fmt(t1)}</text>`;
    };
    st.ro?.disconnect(); st.ro = new ResizeObserver(draw); st.ro.observe(svg);
  }
  const niceStep = r => { const p = 10 ** Math.floor(Math.log10(Math.max(r, 1))); const m = r / p; return (m < 1.5 ? 1 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10) * p; };

  function focusCard() {
    if (!st.focus.length) return '';
    const what = f => ({ motif: 'Aufgaben üben', opening: 'Eröffnung wiederholen', phase: 'Aufgaben üben' }[f.kind]);
    return `<div class="card pffocus"><h3>Woran du arbeiten solltest</h3>
      <ol>${st.focus.map((f, i) => `<li><div><b>${esc(f.title)}</b><span class="muted small">${esc(f.text)}</span>
        ${f.kind === 'opening' && f.line?.length ? `<span class="pfline">${lineHtml(f.line)}</span>` : ''}</div>
        ${what(f) ? `<button class="btn ghost sm" data-focus="${i}">${what(f)}</button>` : ''}</li>`).join('')}</ol></div>`;
  }

  const lineHtml = line => line.map((s, i) => `${i % 2 === 0 ? `<span class="muted">${i / 2 + 1}.</span>` : ''}${fig(s)}`).join(' ');

  function swCard(title, list, cls) {
    return `<div class="card pfsw ${cls}"><h3>${title}</h3>${list.length
      ? `<ul>${list.map(x => `<li><b>${esc(x.title)}</b><span class="muted small">${esc(x.text)}</span></li>`).join('')}</ul>`
      : `<p class="muted">${cls === 'up' ? 'Noch nichts Eindeutiges. Mit mehr Partien wird das Bild klarer.' : 'Keine deutliche Schwäche gefunden.'}</p>`}</div>`;
  }

  function openingsCard(p) {
    const list = p.openings[st.tab] || [];
    const base = p.byColor[st.tab];
    return `<div class="card"><div class="chead"><h3>Eröffnungsrepertoire</h3>
      <div class="chips">${['white', 'black'].map(c => `<button class="chip pftab${st.tab === c ? ' on' : ''}" data-t="${c}">Mit ${c === 'white' ? 'Weiß' : 'Schwarz'} · ${p.byColor[c].games}</button>`).join('')}</div></div>
      <p class="muted small">Mit ${st.tab === 'white' ? 'Weiß' : 'Schwarz'}: ${pc(base.score)} Punkte. Grün = besser als dein Schnitt, rot = schlechter. Klick zeigt Varianten und deine Hauptlinie.</p>
      <div class="pfops">${list.slice(0, 12).map(o => {
        const d = o.score - (base.score ?? 0.5), cls = o.games >= 5 ? (d >= 0.08 ? 'good' : d <= -0.08 ? 'bad' : '') : '';
        return `<div class="pfop ${cls}"><button class="pfopen"><span class="pfname">${esc(o.family)}</span><span class="num">${o.games}</span>
          <span class="wdl small">${wdl(o).replace(/^<div class="wdl">|<\/div>$/g, '')}</span><span class="num pfsc">${pc(o.score)}</span><span class="num muted">${n0(o.perf)}</span></button>
          <div class="pfvars">${o.line?.length ? `<div class="pfline">${lineHtml(o.line)}</div>` : ''}
            <table class="otable"><thead><tr><th>Variante</th><th>Partien</th><th>Punkte</th><th>Leistung</th></tr></thead><tbody>
            ${o.variations.map(v => `<tr><td>${esc(v.name)}</td><td class="num">${v.games}</td><td class="num">${pc(v.score)}</td><td class="num">${n0(v.perf)}</td></tr>`).join('')}</tbody></table>
            <p class="muted small">Ø Gegner ${n0(o.avgOpp)}${o.acc != null ? ` · Ø Genauigkeit ${o.acc}` : ''} · zuletzt ${new Date(o.last * 1000).toLocaleDateString('de-DE')}</p></div></div>`;
      }).join('') || '<p class="muted">Keine Partien mit dieser Farbe.</p>'}</div>
      <p class="muted small">Spalten: Eröffnung, Partien, Bilanz, Punkte, Leistung (Elo).</p></div>`;
  }

  function bars(rows) {
    const max = Math.max(1, ...rows.map(r => r[1]));
    return `<div class="dist pfbars">${rows.map(([name, v, label]) => `<div class="drow"><span class="dname">${esc(name)}</span><span class="dbar"><i style="width:${(v / max) * 100}%"></i></span><span class="dval">${label ?? v}</span></div>`).join('')}</div>`;
  }

  function mistakesCard(p) {
    const m = p.mistakes;
    if (!m.games) return `<div class="card"><h3>Deine typischen Fehler</h3><p class="muted">Erscheint, sobald Partien mit Stockfish analysiert sind (Einrichtung oder Statistik → „Partien analysieren“).</p></div>`;
    return `<div class="card"><h3>Deine typischen Fehler</h3>
      <p class="muted small">Aus ${m.games} mit Stockfish analysierten Partien: ${m.perGame.toLocaleString('de-DE')} Fehler je Partie, davon ${m.blundersPerGame.toLocaleString('de-DE')} grobe.${m.trend ? ` Trend: ${m.trend.before.toLocaleString('de-DE')} → ${m.trend.after.toLocaleString('de-DE')} je Partie.` : ''}</p>
      ${bars(m.motifs.slice(0, 7).map(x => [x.name, x.count]))}
      <h3 class="mt">Wann</h3>
      ${bars(Object.entries(m.phases).map(([k, v]) => [PHASE_NAMES[k], v, pc(m.total ? v / m.total : 0)]))}</div>`;
  }

  function resultsCard(p) {
    const t = p.terminations, sum = o => Object.values(o).reduce((a, b) => a + b, 0);
    const rows = (o, k) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([h, v]) => [HOW_NAMES[h] || h, v, `${v} · ${pc(v / sum(o))}`]);
    const L = p.length;
    return `<div class="card"><h3>So enden deine Partien</h3>
      ${sum(t.win) ? `<p class="muted small">Siege (${sum(t.win)})</p>${bars(rows(t.win))}` : ''}
      ${sum(t.loss) ? `<p class="muted small">Niederlagen (${sum(t.loss)})</p>${bars(rows(t.loss))}` : ''}
      <h3 class="mt">Nach Partielänge</h3>
      ${[['Bis 25 Züge', L.short], ['26–50 Züge', L.medium], ['Über 50 Züge', L.long]].map(([n, x]) => `<div class="crow2"><span>${n}</span><span>${x.games}</span>${x.games ? `<span class="wdl small">${wdl(x).replace(/^<div class="wdl">|<\/div>$/g, '')}</span>` : '<span></span>'}<span class="num">${pc(x.score)}</span></div>`).join('')}
      <p class="muted small">Ø ${L.avgMoves?.toLocaleString('de-DE') ?? '–'} Züge je Partie.</p></div>`;
  }

  function timeCard(p) {
    const t = p.time;
    return `<div class="card"><h3>Umgang mit der Uhr</h3>
      <div class="pfmini">
        <div><span class="kval">${pc(t.lowRate)}</span><span class="muted small">der Partien mit Zeitnot (unter 10 %)</span></div>
        <div><span class="kval">${pc(t.lowScore)}</span><span class="muted small">Punkte in diesen Partien</span></div>
        <div><span class="kval">${t.lostOnTime}</span><span class="muted small">Niederlagen auf Zeit (${pc(t.lostOnTimeShare)})</span></div>
        <div><span class="kval">${t.wonOnTime}</span><span class="muted small">Siege auf Zeit</span></div>
      </div>
      ${Object.keys(t.byTc).length ? `<table class="otable"><thead><tr><th>Modus</th><th>Ø Sek. je Zug</th><th>Zeitnot</th></tr></thead><tbody>${Object.entries(t.byTc).map(([tc, x]) => `<tr><td>${TC_NAMES[tc] || tc}</td><td class="num">${x.avgPerMove?.toLocaleString('de-DE') ?? '–'}</td><td class="num">${pc(x.lowRate)}</td></tr>`).join('')}</tbody></table>` : ''}</div>`;
  }

  function opponentsCard(p) {
    const o = p.opponents;
    const row = (n, x) => `<div class="crow2"><span>${n}</span><span>${x.games}</span>${x.games ? `<span class="wdl small">${wdl(x).replace(/^<div class="wdl">|<\/div>$/g, '')}</span>` : '<span></span>'}<span class="num">${pc(x.score)}</span></div>`;
    const s = p.schedule;
    return `<div class="card"><h3>Gegen wen</h3>
      ${row('Stärkere (+100)', o.stronger)}${row('Gleich stark', o.similar)}${row('Schwächere (−100)', o.weaker)}
      <h3 class="mt">Mit Weiß / Schwarz</h3>${row('Weiß', p.byColor.white)}${row('Schwarz', p.byColor.black)}
      <h3 class="mt">Kopf</h3>
      ${row('Nach einem Sieg', s.afterWin)}${row('Nach einer Niederlage', s.afterLoss)}${row('Ab der 6. Partie am Stück', s.longSession)}</div>`;
  }

  function scheduleCard(p) {
    const s = p.schedule, maxG = Math.max(1, ...s.byHour.map(h => h.games));
    const color = sc => (sc == null ? 'transparent' : `hsl(${Math.round(sc * 110)} 55% 45%)`);
    return `<div class="card"><h3>Wann du am besten spielst</h3>
      <div class="pfhours">${s.byHour.map((h, i) => `<div title="${i} Uhr: ${h.games} Partien, ${pc(h.score)}"><i style="height:${(h.games / maxG) * 100}%;background:${color(h.score)}"></i><span>${i % 3 === 0 ? i : ''}</span></div>`).join('')}</div>
      <p class="muted small">Balkenhöhe = Anzahl Partien, Farbe = Punkte (rot schlecht, grün gut). Uhrzeit wie auf diesem Gerät.</p>
      <div class="pfdays">${s.byWeekday.map((d, i) => `<div><b>${DAYS[i]}</b><span class="num">${pc(d.score)}</span><span class="muted small">${d.games}</span></div>`).join('')}</div></div>`;
  }

  function monthlyCard(p) {
    const M = p.trends.monthly.slice(-24);
    if (M.length < 2) return '';
    const maxG = Math.max(...M.map(m => m.games));
    return `<div class="card"><h3>Monat für Monat</h3>
      <div class="pfmonths">${M.map(m => `<div title="${m.month}: ${m.games} Partien, ${pc(m.score)}${m.acc ? ', Genauigkeit ' + m.acc : ''}">
        <span class="num small">${pc(m.score)}</span><i style="height:${Math.max(4, (m.games / maxG) * 100)}%;background:hsl(${Math.round((m.score ?? 0.5) * 110)} 55% 45%)"></i>
        <span class="muted small">${m.month.slice(5)}/${m.month.slice(2, 4)}</span></div>`).join('')}</div>
      <p class="muted small">Balkenhöhe = Anzahl Partien, Zahl = Punkte im Monat.</p></div>`;
  }

  let opened = false;
  return {
    async open() {
      if (!opened) {
        opened = true;
        st.user = st.user || profileUser();
        st.p = await cachedProfile(st.user);
        render();
        // Älter als 6 Stunden? Im Hintergrund auffrischen.
        if (st.user && (!st.p || Date.now() - st.p.generatedAt > 6 * 3600e3)) refresh();
        return;
      }
      render();
    },
    refresh,
    get profile() { return st.p; },
  };
}
