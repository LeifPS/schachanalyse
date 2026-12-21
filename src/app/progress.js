// Fortschritt: Spielstärke, Fehlerquote je Motiv, Eröffnungs-Bericht und Wochenbericht.
// Alles aus den gespeicherten Partie-Kennzahlen, ohne Netz und ohne Engine.
import { onboardCard, wireOnboard } from './onboard.js';
import { $, esc } from './ui.js';
import { idbList } from './store.js';
import { MOTIVES } from './tags.js';

const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const f0 = v => (v == null ? '–' : Math.round(v).toLocaleString('de-DE'));
const pc = v => (v == null ? '–' : Math.round(v * 100) + ' %');
const dateKey = r => (r.date || '').replace(/\./g, '-');
const family = name => (name || 'Unbekannt').split(':')[0];

export function initProgress() {
  const root = $('#progressView');

  async function load() {
    const recs = (await idbList('tags|')).map(([, r]) => r).filter(r => r?.side && r.sum);
    recs.sort((a, b) => dateKey(a).localeCompare(dateKey(b)) || a.ts - b.ts);
    return recs;
  }

  function line(vals, labels, { color = '#81b64c', color2 = '#e9b42c', vals2 = null } = {}) {
    const all = [...vals, ...(vals2 || [])].filter(v => v != null);
    if (all.length < 2) return '<p class="muted small">Zu wenige Partien für eine Kurve.</p>';
    const W = 560, H = 160, P = 26;
    const lo = Math.min(...all), hi = Math.max(...all), span = Math.max(hi - lo, 1);
    const n = Math.max(vals.length, 2);
    const x = i => P + (i / (n - 1)) * (W - 2 * P), y = v => H - P - ((v - lo) / span) * (H - 2 * P);
    const path = vs => vs.map((v, i) => (v == null ? '' : `${vs.slice(0, i).some(u => u != null) ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join(' ');
    return `<svg viewBox="0 0 ${W} ${H}" class="pchart" role="img">
      <text x="2" y="${y(hi) + 4}" class="pax">${Math.round(hi)}</text><text x="2" y="${y(lo) + 4}" class="pax">${Math.round(lo)}</text>
      <path d="${path(vals)}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" class="pline"/>
      ${vals2 ? `<path d="${path(vals2)}" fill="none" stroke="${color2}" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round" class="pline"/>` : ''}
    </svg>`;
  }

  async function open() {
    const R = await load();
    if (!R.length) {
      root.innerHTML = `<div class="tpad"><h1>Fortschritt</h1>${onboardCard('Noch keine Daten', 'Hier erscheinen deine Spielstärke, deine Fehlerentwicklung und ein Eröffnungs-Bericht. Gib dafür einmal deinen chess.com-Namen ein.')}</div>`;
      wireOnboard(root);
      return;
    }
    const last = R.slice(-20);
    const est = avg(last.map(r => r.sum.est).filter(v => v != null));
    const acc = avg(last.map(r => r.sum.acc).filter(v => v != null));
    const elo = avg(last.map(r => r.sum.elo).filter(v => v != null));
    const score = avg(last.map(r => r.sum.score).filter(v => v != null));

    // Wochenbericht: letzte 7 Tage gegen die 7 davor (nach Partiedatum)
    const day = d => Date.parse(d.replace(/\./g, '-')) || 0;
    const newest = Math.max(...R.map(r => day(r.date)));
    const wk = (from, to) => R.filter(r => { const t = newest - day(r.date); return t >= from * 864e5 && t < to * 864e5; });
    const cur = wk(0, 7), prev = wk(7, 14);
    const per = A => (A.length ? A.reduce((s, r) => s + r.sum.errs, 0) / A.length : null);
    const delta = (a, b, unit = '', inv = false) => {
      if (a == null || b == null) return '';
      const d = a - b; if (Math.abs(d) < 0.05) return ' <span class="dl">±0</span>';
      const good = inv ? d < 0 : d > 0;
      return ` <span class="dl ${good ? 'up' : 'down'}">${d > 0 ? '+' : '−'}${Math.abs(d).toLocaleString('de-DE', { maximumFractionDigits: 1 })}${unit}</span>`;
    };
    const motifCount = A => { const m = {}; let n = 0; for (const r of A) for (const t of r.tags || []) { m[t.motif] = (m[t.motif] || 0) + 1; n++; } return { m, n: A.length }; };
    const mc = motifCount(cur), mp = motifCount(prev);
    const rate = (c, k) => (c.n ? (c.m[k] || 0) / c.n : null);
    const motifRows = Object.keys(MOTIVES).map(k => ({ k, a: rate(mc, k), b: rate(mp, k), all: R.reduce((s, r) => s + (r.tags || []).filter(t => t.motif === k).length, 0) }))
      .filter(r => r.all).sort((a, b) => b.all - a.all);
    const trend = R.map(r => r.sum.est), real = R.map(r => r.sum.elo);

    // Eröffnungs-Bericht
    const byOp = new Map();
    for (const r of R) {
      const k = `${r.side}|${family(r.opening)}`;
      const o = byOp.get(k) || { side: r.side, name: family(r.opening), n: 0, score: [], loss: [], wOpen: [] };
      o.n++; if (r.sum.score != null) o.score.push(r.sum.score); o.loss.push(r.sum.openMoves ? r.sum.openLoss / r.sum.openMoves : 0); if (r.sum.wOpen != null) o.wOpen.push(r.sum.wOpen);
      byOp.set(k, o);
    }
    const ops = [...byOp.values()].filter(o => o.name !== 'Unbekannt');
    const costly = ops.slice().sort((a, b) => avg(b.loss) * b.n - avg(a.loss) * a.n).slice(0, 5);
    const opRow = o => `<tr><td><span class="avatar ${o.side} sq"></span> ${esc(o.name)}</td><td class="num">${o.n}</td><td class="num">${pc(avg(o.score))}</td><td class="num">${pc(avg(o.wOpen))}</td><td class="num">${o.loss.length ? '−' + Math.round(avg(o.loss) * 100) + ' %' : '–'}</td></tr>`;
    const opHead = '<thead><tr><th>Eröffnung</th><th class="num">Partien</th><th class="num">Punkte</th><th class="num">Chance nach Buch</th><th class="num">Ø Verlust je Zug</th></tr></thead>';

    root.innerHTML = `<div class="tpad">
      <div class="thead"><div><h1>Fortschritt</h1><p class="muted">Deine letzten ${last.length} Partien, nur du.</p></div>
        <div class="tstats"><div class="tstat"><b>${f0(est)}</b><span>Spielstärke (Schätzung)</span></div><div class="tstat"><b>${f0(acc)} %</b><span>Genauigkeit</span></div><div class="tstat"><b>${pc(score)}</b><span>Punkte</span></div></div></div>
      <div class="tgrid">
        <div class="card"><h3>Spielstärke im Verlauf</h3>${line(trend, null, { vals2: real })}
          <p class="muted small">Grün: geschätzte Stärke je Partie. Gestrichelt: deine chess.com-Wertung${elo ? `, im Schnitt ${f0(elo)}` : ''}. Die Schätzung beruht auf deinem Bauernverlust je Zug (mit deiner Wertung als Anker), nicht auf dem Ergebnis, und ist ein Anhaltspunkt, kein Messwert.</p></div>
        <div class="card"><h3>Diese Woche</h3>
          <div class="wrow"><span>Partien</span><b>${cur.length}${prev.length ? delta(cur.length, prev.length) : ''}</b></div>
          <div class="wrow"><span>Genauigkeit</span><b>${f0(avg(cur.map(r => r.sum.acc).filter(v => v != null)))} %${delta(avg(cur.map(r => r.sum.acc).filter(v => v != null)), avg(prev.map(r => r.sum.acc).filter(v => v != null)), ' %')}</b></div>
          <div class="wrow"><span>Fehler pro Partie</span><b>${per(cur) == null ? '–' : per(cur).toLocaleString('de-DE', { maximumFractionDigits: 1 })}${delta(per(cur), per(prev), '', true)}</b></div>
          <p class="muted small" style="margin-top:10px">Vergleich mit den 7 Tagen davor, gerechnet ab deiner neuesten analysierten Partie. ${prev.length ? '' : 'Für den Vergleich fehlen Partien aus der Woche davor.'}</p></div>
      </div>
      <div class="card"><h3>Fehler pro Partie nach Motiv</h3>
        <div class="mbars">${motifRows.map(r => `<div class="mbar" title="${esc(MOTIVES[r.k].hint)}"><span class="mname">${esc(MOTIVES[r.k].name)}</span><span class="mtrack"><i style="width:${Math.min(100, Math.round((r.a ?? 0) * 100 / Math.max(...motifRows.map(x => x.a ?? 0), 0.01)))}%"></i></span><span class="mnum">${r.a == null ? '–' : r.a.toLocaleString('de-DE', { maximumFractionDigits: 1 })}</span></div>`).join('')}</div>
        <p class="muted small" style="margin-top:10px">Dein Ziel: Die Balken schrumpfen. Die Zahl ist der Wert der letzten 7 Tage.</p></div>
      <div class="card"><h3>Eröffnungs-Bericht</h3>
        ${ops.length ? `<p class="muted small" style="margin-bottom:10px">Die fünf Eröffnungen, die dich am meisten kosten (durchschnittlicher Verlust je Eröffnungszug mal Anzahl der Partien):</p><table class="optable">${opHead}<tbody>${costly.map(opRow).join('')}</tbody></table>
          <h3 class="mt">Alle Eröffnungen</h3><table class="optable">${opHead}<tbody>${ops.sort((a, b) => b.n - a.n).slice(0, 25).map(opRow).join('')}</tbody></table>` : '<p class="muted">Keine Eröffnungen erkannt.</p>'}</div>
    </div>`;
  }
  return { open };
}
