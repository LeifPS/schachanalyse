// Stile der Motivation. Liegen hier statt in src/styles.css, damit parallele
// Arbeiten an anderen Bereichen nicht in dieselbe Datei schreiben.
import { YEAR_CSS } from './year.js';
import { PUSH_CSS } from './push.js';
import { EXPORT_CSS } from './export-ui.js';

const CSS = `
.rw-page { max-width: 1100px; margin: 0 auto; width: 100%; display: flex; flex-direction: column; gap: 16px; padding: 4px 0 40px; }
.rw-page .card { padding: 18px; }
.rw-page h1 { margin: 2px 0; font-size: 30px; letter-spacing: -.02em; }
.rw-page h3 { margin: 0; }
.rw-hero { display: grid; grid-template-columns: 1.4fr 1fr 1fr; gap: 20px; align-items: center; background: linear-gradient(135deg, #f2b53a14, #8b7cff14 60%, transparent), var(--bg2); }
.rw-lv, .rw-goal, .rw-streak { display: flex; gap: 14px; align-items: center; min-width: 0; }
.rw-goal > div, .rw-streak > div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rw-lv > div { flex: 1; min-width: 0; }
.rw-ring { position: relative; display: inline-grid; place-items: center; flex: none; }
.rw-ring svg { position: absolute; inset: 0; }
.rw-ring circle { transition: stroke-dasharray .6s ease; }
.rw-ring-in { position: relative; display: flex; flex-direction: column; align-items: center; line-height: 1; }
.rw-ring-in b { font-size: 26px; font-weight: 800; font-variant-numeric: tabular-nums; }
.rw-ring-in small { font-size: 11px; color: var(--ink3); text-transform: uppercase; letter-spacing: .06em; }
.rw-lv .rw-ring-in b { font-size: 38px; }
.rw-bar { height: 8px; border-radius: 99px; background: #ffffff12; overflow: hidden; margin-top: 8px; }
.rw-bar.sm { height: 5px; margin-top: 6px; width: 100%; }
.rw-bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--c, var(--accent2)), var(--c, var(--accent))); transition: width .6s ease; }
.rw-goalsel { margin-top: 4px; background: var(--bg3); color: var(--ink); border: 1px solid var(--line2); border-radius: 8px; padding: 5px 8px; font: inherit; font-size: 13px; max-width: 100%; }
.rw-flame { display: inline-flex; }
.rw-flame.on { animation: rwflick 2.4s ease-in-out infinite; }
@keyframes rwflick { 50% { transform: scale(1.06) rotate(-3deg); } }
.rw-freeze { font-size: 12px; color: var(--ink3); }
.rw-freeze { display: inline-flex; align-items: center; gap: 2px; }
.rw-freeze i { font-style: normal; opacity: .35; display: inline-flex; }
.rw-grid { display: grid; grid-template-columns: 1.5fr 1fr; gap: 16px; }
.rw-heat-wrap { overflow-x: auto; padding-bottom: 4px; }
.rw-heat, .rw-heat-m { display: grid; gap: 3px; min-width: 420px; }
.rw-heat { grid-template-rows: repeat(7, 1fr); }
.rw-heat i, .rw-legend i { aspect-ratio: 1; border-radius: 3px; background: #ffffff0d; display: block; }
.rw-heat-m { font-size: 11px; color: var(--ink3); margin: 10px 0 4px; }
.rw-heat-m span { white-space: nowrap; }
.l1 { background: #f2b53a33 !important; } .l2 { background: #f2b53a77 !important; } .l3 { background: #f2b53a !important; } .l4 { background: #ffd98a !important; box-shadow: 0 0 6px #f2b53a88; }
.rw-legend { display: flex; gap: 4px; align-items: center; justify-content: flex-end; margin-top: 8px; }
.rw-legend i { width: 11px; }
.rw-lines { list-style: none; padding: 0; margin: 10px 0 0; display: flex; flex-direction: column; gap: 9px; }
.rw-lines li { display: flex; gap: 10px; align-items: baseline; }
.rw-lines i { font-style: normal; font-size: 11px; }
.rw-lines .up i { color: #00cd9c; } .rw-lines .down i { color: #ff7a59; }
.rw-skills { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 14px 20px; margin-top: 12px; }
.rw-sk-top { display: flex; justify-content: space-between; }
.rw-sk-top span { color: var(--c); font-weight: 700; font-size: 13px; }
.rw-skill .muted { display: block; margin-top: 4px; }
.rw-skgrid { display: grid; grid-template-columns: 1fr 300px; gap: 20px; align-items: center; }
.rw-skgrid .rw-skills { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
.rw-radar { display: block; width: 100%; max-width: 300px; margin: 8px auto 0; }
.rw-radar .g { fill: none; stroke: #ffffff14; }
.rw-radar .s { fill: #f2b53a33; stroke: var(--accent); stroke-width: 2; }
.rw-radar text { fill: var(--ink3); font-size: 9px; }
.rw-badges { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; margin-top: 12px; }
.rw-badge { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 3px; padding: 12px 8px; border-radius: 12px; background: var(--bg3); border: 1px solid var(--line); }
.rw-badge b { font-size: 14px; margin-top: 4px; }
.rw-badge.lock b { color: var(--ink3); }
.rw-badges.sp .rw-badge { padding: 10px 8px; }
.rw-medal { display: block; filter: drop-shadow(0 4px 10px #0006); }
.rw-medal.lock { filter: none; }
.tiny { font-size: 11px; }
.rw-h4 { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: var(--ink3); margin: 22px 0 0; }
.rw-year, .rw-share { display: flex; flex-direction: column; justify-content: space-between; gap: 14px; }
.rw-year { background: radial-gradient(circle at 90% 10%, #8b7cff40, transparent 55%), radial-gradient(circle at 0% 100%, #f2b53a2a, transparent 50%), var(--bg2); }
.rw-year .btn { align-self: flex-start; }
.rw-sharebtns { display: flex; gap: 8px; flex-wrap: wrap; }
.rw-log { list-style: none; margin: 10px 0 0; padding: 0; }
.rw-log li { display: grid; grid-template-columns: 1fr auto 90px; gap: 10px; padding: 7px 0; border-bottom: 1px solid var(--line); align-items: baseline; }
.rw-log b { color: var(--accent); font-variant-numeric: tabular-nums; }
.rw-log li > small { text-align: right; }
.rw-how { margin-top: 12px; } .rw-how summary { cursor: pointer; color: var(--ink2); font-size: 13px; }
/* Chip in Seitenleiste und Kopfzeile */
.rw-chip:not(.mob) { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 10px; margin-bottom: 6px; border-radius: 12px; background: var(--bg3); border: 1px solid var(--line); color: var(--ink); cursor: pointer; font: inherit; text-align: left; }
.rw-chip:not(.mob):hover { border-color: var(--line2); }
.rw-chip-t { display: flex; flex-direction: column; line-height: 1.2; flex: 1; min-width: 0; }
.rw-chip-t b { font-size: 13px; } .rw-chip-t small { font-size: 11px; color: var(--ink3); }
.rw-chip-s { font-size: 13px; font-weight: 700; color: var(--ink3); white-space: nowrap; }
.rw-chip-s.on { color: #ff9b4a; }
.rw-chip.mob { position: relative; display: inline-flex; align-items: center; gap: 4px; width: auto; padding: 0 6px; }
.rw-chip-s { display: inline-flex; align-items: center; gap: 2px; }
.rw-ic { display: inline-block; vertical-align: -0.2em; flex: none; }
.rw-rank { display: flex; align-items: center; gap: 6px; }
.rw-lines i { display: inline-flex; }
.rw-toast i { display: inline-flex; align-self: center; }
.rw-cele-ic { display: grid; place-items: center; height: 64px; }
/* Meldungen */
.rw-toasts { position: fixed; z-index: 90; right: 18px; bottom: 18px; display: flex; flex-direction: column; gap: 8px; align-items: flex-end; pointer-events: none; }
.rw-toast { display: flex; gap: 8px; align-items: baseline; padding: 9px 14px; border-radius: 99px; background: #1c222df2; border: 1px solid #f2b53a66; box-shadow: 0 10px 30px #0008; animation: rwin .35s cubic-bezier(.2,1.4,.4,1); font-size: 13px; }
.rw-toast i { font-style: normal; } .rw-toast b { color: var(--accent); font-variant-numeric: tabular-nums; } .rw-toast span { color: var(--ink2); }
.rw-toast.bump { animation: rwbump .3s; }
.rw-toast.out { opacity: 0; transform: translateY(8px); transition: .35s; }
@keyframes rwin { from { opacity: 0; transform: translateY(14px) scale(.9); } }
@keyframes rwbump { 50% { transform: scale(1.08); } }
.rw-cele { position: fixed; inset: 0; z-index: 95; display: grid; place-items: center; background: #0008; backdrop-filter: blur(3px); animation: rwfade .25s; cursor: pointer; }
.rw-cele.out { opacity: 0; transition: .3s; }
.rw-cele-card { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 28px 40px; border-radius: 22px; background: radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--c) 35%, transparent), transparent 70%), var(--bg2); border: 1px solid var(--c); box-shadow: 0 20px 60px #000a, 0 0 40px color-mix(in srgb, var(--c) 40%, transparent); animation: rwpop .5s cubic-bezier(.2,1.5,.4,1); text-align: center; max-width: 86vw; }
.rw-cele-ic { font-size: 54px; line-height: 1.1; }
.rw-cele-card b { font-size: 24px; } .rw-cele-card span { color: var(--ink2); }
@keyframes rwpop { from { transform: scale(.6); opacity: 0; } }
@keyframes rwfade { from { opacity: 0; } }
.rw-confetti { position: fixed; left: 50%; top: 45%; pointer-events: none; }
.rw-confetti i { position: absolute; width: 8px; height: 12px; border-radius: 2px; animation: rwconf 1.6s var(--d) cubic-bezier(.1,.7,.3,1) forwards; opacity: 0; }
@keyframes rwconf { 0% { opacity: 1; transform: translate(0,0) rotate(0); } 100% { opacity: 0; transform: translate(calc(var(--x) * 46vw), calc(var(--y) * 40vh + 40vh)) rotate(var(--r)); } }
@media (max-width: 860px) {
  .rw-hero { grid-template-columns: 1fr; gap: 16px; }
  .rw-grid, .rw-skgrid { grid-template-columns: 1fr; }
  .rw-log li { grid-template-columns: 1fr auto; } .rw-log li > small { display: none; }
  .rw-toasts { right: 50%; transform: translateX(50%); bottom: calc(84px + env(safe-area-inset-bottom)); align-items: center; }
  .rw-badges { grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); }
}
`;
let done = false;
export function injectStyles(extra = '') {
  if (done) return;
  done = true;
  const s = document.createElement('style');
  s.dataset.rewards = '';
  s.textContent = CSS + YEAR_CSS + PUSH_CSS + EXPORT_CSS + extra;
  document.head.appendChild(s);
}
