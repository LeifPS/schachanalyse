// Seite „Erfolge“ (#/erfolge): Level, Tagesziel, Serie, Kalender, Fähigkeiten,
// Abzeichen, „Was ist besser geworden“, Verlauf, Jahresrückblick und Teilen.
import { esc, timeAgo } from '../ui.js';
import { lsGet } from '../store.js';
import * as rw from './index.js';
import { medal, ring, heatmap } from './art.js';
import { SKILLS, BADGES, SPECIALS, TIERS, GOALS, skillLevel, badgeProgress, weekCompare, dayKey, titleOf } from './logic.js';
import { injectStyles } from './style.js';
import { icon, symbol } from './icons.js';

/**
 * api: { show(view), openYear(), shareCard(kind), pushPanel(el) }
 */
export function initRewardsPage(api = {}) {
  injectStyles();
  const root = document.getElementById('rewards');
  let open = false;

  function accSeries() {
    const out = [];
    for (const r of lsGet('recent', [])) {
      if (!Array.isArray(r?.acc) || !r.ts) continue;
      const side = r.user && String(r.black || '').toLowerCase() === String(r.user).toLowerCase() ? 1 : 0;
      if (Number.isFinite(r.acc[side])) out.push({ ts: r.ts, acc: r.acc[side] });
    }
    return out;
  }

  function render() {
    const s = rw.state(), sm = rw.summary(), st = rw.stats();
    const wk = weekCompare({ days: s.days, puzHist: lsGet('puz', {}).hist || [], accs: accSeries(), today: dayKey() });
    const earned = BADGES.reduce((a, b) => a + (s.badges[b.id]?.t || 0), 0) + Object.keys(s.specials).length;
    const maxB = BADGES.length * 4 + SPECIALS.length;
    const nextT = sm.title.next;
    const year = new Date().getFullYear();
    root.innerHTML = `<div class="rw-page">
      <section class="rw-hero card">
        <div class="rw-lv">${ring(sm.pct, { size: 112, stroke: 9, inner: `<small>Level</small><b>${sm.level}</b>` })}
          <div><p class="eyebrow rw-rank">${symbol(sm.title.icon, 18, 'var(--accent)')} ${esc(sm.title.name)}</p><h1>${sm.xp.toLocaleString('de-DE')} XP</h1>
          <p class="muted small">Noch ${(sm.to - sm.xp).toLocaleString('de-DE')} XP bis Level ${sm.level + 1}${nextT ? ` · ab Level ${nextT[0]}: ${esc(nextT[1])}` : ''}</p>
          <div class="rw-bar"><i style="width:${(sm.pct * 100).toFixed(1)}%"></i></div></div></div>
        <div class="rw-goal">${ring(sm.goalPct, { size: 88, stroke: 8, color: sm.done ? '#00cd9c' : 'var(--accent)', inner: sm.done ? icon('check', { size: 34, color: '#00cd9c', width: 2.6 }) : `<b>${sm.todayXp}</b><small>/${sm.goal}</small>` })}
          <div><b>Tagesziel</b><span class="muted small">${sm.done ? 'Geschafft! Alles weitere ist Bonus.' : `Noch ${sm.goal - sm.todayXp} XP heute`}</span>
          <select class="rw-goalsel" aria-label="Tagesziel">${GOALS.map(g => `<option value="${g.xp}"${g.xp === s.goal ? ' selected' : ''}>${g.name}: ${g.xp} XP (${g.desc})</option>`).join('')}</select></div></div>
        <div class="rw-streak"><span class="rw-flame${sm.streak ? ' on' : ''}">${icon('flame', { size: 48, color: sm.streak ? '#ff8a3d' : '#5a6475', width: 1.6 })}</span><div><b>${sm.streak} ${sm.streak === 1 ? 'Tag' : 'Tage'}</b><span class="muted small">Serie · Bestwert ${Math.max(sm.best, sm.streak)}</span>
          <span class="rw-freeze" title="Serien-Schutz: rettet die Serie an einem verpassten Tag. Alle 7 Tage gibt es einen neuen, höchstens 2.">${icon('shield', { size: 15, color: '#8fe3ff' }).repeat(sm.freeze)}${`<i>${icon('shield', { size: 15 })}</i>`.repeat(2 - sm.freeze)} Serien-Schutz</span></div></div>
      </section>

      <div class="rw-grid">
        <section class="card rw-cal"><div class="chead"><h3>Aktivität</h3><span class="muted small">${Object.values(s.days).filter(d => d.xp >= s.goal).length} Tage mit erreichtem Ziel</span></div>
          ${heatmap(s.days, s.goal)}
          <div class="rw-legend muted small">weniger <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> mehr</div></section>
        <section class="card rw-week"><div class="chead"><h3>Was ist besser geworden?</h3><span class="muted small">letzte 7 Tage</span></div>
          ${wk.lines.length ? `<ul class="rw-lines">${wk.lines.map(l => `<li class="${l.up ? 'up' : 'down'}"><i>${icon(l.up ? 'arrowUp' : 'arrowDown', { size: 14, width: 2.4 })}</i>${esc(l.text)}</li>`).join('')}</ul>` : '<p class="muted">Übe ein paar Tage, dann siehst du hier, was sich verbessert hat.</p>'}
        </section>
      </div>

      <section class="card"><div class="chead"><h3>Fähigkeiten</h3><span class="muted small">XP je Bereich</span></div>
        <div class="rw-skgrid"><div class="rw-skills">${SKILLS.map(k => { const xp = s.skills[k.id] || 0, l = skillLevel(xp); return `<div class="rw-skill" style="--c:${k.color}">
          <div class="rw-sk-top"><b>${esc(k.name)}</b><span>Stufe ${l.level}</span></div><div class="rw-bar"><i style="width:${(l.pct * 100).toFixed(1)}%"></i></div>
          <span class="muted small">${xp.toLocaleString('de-DE')} XP · ${esc(k.desc)}</span></div>`; }).join('')}</div>
        ${radar(s.skills)}</div>
      </section>

      <section class="card"><div class="chead"><h3>Abzeichen</h3><span class="muted small">${earned} von ${maxB} Stufen</span></div>
        <div class="rw-badges">${BADGES.map(b => { const t = s.badges[b.id]?.t || 0, p = badgeProgress(b, st); return `<div class="rw-badge${t ? '' : ' lock'}" title="${esc(b.name)}">
          ${medal(b.glyph, t)}<b>${esc(b.name)}</b><span class="muted small">${t ? TIERS[t - 1].name : 'Noch gesperrt'}</span>
          <div class="rw-bar sm"><i style="width:${(p.pct * 100).toFixed(0)}%"></i></div>
          <span class="muted tiny">${p.next == null ? 'Höchste Stufe' : `${Math.round(p.value).toLocaleString('de-DE')} / ${p.next.toLocaleString('de-DE')} ${esc(b.unit)}`}</span></div>`; }).join('')}</div>
        <h4 class="rw-h4">Besondere Abzeichen</h4>
        <div class="rw-badges sp">${SPECIALS.map(b => { const ts = s.specials[b.id]; return `<div class="rw-badge${ts ? '' : ' lock'}">${medal(b.glyph, 0, { color: ts ? '#8b7cff' : null })}<b>${esc(b.name)}</b><span class="muted tiny">${esc(b.desc)}${ts ? ` · ${new Date(ts).toLocaleDateString('de-DE')}` : ''}</span></div>`; }).join('')}</div>
      </section>

      ${api.openYear ? `<div class="rw-grid">
        <section class="card rw-year"><div><p class="eyebrow">Jahresrückblick</p><h3>Dein Schachjahr ${year}</h3><p class="muted">Partien, Wertung, Lieblingseröffnungen, beste Partie, dein Trainingsjahr und dein Schach-Typ. Zum Durchtippen und Teilen.</p></div>
          <button class="btn primary" data-year>Rückblick ansehen</button></section>
        <section class="card rw-share"><div><p class="eyebrow">Teilen</p><h3>Karten zum Teilen</h3><p class="muted">Bild mit Level, Serie und Abzeichen. Auf dem Handy direkt teilen, am Rechner als PNG speichern.</p></div>
          <div class="rw-sharebtns"><button class="btn" data-card="level">Level-Karte</button><button class="btn" data-card="streak">Serie</button><button class="btn" data-card="badges">Abzeichen</button></div></section>
      </div>` : ''}

      <section class="card rw-push" id="rwPush"></section>

      <section class="card"><div class="chead"><h3>Verlauf</h3><span class="muted small">die letzten XP</span></div>
        ${s.log.length ? `<ul class="rw-log">${s.log.slice(0, 25).map(e => `<li><span>${esc(e.label)}${e.n > 1 ? ` <small class="muted">×${e.n}</small>` : ''}</span><b>+${e.xp}</b><small class="muted">${timeAgo(e.ts)}</small></li>`).join('')}</ul>`
          : '<p class="muted">Noch keine XP. Löse eine Aufgabe, analysiere eine Partie oder spiele gegen einen Bot.</p>'}
        <details class="rw-how"><summary>Wie bekomme ich XP?</summary>
          <p class="muted small">Aufgabe gelöst 8 · Tagesrätsel 20 · Puzzle-Rush-Lauf 15 · Lektion im Lernpfad 20 · Partie analysiert 15 · eigenen Fehler wiederholt 5 (+3 bei richtig) · Eröffnungslinie fehlerfrei 8 · neue Linie 10 · Repertoire 4–6 · Trainer-Übung 8 · Block im Tagesplan 15 · Partie gegen Bot 20 (+15 bei Sieg) · neue Rekorde in Rush, Blind-Taktik, Visualisierung und Koordinaten 10–15.</p></details>
      </section>
    </div>`;
    const hw = root.querySelector('.rw-heat-wrap'); if (hw) hw.scrollLeft = hw.scrollWidth;
    root.querySelector('.rw-goalsel').addEventListener('change', e => { rw.setGoal(+e.target.value); render(); });
    root.querySelector('[data-year]')?.addEventListener('click', () => api.openYear?.());
    root.querySelectorAll('[data-card]').forEach(b => b.addEventListener('click', () => api.shareCard?.(b.dataset.card)));
    api.pushPanel?.(root.querySelector('#rwPush'));
    if (!api.pushPanel) root.querySelector('#rwPush').remove();
  }

  document.addEventListener('afterchess:xp', () => { if (open && !root.closest('[hidden]')) render(); });
  return { open() { open = true; render(); } };
}

// Netz-Diagramm der sechs Fähigkeiten
function radar(skills) {
  const n = SKILLS.length, R = 80, cx = 110, cy = 100;
  const lv = SKILLS.map(k => skillLevel(skills[k.id] || 0));
  const max = Math.max(5, ...lv.map(l => l.level + l.pct));
  const pt = (i, f) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f]; };
  const grid = [0.25, 0.5, 0.75, 1].map(f => `<polygon points="${SKILLS.map((_, i) => pt(i, f).join(',')).join(' ')}" class="g"/>`).join('');
  const shape = SKILLS.map((_, i) => pt(i, (lv[i].level + lv[i].pct) / max).map(v => v.toFixed(1)).join(',')).join(' ');
  const labels = SKILLS.map((k, i) => { const [x, y] = pt(i, 1.22); return `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="middle" dominant-baseline="middle">${esc(k.name)}</text>`; }).join('');
  return `<svg class="rw-radar" viewBox="-30 -10 280 220" aria-label="Fähigkeiten als Netz-Diagramm">${grid}<polygon points="${shape}" class="s"/>${labels}</svg>`;
}

export { titleOf };
