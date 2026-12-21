// Teilen-Knopf in der Analyse: kommentierte PGN (Download/Kopieren), FEN,
// Stellungsbild als PNG (aktuelle Stellung mit Figuren des gewählten Sets).
import { esc } from '../ui.js';
import { annotatedPgn } from './export.js';
import { shareCanvas } from './card.js';
import { pieceSet } from '../core/prefs.js';
import * as rw from './index.js';
import { drawIcon } from './icons.js';

/** api: { game(), evals(), rv(), fen(), flipped() } */
export function initExportButton(api) {
  const bar = document.querySelector('#view-review .controls');
  if (!bar || bar.querySelector('.rw-exp')) return;
  const b = document.createElement('button');
  b.className = 'ctl rw-exp';
  b.title = 'Teilen und Export (PGN, Bild, FEN)';
  b.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 3l4.5 4.5-1.4 1.4L13 6.8V15h-2V6.8L8.9 8.9 7.5 7.5zM5 13h2v6h10v-6h2v8H5z"/></svg>';
  bar.appendChild(b);
  b.addEventListener('click', () => open(api));
}

function open(api) {
  const g = api.game();
  if (!g) return;
  const el = document.createElement('div');
  el.className = 'rw-modal';
  const name = `${g.white?.name || 'Weiss'}-${g.black?.name || 'Schwarz'}`.replace(/[^\wäöüÄÖÜß-]+/g, '_');
  el.innerHTML = `<div class="rw-exp-card card" role="dialog" aria-label="Teilen und Export">
    <div class="chead"><h3>Teilen und Export</h3><button class="iconbtn" data-close aria-label="Schließen"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>
    <p class="muted small">${esc(g.white?.name || 'Weiß')} gegen ${esc(g.black?.name || 'Schwarz')}${g.result ? ` · ${esc(g.result)}` : ''}</p>
    <div class="rw-exp-grid">
      <button class="btn" data-a="pgn">PGN mit Bewertungen herunterladen</button>
      <button class="btn ghost" data-a="copy">PGN kopieren</button>
      <button class="btn" data-a="img">Stellungsbild teilen</button>
      <button class="btn ghost" data-a="fen">FEN kopieren</button>
      <a class="btn ghost" data-a="lichess" target="_blank" rel="noopener">In Lichess öffnen</a>
    </div>
    <p class="muted small" data-msg></p></div>`;
  document.body.appendChild(el);
  const msg = t => { el.querySelector('[data-msg]').textContent = t; };
  const pgn = () => annotatedPgn(g, api.evals() || [], api.rv());
  el.querySelector('[data-a="lichess"]').href = `https://lichess.org/analysis/${api.fen().replace(/ /g, '_')}`;
  el.addEventListener('click', async e => {
    if (e.target === el || e.target.closest('[data-close]')) { el.remove(); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a || a === 'lichess') return;
    try {
      if (a === 'pgn') { download(new Blob([pgn()], { type: 'application/x-chess-pgn' }), `${name}.pgn`); msg('PGN gespeichert.'); rw.unlockSpecial('sharer'); }
      if (a === 'copy') { await navigator.clipboard.writeText(pgn()); msg('PGN kopiert.'); }
      if (a === 'fen') { await navigator.clipboard.writeText(api.fen()); msg('FEN kopiert.'); }
      if (a === 'img') { const c = await boardImage(api.fen(), { flipped: api.flipped?.(), title: `${g.white?.name || 'Weiß'} – ${g.black?.name || 'Schwarz'}` }); const r = await shareCanvas(c, `${name}.png`, 'Stellung'); if (r !== 'cancel') { msg(r === 'shared' ? 'Geteilt.' : 'Bild gespeichert.'); rw.unlockSpecial('sharer'); } }
    } catch (err) { msg('Das ging nicht: ' + (err?.message || err)); }
  });
}

function download(blob, file) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const img = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

/** Stellung als Bild (1080×1180): Brett mit Koordinaten, Titel und Zugrecht */
export async function boardImage(fen, { flipped = false, title = '' } = {}) {
  const S = 1080, sq = 120, top = 100, pad = 60;
  const c = document.createElement('canvas');
  c.width = S; c.height = top + sq * 8 + 80;
  const g = c.getContext('2d');
  g.fillStyle = '#0d1016'; g.fillRect(0, 0, c.width, c.height);
  const css = getComputedStyle(document.body);
  const light = css.getPropertyValue('--light').trim() || '#e8dcc4', dark = css.getPropertyValue('--dark').trim() || '#a5835e';
  g.font = '700 34px Inter, system-ui, sans-serif'; g.fillStyle = '#e8ecf3'; g.fillText(title.slice(0, 48), pad, 62);
  const turn = fen.split(' ')[1] === 'w' ? 'Weiß am Zug' : 'Schwarz am Zug';
  g.font = '600 26px Inter, system-ui, sans-serif'; g.fillStyle = '#8b95a7'; g.textAlign = 'right'; g.fillText(turn, S - pad, 62); g.textAlign = 'left';
  const rows = fen.split(' ')[0].split('/');
  const set = pieceSet().id;
  const cache = {};
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const x = pad + (flipped ? 7 - f : f) * sq, y = top + (flipped ? 7 - r : r) * sq;
    g.fillStyle = (r + f) % 2 ? dark : light; g.fillRect(x, y, sq, sq);
  }
  g.font = '600 20px Inter, system-ui, sans-serif';
  for (let i = 0; i < 8; i++) {
    const file = flipped ? 'hgfedcba'[i] : 'abcdefgh'[i], rank = flipped ? i + 1 : 8 - i;
    g.fillStyle = (i + 7) % 2 ? light : dark; g.fillText(file, pad + i * sq + sq - 18, top + 8 * sq - 8);
    g.fillStyle = i % 2 ? light : dark; g.fillText(String(rank), pad + 6, top + i * sq + 24);
  }
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      const code = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase();
      try {
        const im = cache[code] ||= await img(`/pieces/${set}/${code}.svg`);
        const x = pad + (flipped ? 7 - f : f) * sq, y = top + (flipped ? 7 - r : r) * sq;
        g.drawImage(im, x + 4, y + 4, sq - 8, sq - 8);
      } catch {}
      f++;
    }
  }
  g.font = '700 24px Inter, system-ui, sans-serif'; g.fillStyle = '#f2b53a'; drawIcon(g, 'knight', pad + 14, c.height - 36, 28, '#f2b53a', 2.2); g.fillText('AFTERCHESS', pad + 36, c.height - 28);
  return c;
}

export const EXPORT_CSS = `
.rw-exp-card { width: min(460px, 92vw); padding: 18px; }
.rw-exp-card .chead { display: flex; justify-content: space-between; align-items: center; }
.rw-exp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; }
.rw-exp-grid .btn { justify-content: center; text-align: center; }
@media (max-width: 520px) { .rw-exp-grid { grid-template-columns: 1fr; } }
`;
