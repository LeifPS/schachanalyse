// Ansicht „Konten & Massenanalyse“: Konten verbinden (chess.com, Lichess, mehrere),
// Partien laden, bis zu 1000 Partien im Hintergrund analysieren, Auswertung.
import { esc, $, timeAgo } from '../ui.js';
import { lsGet, lsSet, idbList } from '../store.js';
import { accounts, addAccount, removeAccount, syncAccount, updateAccount, allRecords, accKey, SITES } from './library.js';
import { selectGames, accountKeyOf, DEPTHS, MAX_GAMES, eta, fmtDuration } from './queue.js';
import { startBulk, pauseBulk, resumeBulk, stopBulk, clearBulk, bulkState, analyzedIds } from './runner.js';
import { summarize, siteOfId } from './summary.js';
import { gameIdFromUrl, fetchGame, normalizeLichess, SPEED_NAMES } from './lichess.js';

const COUNTS = [50, 100, 250, 500, 1000];
const TCS = [['bullet', 'Bullet'], ['blitz', 'Blitz'], ['rapid', 'Schnell'], ['daily', 'Täglich']];
const TC_NAME = Object.fromEntries(TCS);
const pct = v => Math.round(v * 100) + ' %';

export function createView(root, api) {
  const st = {
    site: lsGet('srcSite', 'lichess'), adding: false, addErr: '',
    sync: {}, // accKey → { busy, msg, err }
    n: lsGet('bulkN', 250), tcs: new Set(lsGet('bulkTcs', [])), rated: lsGet('bulkRated', true), depth: lsGet('bulkDepth', 12),
    skip: new Set(lsGet('bulkSkip', [])), // abgewählte Konten
    records: [], done: new Set(), summary: null, entries: [], linkErr: '', loaded: false,
  };

  async function reload() {
    st.records = await allRecords();
    api.setRecords(st.records);
    st.done = await analyzedIds();
    const entries = (await idbList('tags|')).map(([, v]) => v);
    const map = new Map(st.records.map(r => [r.id, r]));
    st.entries = entries;
    st.summary = summarize(entries, map);
    st.loaded = true;
    render();
  }

  function selection() {
    const accs = new Set(accounts().map(accKey).filter(k => !st.skip.has(k)));
    return selectGames(st.records.map(r => ({ ...r })), { max: st.n, accounts: accs, tcs: st.tcs, ratedOnly: st.rated, done: st.done });
  }

  // ---------- Darstellung ----------
  function render() {
    const accs = accounts();
    const q = bulkState();
    root.innerHTML = `
      <div class="shead">
        <div><h1>Konten &amp; Massenanalyse</h1>
          <p class="muted">Verbinde chess.com und Lichess (auch mehrere Konten). Afterchess lädt deine Partien und analysiert bis zu ${MAX_GAMES} davon im Hintergrund mit Stockfish. Daraus lernen Training, Profil und Tagesplan.</p></div>
        <form class="card sform" id="srcAdd">
          <div class="chips" id="srcSite">${Object.entries(SITES).map(([k, n]) => `<button type="button" class="chip${st.site === k ? ' on' : ''}" data-k="${k}">${n}</button>`).join('')}</div>
          <div class="row tight"><input id="srcUser" placeholder="${st.site === 'lichess' ? 'Lichess' : 'chess.com'}-Benutzername" autocomplete="off" autocapitalize="off" spellcheck="false" required>
          <button class="btn primary" type="submit" ${st.adding ? 'disabled' : ''}>${st.adding ? 'Prüfe …' : 'Konto verbinden'}</button></div>
          <p class="error" id="srcErr">${esc(st.addErr)}</p>
        </form>
      </div>

      <div class="card"><h3>Deine Konten</h3>
        ${accs.length ? `<div class="src-accs">${accs.map(accRow).join('')}</div>` : '<p class="muted">Noch kein Konto verbunden.</p>'}
      </div>

      ${bulkCard(q)}

      <div class="sgrid2">
        <div class="card"><h3>Automatisch</h3>
          <label class="src-tog"><input type="checkbox" id="srcAutoSync" ${lsGet('srcAutoSync', true) ? 'checked' : ''}> Beim Öffnen neue Partien holen</label>
          <label class="src-tog"><input type="checkbox" id="srcAutoAnalyze" ${lsGet('srcAutoAnalyze', true) ? 'checked' : ''}> Neue Partien gleich im Hintergrund analysieren</label>
          <label class="src-tog"><input type="checkbox" id="srcWake" ${lsGet('bulkWake', true) ? 'checked' : ''}> Bildschirm wach halten, solange die Analyse läuft</label>
          <label class="src-tog"><input type="checkbox" id="srcNotify" ${lsGet('bulkNotify', false) ? 'checked' : ''}> Benachrichtigen, wenn die Analyse fertig ist</label>
          <p class="muted small">Alles läuft in deinem Browser. Partien und Analysen bleiben auf diesem Gerät, mit Konto werden Fehler und Training abgeglichen.</p>
        </div>
        <div class="card"><h3>Einzelne Lichess-Partie</h3>
          <form class="row tight" id="srcLink"><input id="srcLinkIn" placeholder="lichess.org/abcd1234 oder Partie-ID" autocomplete="off" spellcheck="false" required><button class="btn ghost" type="submit">Analysieren</button></form>
          <p class="error">${esc(st.linkErr)}</p>
          <p class="muted small">Öffnet die Partie direkt in der Analyse, wie beim chess.com-Import.</p>
        </div>
      </div>

      ${summaryCard()}`;
    wire();
  }

  function accRow(a) {
    const k = accKey(a), s = st.sync[k] || {};
    const info = a.info || {};
    const perfs = a.site === 'lichess' && info.perfs ? Object.entries(info.perfs).map(([p, v]) => `<span><b>${v.rating}${v.prov ? '?' : ''}</b><i>${esc(SPEED_NAMES[p] || p)}</i></span>`).join('') : '';
    const n = st.records.filter(r => accountKeyOf(r) === k).length;
    const done = st.records.filter(r => accountKeyOf(r) === k && st.done.has(r.id)).length;
    return `<div class="src-acc" data-k="${esc(k)}">
      <span class="src-site ${a.site}">${a.site === 'lichess' ? 'Li' : 'cc'}</span>
      <div class="src-who"><b>${info.title ? `<span class="title">${esc(info.title)}</span>` : ''}${esc(a.user)}</b>
        <span class="muted small">${SITES[a.site]}${a.main ? ' · Hauptkonto' : ''} · ${n} Partien geladen${n ? `, ${done} analysiert` : ''}${a.lastSync ? ` · aktualisiert ${timeAgo(a.lastSync)}` : ''}</span>
        ${s.busy || s.msg || s.err ? `<span class="small ${s.err ? 'error' : 'muted'}">${esc(s.err || s.msg)}</span>` : ''}</div>
      ${perfs ? `<div class="sratings src-perfs">${perfs}</div>` : '<div></div>'}
      <div class="src-btns">
        <label class="src-mini" title="Im Spielerprofil mitzählen"><input type="checkbox" data-act="profile" ${a.includeInProfile !== false ? 'checked' : ''}> Profil</label>
        <button class="btn ghost sm" data-act="sync" ${s.busy ? 'disabled' : ''}>${s.busy ? 'Lädt …' : n ? 'Aktualisieren' : 'Partien laden'}</button>
        ${a.main ? '' : '<button class="btn ghost sm" data-act="del" aria-label="Konto entfernen">Entfernen</button>'}
      </div></div>`;
  }

  function bulkCard(q) {
    const active = q && ['running', 'waiting', 'paused'].includes(q.status);
    if (active) {
      const pos = q.pos, total = q.ids.length;
      const left = eta(q);
      const label = q.status === 'waiting' ? 'Pausiert, solange du eine Partie analysierst oder ansiehst' : q.status === 'paused' ? 'Angehalten' : `Partie ${Math.min(pos + 1, total)} von ${total}`;
      return `<div class="card src-bulk"><h3>Massenanalyse läuft</h3>
        <div class="progress src-prog"><div class="pbar"><i id="srcFill" style="width:${(pos / Math.max(1, total) * 100).toFixed(1)}%"></i></div>
          <span id="srcProgText">${esc(label)} · ${q.done.length} fertig${q.failed.length ? `, ${q.failed.length} übersprungen` : ''}${left ? ` · noch ca. ${fmtDuration(left)}` : ''}</span></div>
        <div class="row">
          ${q.status === 'paused' ? '<button class="btn primary" id="srcResume">Fortsetzen</button>' : '<button class="btn ghost" id="srcPause">Anhalten</button>'}
          <button class="btn ghost" id="srcStop">Abbrechen</button>
          <span class="muted small">Tiefe ${q.depth} · läuft weiter, während du andere Bereiche nutzt.</span>
        </div></div>`;
    }
    const accs = accounts();
    const sel = st.loaded ? selection() : [];
    const per = DEPTHS.find(d => d.d === st.depth)?.secs || 20;
    const doneMsg = q?.status === 'done' ? `<p class="src-ok">Fertig: ${q.done.length} Partien analysiert${q.failed.length ? `, ${q.failed.length} übersprungen` : ''}. Training, Profil und Tagesplan nutzen sie jetzt. <button class="linkbtn" id="srcClear">Ausblenden</button></p>` : '';
    return `<div class="card src-bulk"><h3>Massenanalyse</h3>${doneMsg}
      <div class="src-opts">
        <div><span class="klabel">Wie viele Partien?</span><div class="chips" id="srcN">${COUNTS.map(k => `<button type="button" class="chip${st.n === k ? ' on' : ''}" data-k="${k}">${k}</button>`).join('')}</div></div>
        <div><span class="klabel">Konten</span><div class="chips" id="srcAccs">${accs.map(a => `<button type="button" class="chip${st.skip.has(accKey(a)) ? '' : ' on'}" data-k="${esc(accKey(a))}">${esc(a.user)} · ${SITES[a.site]}</button>`).join('')}</div></div>
        <div><span class="klabel">Zeitklasse</span><div class="chips" id="srcTc"><button type="button" class="chip${st.tcs.size ? '' : ' on'}" data-k="">Alle</button>${TCS.map(([k, l]) => `<button type="button" class="chip${st.tcs.has(k) ? ' on' : ''}" data-k="${k}">${l}</button>`).join('')}</div></div>
        <div><span class="klabel">Gründlichkeit</span><div class="chips" id="srcDepth">${DEPTHS.map(d => `<button type="button" class="chip${st.depth === d.d ? ' on' : ''}" data-d="${d.d}">${d.name} · Tiefe ${d.d}</button>`).join('')}</div></div>
      </div>
      <label class="src-tog"><input type="checkbox" id="srcRated" ${st.rated ? 'checked' : ''}> Nur gewertete Partien</label>
      <div class="row">
        <button class="btn primary" id="srcGo" ${sel.length ? '' : 'disabled'}>${sel.length ? `${sel.length} Partien analysieren` : st.records.length ? 'Alles schon analysiert' : 'Erst Partien laden'}</button>
        ${sel.length ? `<span class="muted small">Dauert etwa ${fmtDuration(sel.length * per)} (grob, je nach Gerät). Bereits analysierte Partien werden übersprungen.</span>` : ''}
      </div></div>`;
  }

  function summaryCard() {
    const S = st.summary;
    if (!S || !S.all.games) return `<div class="card"><h3>Auswertung</h3><p class="muted">Erscheint, sobald Partien analysiert sind.</p></div>`;
    const site = k => S.bySite[k] ? `<div><b>${S.bySite[k].acc ?? '–'}</b><span class="muted small">Ø Genauigkeit ${SITES[k]} · ${S.bySite[k].games} Partien</span></div>` : '';
    const maxM = Math.max(1, ...S.months.map(m => m.games));
    return `<div class="card"><h3>Auswertung aller analysierten Partien</h3>
      <div class="kpis src-kpis">
        <div><b>${S.all.games}</b><span class="muted small">Partien analysiert</span></div>
        <div><b>${S.all.acc ?? '–'}</b><span class="muted small">Ø Genauigkeit</span></div>
        <div><b>${S.all.errs ?? '–'}</b><span class="muted small">Ø Fehler je Partie</span></div>
        <div><b>${S.all.blunders ?? '–'}</b><span class="muted small">Ø Patzer je Partie</span></div>
        ${site('chesscom')}${site('lichess')}
      </div>
      <div class="sgrid2 mt">
        <div><h4>Häufigste Fehler</h4>${S.motifs.map(m => `<div class="drow src-drow"><span class="dname">${esc(m.name)}</span><span class="dbar"><i style="width:${Math.round(m.share * 100)}%"></i></span><span class="dval">${pct(m.share)}</span></div>`).join('')}
          <p class="muted small">Anteil an ${S.nTags} Fehlern, Patzern und verpassten Chancen. In Zeitnot: ${pct(S.flags.zeitnot)}, zu schnell gezogen: ${pct(S.flags.hastig)}.</p></div>
        <div><h4>Genauigkeit je Monat</h4>
          <div class="src-months">${S.months.map(m => `<div title="${m.month}: ${m.games} Partien, Ø ${m.acc ?? '–'}"><i style="height:${m.acc != null ? Math.max(3, m.acc) : 0}%"></i><span class="muted">${m.month.slice(5)}</span><em style="opacity:${0.35 + 0.65 * m.games / maxM}">${m.acc ?? ''}</em></div>`).join('')}</div>
          <h4>Nach Zeitklasse</h4>
          ${Object.entries(S.byTc).map(([k, v]) => `<div class="src-tcrow"><span>${esc(TC_NAME[k] || k)}</span><span class="muted small">${v.games} Partien</span><b>${v.acc ?? '–'}</b></div>`).join('') || '<p class="muted small">–</p>'}
        </div>
      </div>
      <div class="row"><button class="btn ghost sm" id="srcProfile">Spielerprofil neu berechnen</button><button class="btn ghost sm" id="srcTrain">Zum Training</button></div>
    </div>`;
  }

  // ---------- Aktionen ----------
  function wire() {
    root.querySelectorAll('#srcSite .chip').forEach(b => b.onclick = () => { st.site = b.dataset.k; lsSet('srcSite', st.site, true); render(); });
    root.querySelector('#srcAdd').onsubmit = async e => {
      e.preventDefault();
      const name = root.querySelector('#srcUser').value.trim();
      st.adding = true; st.addErr = ''; render();
      try {
        const a = await addAccount(st.site, name);
        st.adding = false; render();
        await doSync(a);
      } catch (err) { st.adding = false; st.addErr = err.message; render(); }
    };
    root.querySelectorAll('.src-acc').forEach(row => {
      const a = accounts().find(x => accKey(x) === row.dataset.k);
      if (!a) return;
      row.querySelector('[data-act="sync"]').onclick = () => doSync(a);
      const del = row.querySelector('[data-act="del"]');
      if (del) del.onclick = () => { removeAccount(a.site, a.user); reload(); };
      row.querySelector('[data-act="profile"]').onchange = e => updateAccount(a.site, a.user, { includeInProfile: e.target.checked });
    });
    const chips = (sel, fn) => root.querySelectorAll(sel).forEach(b => b.onclick = () => { fn(b); render(); });
    chips('#srcN .chip', b => { st.n = +b.dataset.k; lsSet('bulkN', st.n, true); });
    chips('#srcAccs .chip', b => { const k = b.dataset.k; st.skip.has(k) ? st.skip.delete(k) : st.skip.add(k); lsSet('bulkSkip', [...st.skip], true); });
    chips('#srcTc .chip', b => { const k = b.dataset.k; if (!k) st.tcs.clear(); else st.tcs.has(k) ? st.tcs.delete(k) : st.tcs.add(k); lsSet('bulkTcs', [...st.tcs], true); });
    chips('#srcDepth .chip', b => { st.depth = +b.dataset.d; lsSet('bulkDepth', st.depth, true); });
    const on = (id, fn) => { const el = root.querySelector(id); if (el) el.onclick = fn; };
    const tog = (id, key) => { const el = root.querySelector(id); if (el) el.onchange = () => lsSet(key, el.checked, true); };
    tog('#srcAutoSync', 'srcAutoSync'); tog('#srcAutoAnalyze', 'srcAutoAnalyze'); tog('#srcWake', 'bulkWake');
    const rated = root.querySelector('#srcRated'); if (rated) rated.onchange = () => { st.rated = rated.checked; lsSet('bulkRated', st.rated, true); render(); };
    const notify = root.querySelector('#srcNotify');
    if (notify) notify.onchange = async () => {
      if (notify.checked && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try { await Notification.requestPermission(); } catch {}
      }
      const ok = notify.checked && typeof Notification !== 'undefined' && Notification.permission === 'granted';
      lsSet('bulkNotify', ok, true); notify.checked = ok;
    };
    on('#srcGo', () => { const sel = selection(); if (sel.length) { startBulk(sel.map(r => r.id), { depth: st.depth, label: `${sel.length} Partien` }); render(); } });
    on('#srcPause', () => pauseBulk());
    on('#srcResume', () => resumeBulk());
    on('#srcStop', () => { stopBulk(); render(); });
    on('#srcClear', () => { clearBulk(); render(); });
    on('#srcProfile', () => api.rebuildProfile());
    on('#srcTrain', () => api.openTraining());
    root.querySelector('#srcLink').onsubmit = async e => {
      e.preventDefault();
      const id = gameIdFromUrl(root.querySelector('#srcLinkIn').value);
      st.linkErr = '';
      if (!id) { st.linkErr = 'Das ist kein Lichess-Partielink.'; render(); return; }
      try {
        const g = await fetchGame(id);
        const owner = accounts().find(a => a.site === 'lichess' && [g.players?.white?.user?.id, g.players?.black?.user?.id].includes(a.user.toLowerCase()))?.user || g.players?.white?.user?.name || '';
        const rec = normalizeLichess(g, owner) || { pgn: g.pgn, id: 'li-' + id, url: `https://lichess.org/${id}` };
        api.openGame(rec.pgn, { id: 'li-' + id, user: owner, url: rec.url });
      } catch (err) { st.linkErr = err.status === 404 ? 'Partie nicht gefunden.' : err.message; render(); }
    };
  }

  async function doSync(a) {
    const k = accKey(a);
    st.sync[k] = { busy: true, msg: 'Lade Partien …' };
    render();
    try {
      const { fresh, all } = await syncAccount(a, {
        openings: api.openings(),
        onProgress: (x, y) => { st.sync[k] = { busy: true, msg: y != null ? `Lade Monat ${x} von ${y} …` : `${x} Partien empfangen …` }; const el = root.querySelector(`.src-acc[data-k="${CSS.escape(k)}"] .src-who .small:last-child`); if (el) el.textContent = st.sync[k].msg; else render(); },
      });
      st.sync[k] = { msg: `${all.length} Partien da, ${fresh.length} neu.` };
    } catch (e) {
      st.sync[k] = { err: e.message === 'Nicht gefunden' ? 'Konto nicht gefunden.' : e.message };
    }
    await reload();
  }

  // Fortschritt ohne komplettes Neuzeichnen
  function onBulk({ state, ev }) {
    if (root.closest('section')?.hidden) return;
    if (ev?.type === 'game') { st.done.add(ev.id); if (state.done.length % 10 === 0) { reload(); return; } }
    if (typeof ev === 'string' || !state) { if (ev === 'done') reload(); else render(); return; }
    const fill = root.querySelector('#srcFill'), txt = root.querySelector('#srcProgText');
    if (!fill || !txt) { render(); return; }
    fill.style.width = (state.pos / Math.max(1, state.ids.length) * 100).toFixed(1) + '%';
    const left = eta(state);
    txt.textContent = `Partie ${Math.min(state.pos + 1, state.ids.length)} von ${state.ids.length} · ${state.done.length} fertig${state.failed.length ? `, ${state.failed.length} übersprungen` : ''}${left ? ` · noch ca. ${fmtDuration(left)}` : ''}`;
  }
  document.addEventListener('afterchess:bulk', e => onBulk(e.detail));

  return { open: () => { if (!st.loaded) render(); reload(); }, reload, doSync };
}
