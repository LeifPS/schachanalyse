// Anzeige in der Seitenleiste und der Handy-Kopfzeile: Tagesziel-Ring, Serie, Level.
import { ring } from './art.js';
import * as rw from './index.js';
import { icon } from './icons.js';

export function initChip(show) {
  const side = document.createElement('button');
  side.className = 'rw-chip';
  side.title = 'Erfolge: Tagesziel, Serie, Level';
  const mob = document.createElement('button');
  mob.className = 'iconbtn rw-chip mob';
  mob.setAttribute('aria-label', 'Erfolge');
  document.querySelector('.sfoot')?.prepend(side);
  document.querySelector('.mtop-act')?.prepend(mob);
  for (const b of [side, mob]) b.addEventListener('click', () => show('rewards'));

  function render() {
    const s = rw.summary();
    const r = ring(s.goalPct, { size: 26, stroke: 3.5, color: s.done ? '#00cd9c' : 'var(--accent)', inner: '' });
    side.innerHTML = `${r}<span class="rw-chip-t"><b>Level ${s.level}</b><small>${s.todayXp}/${s.goal} XP heute</small></span><span class="rw-chip-s${s.streak ? ' on' : ''}">${icon('flame', { size: 14 })}${s.streak}</span>`;
    mob.innerHTML = `${r}<span class="rw-chip-s${s.streak ? ' on' : ''}">${icon('flame', { size: 13 })}${s.streak}</span>`;
  }
  rw.onRewards(render);
  render();
  // Um Mitternacht neu zeichnen (neues Tagesziel)
  setInterval(render, 60_000);
}
