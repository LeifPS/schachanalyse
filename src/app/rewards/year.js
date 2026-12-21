// Jahresrückblick als Geschichte zum Durchtippen (wie „Year in Chess“):
// Partien, Zeit am Brett, Wertung, bester Sieg, Eröffnungen, Genauigkeit, Training, Schach-Typ.
import { esc } from '../ui.js';
import { lsGet } from '../store.js';
import { profileGames, profileUser } from '../profile/index.js';
import { yearSummary, MONTHS, WEEKDAYS } from './year-logic.js';
import { yearCard, previewCard } from './card.js';
import * as rw from './index.js';
import { icon } from './icons.js';

const nf = n => Math.round(n).toLocaleString('de-DE');

export async function openYear({ year } = {}) {
  const now = new Date();
  year ||= now.getMonth() === 0 && now.getDate() < 20 ? now.getFullYear() - 1 : now.getFullYear();
  const el = document.createElement('div');
  el.className = 'yr';
  el.innerHTML = '<div class="yr-load">Dein Jahr wird zusammengestellt …</div>';
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  const user = profileUser();
  let records = [];
  try { records = await profileGames(user); } catch {}
  const s = rw.state();
  const y = yearSummary(records, { year, train: { days: s.days, goal: s.goal, puzDays: lsGet('puz', {}).days || {} } });
  const slides = buildSlides(y, user);
  let i = 0, timer = 0;

  function render() {
    const sl = slides[i];
    el.innerHTML = `<div class="yr-stage" style="--a:${sl.a || '#f2b53a'};--b:${sl.b || '#8b7cff'}">
      <div class="yr-bars">${slides.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div>
      <button class="yr-x" aria-label="Schließen"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
      <div class="yr-slide" key="${i}">${sl.html}</div>
      <button class="yr-nav prev" aria-label="Zurück"></button><button class="yr-nav next" aria-label="Weiter"></button>
    </div>`;
    el.querySelector('.yr-x').onclick = close;
    el.querySelector('.prev').onclick = () => go(-1);
    el.querySelector('.next').onclick = () => go(1);
    el.querySelector('[data-share]')?.addEventListener('click', e => { e.stopPropagation(); share(); });
    el.querySelector('[data-again]')?.addEventListener('click', e => { e.stopPropagation(); i = 0; render(); });
    clearTimeout(timer);
    if (i < slides.length - 1) timer = setTimeout(() => go(1), 9000);
  }
  function go(d) { i = Math.max(0, Math.min(slides.length - 1, i + d)); render(); }
  function close() { clearTimeout(timer); removeEventListener('keydown', key); el.remove(); document.body.style.overflow = ''; }
  function key(e) { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' || e.key === ' ') go(1); if (e.key === 'ArrowLeft') go(-1); }
  function share() {
    clearTimeout(timer);
    previewCard(yearCard(y, user), { name: `afterchess-${year}.png`, title: `Mein Schachjahr ${year}`, onShared: () => rw.unlockSpecial('sharer') });
  }
  addEventListener('keydown', key);
  render();
  rw.unlockSpecial('yearreview');
}

function buildSlides(y, user) {
  const S = [];
  const big = (v, l) => `<div class="yr-big">${v}</div><p class="yr-l">${l}</p>`;
  S.push({ html: `<p class="yr-eye">Afterchess</p><h1 class="yr-h">Dein Schachjahr<br><span>${y.year}</span></h1><p class="yr-p">${user ? `${esc(user)}, schauen` : 'Schauen'} wir zurück auf Partien, Fortschritt und Training.</p><p class="yr-hint">Tippe rechts für weiter</p>` });
  if (!y.games) {
    S.push({ html: `<h2 class="yr-h2">Noch keine Partien aus ${y.year}</h2><p class="yr-p">Gib auf der Startseite deinen chess.com-Namen ein und lade dein Profil. Danach zeigt dir der Rückblick dein ganzes Jahr.</p>` });
  } else {
    const months = Math.max(...y.months);
    S.push({ a: '#3fb6ff', html: `<p class="yr-eye">Partien</p>${big(nf(y.games), `Partien in ${y.year}`)}
      <div class="yr-months">${y.months.map((n, k) => `<span><i style="height:${months ? Math.max(3, n / months * 100) : 3}%"></i><b>${MONTHS[k].slice(0, 1)}</b></span>`).join('')}</div>
      <p class="yr-p">Am meisten im <b>${MONTHS[y.busiestMonth]}</b>, am liebsten an einem <b>${WEEKDAYS[y.weekday]}</b>.${y.maxDay ? ` Rekordtag: <b>${y.maxDay.n} Partien</b> am ${new Date(y.maxDay.date).toLocaleDateString('de-DE')}.` : ''}</p>` });
    S.push({ a: '#00cd9c', b: '#3fb6ff', html: `<p class="yr-eye">Zeit am Brett</p>${big(`${nf(y.minutes / 60)} h`, 'ungefähr am Brett verbracht')}
      <p class="yr-p"><b>${nf(y.moves)}</b> Züge an <b>${y.playDays}</b> Tagen gegen <b>${nf(y.opponents)}</b> verschiedene Gegner.${y.tcs[0] ? ` Lieblingsform: <b>${esc(y.tcs[0].name)}</b> (${Math.round(y.tcs[0].n / y.games * 100)} %).` : ''}</p>
      ${y.night > y.games * 0.15 ? `<p class="yr-p">${icon('moon', { size: 18 })} ${nf(y.night)} Partien nach 23 Uhr.</p>` : y.morning > y.games * 0.15 ? `<p class="yr-p">${icon('sunrise', { size: 18 })} ${nf(y.morning)} Partien vor 9 Uhr.</p>` : ''}` });
    S.push({ a: '#f2b53a', b: '#ff7a59', html: `<p class="yr-eye">Ergebnisse</p>${big(`${Math.round(y.score * 100)} %`, 'deiner möglichen Punkte geholt')}
      <div class="yr-wdl"><i class="w" style="flex:${y.w || 0.01}"></i><i class="d" style="flex:${y.d || 0.01}"></i><i class="l" style="flex:${y.l || 0.01}"></i></div>
      <p class="yr-p"><b>${nf(y.w)}</b> Siege · <b>${nf(y.d)}</b> Remis · <b>${nf(y.l)}</b> Niederlagen. Längste Siegesserie: <b>${y.winStreak}</b>.${y.winsByMate ? ` ${nf(y.winsByMate)}× gewonnen durch Matt.` : ''}</p>` });
    if (y.rating) {
      const r = y.rating, pts = spark(y.ratingSeries);
      S.push({ a: r.delta >= 0 ? '#00cd9c' : '#ff7a59', html: `<p class="yr-eye">Wertung · ${esc(y.tcs.find(t => t.tc === r.tc)?.name || r.tc)}</p>${big(`${r.delta >= 0 ? '+' : ''}${r.delta}`, `von ${r.start} auf ${r.end}`)}
        <svg class="yr-spark" viewBox="0 0 300 90" preserveAspectRatio="none"><path d="${pts}"/></svg>
        <p class="yr-p">Spitze: <b>${r.peak}</b> am ${new Date(r.peakAt).toLocaleDateString('de-DE')}.</p>` });
    }
    if (y.bestWin) S.push({ a: '#e05cc4', b: '#f2b53a', html: `<p class="yr-eye">Bester Sieg</p><div class="yr-trophy">${icon('trophy', { size: 84, color: 'var(--a)', width: 1.5 })}</div><h2 class="yr-h2">gegen ${esc(y.bestWin.opp)}</h2>
      <p class="yr-p">Wertung <b>${y.bestWin.rating}</b>${y.bestWin.my ? `, du hattest ${y.bestWin.my}` : ''} · ${new Date(y.bestWin.at).toLocaleDateString('de-DE')}</p>
      ${y.bestWin.url ? `<a class="btn ghost yr-link" href="${esc(y.bestWin.url)}" target="_blank" rel="noopener">Partie ansehen</a>` : ''}` });
    const op = side => y.openings[side].map(o => `<li><b>${esc(o.name)}</b><span>${o.n} Partien · ${Math.round(o.score * 100)} %</span></li>`).join('');
    if (y.openings.white.length || y.openings.black.length) S.push({ a: '#8b7cff', b: '#3fb6ff', html: `<p class="yr-eye">Eröffnungen</p><h2 class="yr-h2">Dein Repertoire ${y.year}</h2>
      <div class="yr-ops"><div><h4>Mit Weiß</h4><ol>${op('white')}</ol></div><div><h4>Mit Schwarz</h4><ol>${op('black')}</ol></div></div>
      ${y.bestOpening ? `<p class="yr-p">Am erfolgreichsten: <b>${esc(y.bestOpening.name)}</b> mit ${Math.round(y.bestOpening.score * 100)} %.</p>` : ''}` });
    if (y.acc != null) S.push({ a: '#3fb6ff', b: '#00cd9c', html: `<p class="yr-eye">Genauigkeit</p>${big(`${y.acc.toFixed(1)} %`, `Ø in ${nf(y.accGames)} ausgewerteten Partien`)}
      ${y.bestAcc ? `<p class="yr-p">Deine präziseste Partie: <b>${y.bestAcc.acc.toFixed(1)} %</b> gegen ${esc(y.bestAcc.opp)}.</p>` : ''}${y.quickest ? `<p class="yr-p">Schnellster Sieg: <b>${y.quickest.moves} Züge</b> gegen ${esc(y.quickest.opp)}.</p>` : ''}` });
  }
  const t = y.train;
  if (t.xp || t.puzzles) S.push({ a: '#f2b53a', b: '#8b7cff', html: `<p class="yr-eye">Training in Afterchess</p>${big(nf(t.xp), 'XP gesammelt')}
    <div class="yr-tiles"><div><b>${t.days}</b><span>Tage geübt</span></div><div><b>${t.goalDays}</b><span>Tagesziele</span></div><div><b>${t.streak}</b><span>längste Serie</span></div><div><b>${nf(t.puzzles)}</b><span>Aufgaben gelöst</span></div></div>` });
  const p = y.persona;
  S.push({ a: '#f2b53a', b: '#e05cc4', html: `<p class="yr-eye">Dein Schach-Typ ${y.year}</p><div class="yr-trophy">${icon(p.icon, { size: 84, color: 'var(--a)', width: 1.5 })}</div><h2 class="yr-h2">${esc(p.name)}</h2><p class="yr-p">${esc(p.text)}</p>
    <div class="yr-act"><button class="btn primary" data-share>Als Bild teilen</button><button class="btn ghost" data-again>Nochmal ansehen</button></div>` });
  return S;
}

function spark(series) {
  if (!series?.length) return '';
  const xs = series.map(s => s[0]), ys = series.map(s => s[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs) || x0 + 1, y0 = Math.min(...ys), y1 = Math.max(...ys);
  const step = Math.max(1, Math.floor(series.length / 120));
  return series.filter((_, k) => k % step === 0 || k === series.length - 1)
    .map(([x, v], k) => `${k ? 'L' : 'M'}${((x - x0) / (x1 - x0 || 1) * 300).toFixed(1)} ${(85 - (v - y0) / (y1 - y0 || 1) * 80).toFixed(1)}`).join(' ');
}

export const YEAR_CSS = `
.yr { position: fixed; inset: 0; z-index: 100; background: #05070bcc; backdrop-filter: blur(6px); display: grid; place-items: center; }
.yr-load { color: var(--ink2); }
.yr-stage { position: relative; width: min(440px, 100vw); height: min(820px, 100dvh); border-radius: 22px; overflow: hidden; color: #fff;
  background: radial-gradient(circle at 85% 8%, color-mix(in srgb, var(--b) 55%, transparent), transparent 55%), radial-gradient(circle at 10% 95%, color-mix(in srgb, var(--a) 45%, transparent), transparent 55%), #0d1016; box-shadow: 0 30px 80px #000c; }
@media (max-width: 520px) { .yr-stage { border-radius: 0; } }
.yr-bars { position: absolute; top: 12px; left: 12px; right: 12px; display: flex; gap: 4px; z-index: 3; }
.yr-bars i { flex: 1; height: 3px; border-radius: 3px; background: #ffffff33; overflow: hidden; position: relative; }
.yr-bars i.done { background: #fff; }
.yr-bars i.on::after { content: ''; position: absolute; inset: 0; background: #fff; transform-origin: left; animation: yrbar 9s linear forwards; }
@keyframes yrbar { from { transform: scaleX(0); } }
.yr-x { position: absolute; top: 24px; right: 14px; z-index: 4; background: none; border: 0; color: #fff; font-size: 20px; cursor: pointer; padding: 6px; }
.yr-nav { position: absolute; top: 60px; bottom: 0; width: 35%; background: none; border: 0; z-index: 2; cursor: pointer; }
.yr-nav.prev { left: 0; } .yr-nav.next { right: 0; width: 65%; }
.yr-slide { position: absolute; inset: 0; padding: 70px 30px 40px; display: flex; flex-direction: column; justify-content: center; gap: 14px; animation: yrin .5s ease; }
.yr-slide a, .yr-slide button { position: relative; z-index: 5; }
@keyframes yrin { from { opacity: 0; transform: translateY(16px); } }
.yr-eye { text-transform: uppercase; letter-spacing: .14em; font-size: 12px; font-weight: 700; color: var(--a); margin: 0; }
.yr-h { font-size: 44px; line-height: 1.05; margin: 0; letter-spacing: -.02em; }
.yr-h span { font-size: 96px; background: linear-gradient(90deg, var(--a), var(--b)); -webkit-background-clip: text; background-clip: text; color: transparent; }
.yr-h2 { font-size: 32px; margin: 0; line-height: 1.1; }
.yr-big { font-size: 84px; font-weight: 800; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
.yr-l { margin: 0; font-size: 18px; color: #ffffffb0; }
.yr-p { margin: 0; font-size: 17px; line-height: 1.5; color: #ffffffd0; }
.yr-hint { position: absolute; bottom: 30px; left: 30px; color: #ffffff70; font-size: 13px; margin: 0; }
.yr-months { display: flex; gap: 5px; height: 120px; align-items: flex-end; margin: 8px 0; }
.yr-months span { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 4px; }
.yr-months i { width: 100%; border-radius: 4px 4px 2px 2px; background: linear-gradient(var(--a), color-mix(in srgb, var(--a) 40%, transparent)); }
.yr-months b { font-size: 10px; color: #ffffff80; font-weight: 600; }
.yr-wdl { display: flex; height: 14px; border-radius: 99px; overflow: hidden; gap: 2px; }
.yr-wdl .w { background: #00cd9c; } .yr-wdl .d { background: #8b95a7; } .yr-wdl .l { background: #ff5c5c; }
.yr-spark { width: 100%; height: 110px; } .yr-spark path { fill: none; stroke: var(--a); stroke-width: 2.5; vector-effect: non-scaling-stroke; }
.yr-trophy { font-size: 80px; line-height: 1; }
.yr-link { align-self: flex-start; }
.yr-ops { display: grid; gap: 14px; }
.yr-ops h4 { margin: 0 0 6px; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; color: #ffffff90; }
.yr-ops ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 6px; }
.yr-ops li span { display: block; font-size: 13px; color: #ffffff90; }
.yr-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.yr-tiles div { background: #ffffff10; border: 1px solid #ffffff1a; border-radius: 14px; padding: 14px; display: flex; flex-direction: column; }
.yr-tiles b { font-size: 30px; } .yr-tiles span { font-size: 13px; color: #ffffffa0; }
.yr-act { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 10px; }
.rw-modal { position: fixed; inset: 0; z-index: 110; background: #000b; display: grid; place-items: center; padding: 20px; }
.rw-modal-card { display: flex; flex-direction: column; gap: 12px; align-items: center; max-height: 100%; }
.rw-modal-card img { max-width: min(420px, 90vw); max-height: 75dvh; border-radius: 16px; box-shadow: 0 20px 60px #000c; }
.rw-modal-act { display: flex; gap: 10px; }
`;
