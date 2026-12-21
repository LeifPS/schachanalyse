// Stile der Puzzle-Modi. Liegen hier statt in src/styles.css, damit parallele
// Arbeiten an anderen Bereichen nicht in dieselbe Datei schreiben.
const CSS = `
.pz-board { width: 100%; height: 100%; }
.pz-page { max-width: 1100px; margin: 0 auto; width: 100%; }
.pz-h2 { font-size: 15px; text-transform: uppercase; letter-spacing: .08em; color: var(--ink3); margin: 18px 0 2px; }
.pz-h4 { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: var(--ink3); margin: 22px 0 8px; }
.pz-top { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 16px; }
.pz-ratingcard .pz-big { font-size: 56px; font-weight: 800; letter-spacing: -.03em; line-height: 1; font-variant-numeric: tabular-nums; }
.pz-big small { font-size: 26px; color: var(--ink3); margin-left: 4px; }
.pz-pct { height: 8px; border-radius: 99px; background: #ffffff12; overflow: hidden; margin: 8px 0 4px; }
.pz-pct i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent2), var(--accent)); border-radius: 99px; }
.pz-spark { width: 100%; height: 56px; margin-top: 10px; display: block; }
.pz-spark .l { fill: none; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.pz-spark .a { fill: #f2b53a14; }
.pz-kpis { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 8px; color: var(--ink3); font-size: 13px; }
.pz-kpis b { color: var(--ink); font-size: 16px; }
.pz-daily { display: flex; gap: 16px; align-items: center; text-align: left; cursor: pointer; width: 100%; height: 100%; color: inherit; font: inherit; transition: transform .15s, border-color .15s; }
.pz-daily:hover, .pz-mode:hover, .pz-theme:hover, .pz-card:hover { transform: translateY(-2px); border-color: var(--line2); }
.pz-daily .pz-mini { width: 150px; flex: none; }
.pz-daily h3 { margin: 0 0 4px; }
.pz-mini { display: grid; grid-template-columns: repeat(8, 1fr); aspect-ratio: 1; border-radius: 6px; overflow: hidden; width: 100%; }
.pz-mini span { position: relative; aspect-ratio: 1; background: var(--light); }
.pz-mini span.d { background: var(--dark); }
.pz-mini span.m { box-shadow: inset 0 0 0 100px #f2b53a66; }
.pz-mini .pc { position: absolute; inset: 0; background-size: cover; display: block; }
.pz-modes { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.pz-mode { display: flex; flex-direction: column; gap: 6px; text-align: left; padding: 16px; background: var(--bg2); border: 1px solid var(--line); border-radius: var(--r); cursor: pointer; color: var(--ink); transition: transform .15s, border-color .15s; min-height: 118px; }
.pz-mode b { font-size: 17px; }
.pz-mode.hl { background: linear-gradient(135deg, #8b7cff22, #f2b53a14); border-color: #8b7cff55; }
.pz-best { margin-top: auto; font-size: 12px; font-weight: 700; color: var(--accent); }
.pz-hero h1 { margin: 0 0 6px; }
.pz-two { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.pz-trows { display: flex; flex-direction: column; gap: 4px; }
.pz-trow { display: grid; grid-template-columns: minmax(0, 1.4fr) 1fr 48px 30px; gap: 10px; align-items: center; background: none; border: 0; padding: 6px 4px; border-radius: 8px; cursor: pointer; color: var(--ink2); text-align: left; font-size: 14px; }
.pz-trow:hover { background: #ffffff08; }
.pz-bar { display: block; height: 6px; border-radius: 99px; background: #ffffff12; overflow: hidden; }
.pz-bar i { display: block; height: 100%; background: var(--green); border-radius: 99px; }
.pz-src { margin-top: 10px; }
.pz-themes { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; }
.pz-theme { display: flex; flex-direction: column; gap: 4px; text-align: left; background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; color: var(--ink); cursor: pointer; transition: transform .15s; }
.pz-tmeta { margin-top: auto; font-size: 12px; color: var(--ink3); }
.pz-tmeta i { font-style: normal; font-weight: 700; color: var(--ink2); }
.pz-tmeta i.good { color: var(--green); } .pz-tmeta i.bad { color: var(--bad); }
.pz-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 14px; }
.pz-card { display: flex; flex-direction: column; text-align: left; background: var(--bg2); border: 2px solid var(--line); border-radius: 16px; overflow: hidden; padding: 0; color: var(--ink); cursor: pointer; transition: transform .15s; }
.pz-card .pz-mini { border-radius: 0; }
.pz-card.lv0 .pz-mini { filter: grayscale(.7) brightness(.8); }
.pz-card.lv1 { border-color: #c07d4a; } .pz-card.lv2 { border-color: #b9c3cf; } .pz-card.lv3 { border-color: #f2b53a; box-shadow: 0 0 24px -8px #f2b53a; }
.pz-cardin { padding: 12px 14px 14px; display: flex; flex-direction: column; gap: 6px; }
.pz-medal { align-self: flex-start; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .08em; padding: 2px 8px; border-radius: 99px; background: #ffffff14; color: var(--ink2); }
.lv1 .pz-medal { background: #c07d4a33; color: #e5a676; } .lv2 .pz-medal { background: #b9c3cf33; color: #dfe6ee; } .lv3 .pz-medal { background: #f2b53a33; color: var(--accent); }
.pz-rating { font-variant-numeric: tabular-nums; font-size: 18px; }
.pz-delta { font-size: 13px; font-weight: 800; margin-left: 4px; animation: fadeUp .3s ease-out both; }
.pz-delta.up { color: var(--green); } .pz-delta.down { color: var(--bad); }
.pz-sub { margin: -4px 0 10px; }
.pz-dots { display: flex; gap: 4px; flex-wrap: wrap; min-height: 8px; }
.pz-dots i { width: 14px; height: 8px; border-radius: 99px; }
.pz-dots i.ok { background: var(--green); } .pz-dots i.no { background: var(--c-V); }
.pz-meta { margin-top: 12px; }
.pz-tag { cursor: default; }
.pz-foot { margin-top: 22px; }
.pz-rushbar { display: flex; justify-content: space-between; align-items: baseline; margin: 6px 0 4px; }
.pz-clock { font-size: 34px; font-weight: 800; font-variant-numeric: tabular-nums; }
.pz-clock.low { color: var(--bad); }
.pz-score { font-size: 44px; font-weight: 800; color: var(--accent); font-variant-numeric: tabular-nums; }
.pz-runlist { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 12px; }
.pz-runlist span { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 6px; font-size: 13px; font-weight: 800; }
.pz-runlist .ok { background: #34c38f33; color: var(--green); } .pz-runlist .no { background: #ff776933; color: var(--c-V); }
.pz-runlist.big button { border: 0; padding: 4px 8px; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer; }
.pz-runlist button.sel { outline: 2px solid var(--accent); }
.pz-final { display: flex; flex-direction: column; align-items: center; padding: 14px 0; }
.pz-final b { font-size: 64px; line-height: 1.05; font-weight: 800; color: var(--accent); }
.pz-streak { font-variant-numeric: tabular-nums; }
.pz-marks { font-size: 20px; letter-spacing: 2px; min-height: 26px; margin-top: 8px; }
.pz-marks.big { font-size: 28px; }
.pz-cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
.pz-cal button { border: 1px solid var(--line); background: #ffffff08; border-radius: 8px; padding: 4px 0; font-weight: 700; cursor: pointer; display: flex; flex-direction: column; align-items: center; font-size: 13px; }
.pz-cal small { font-size: 10px; color: var(--ink3); font-weight: 600; }
.pz-cal .ok { background: #34c38f33; border-color: #34c38f66; } .pz-cal .late { background: #34c38f18; } .pz-cal .no { background: #ff776922; }
.pz-cal .sel { outline: 2px solid var(--accent); }
.pz-level { font-size: 12px; font-weight: 700; color: var(--accent); }
.pz-count { height: 6px; border-radius: 99px; background: #ffffff12; margin-top: 12px; overflow: hidden; position: relative; }
.pz-count::after { content: ''; position: absolute; inset: 0; transform-origin: left; transform: scaleX(var(--p, 1)); background: var(--accent); }
.pz-blindlog { display: flex; flex-direction: column; gap: 4px; margin-top: 10px; }
.pz-blindlog span { font-size: 14px; color: var(--ink2); } .pz-blindlog .opp b { color: var(--c-D); }
.pz-board.pz-hidden cg-board { background-color: #6f87a644; }
.pz-visline { font-size: 22px; font-weight: 800; letter-spacing: .01em; margin: 8px 0; padding: 10px 12px; background: #ffffff0a; border-radius: 10px; }
.pz-choices { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 10px; }
.pz-choices .btn { font-size: 22px; }
.pz-ask { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; font-size: clamp(60px, 14vw, 140px); font-weight: 800; color: #ffffffd9; text-shadow: 0 4px 24px #000a; z-index: 5; }
.pz-board.pz-ok cg-board { animation: pzOk .35s; } .pz-board.pz-bad cg-board { animation: pzBad .35s; }
@keyframes pzOk { 50% { box-shadow: inset 0 0 0 6px var(--green); } }
@keyframes pzBad { 50% { box-shadow: inset 0 0 0 6px var(--bad); } }
@media (max-width: 860px) {
  .pz-top, .pz-two { grid-template-columns: 1fr; }
  .pz-daily .pz-mini { width: 110px; }
}
`;

export function injectStyles() {
  if (document.getElementById('pz-styles')) return;
  const s = document.createElement('style');
  s.id = 'pz-styles';
  s.textContent = CSS;
  document.head.appendChild(s);
}
