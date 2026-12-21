// Einstellungen: Profil, Brett, Figuren, Engine und Analysetiefe
import { ENGINES } from '../engine.js';
import { review } from '../game.js';
import { esc, $, $$ } from '../ui.js';
import { lsSet } from '../store.js';
import { S, DEPTHS } from '../core/state.js';
import { setChip } from '../core/engine-ctl.js';
import { PIECES, pieceSet, BOARDS, boardTheme, setPref } from '../core/prefs.js';
import { getMe, setMe } from '../core/me.js';
import { refresh } from '../review/control.js';
import { renderSummary } from '../review/panel.js';
import { runAnalysis } from '../review/analysis.js';

export const openSettings = () => { renderSettings(); $('#settings').showModal(); };

function renderSettings() {
  const iso = self.crossOriginIsolated;
  $('#meOptions').innerHTML = `<div class="row tight"><input id="setMe" value="${esc(getMe())}" placeholder="chess.com-Benutzername" autocomplete="off" autocapitalize="off" spellcheck="false">
    <button class="btn ghost" type="button" id="setMeGo">Übernehmen</button></div>`;
  $('#setMeGo').onclick = () => { setMe($('#setMe').value); $('#setMeGo').textContent = 'Gespeichert'; };

  const b = boardTheme();
  $('#boardOptions').innerHTML = BOARDS.map(o => `
    <label class="bopt ${o.id === b.id ? 'on' : ''}"><input type="radio" name="brd" value="${o.id}" ${o.id === b.id ? 'checked' : ''}>
      <span class="bprev" style="--l:${o.light};--d:${o.dark}"></span><span>${o.name}</span></label>`).join('');
  $$('#boardOptions input').forEach(i => i.onchange = () => { setPref('board', i.value); renderSettings(); });

  $('#engineOptions').innerHTML = Object.entries(ENGINES).map(([k, e]) => `
    <label class="opt ${k === 'full' && !iso ? 'disabled' : ''}"><input type="radio" name="eng" value="${k}" ${S.engineKind === k ? 'checked' : ''} ${k === 'full' && !iso ? 'disabled' : ''}>
      <span><b>${e.name}</b><span class="muted small">${e.note}</span></span></label>`).join('');
  $('#depthOptions').innerHTML = DEPTHS.map(o => `
    <label class="opt"><input type="radio" name="dep" value="${o.d}" ${S.depth === o.d ? 'checked' : ''}>
      <span><b>${o.name} · Tiefe ${o.d}</b><span class="muted small">${o.note}</span></span></label>`).join('');
  $('#engineInfo').textContent = (S.engine?.started ? `Läuft mit ${S.engine.count} Engine(s) gleichzeitig, zusammen ${S.engine.threads} Threads. ` : '') + (iso ? '' : 'Mehrere Threads sind in diesem Browser nicht verfügbar.');
  const cur = pieceSet();
  $('#pieceOptions').innerHTML = PIECES.map(p => `
    <label class="popt ${p.id === cur.id ? 'on' : ''}"><input type="radio" name="pcs" value="${p.id}" ${p.id === cur.id ? 'checked' : ''}>
      <span class="pprev"><img src="/pieces/${p.id}/wN.svg" alt=""><img src="/pieces/${p.id}/bQ.svg" alt=""></span><span>${p.name}</span></label>`).join('');
  $('#pieceCredit').textContent = `Figuren „${cur.name}“ von ${cur.by}, Lizenz ${cur.lic}.`;
  $$('#pieceOptions input').forEach(i => i.onchange = () => { setPref('pieces', i.value); renderSettings(); });
  $$('#engineOptions input').forEach(i => i.onchange = () => {
    S.engineKind = i.value; lsSet('engine', i.value);
    S.engine?.terminate(); S.engine = null; S.analyzing = false; S.gen++;
    setChip('idle');
    if (S.game) { S.evals = []; S.rv = review(S.game, S.evals, S.openings); S.gen++; refresh(); renderSummary(); runAnalysis(); }
  });
  $$('#depthOptions input').forEach(i => i.onchange = () => {
    S.depth = +i.value; lsSet('depth', S.depth);
    if (S.game && !S.analyzing) { S.gen++; runAnalysis(); }
  });
}

export function initSettings() {
  $$('[data-open=settings]').forEach(b => b.onclick = openSettings);
}
