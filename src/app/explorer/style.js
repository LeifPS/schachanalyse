// Styles des Explorers, beim ersten Gebrauch eingefügt (hält src/styles.css frei von Paket-Konflikten)
const CSS = `
.xpage { max-width: 1180px; margin: 0 auto; padding: 8px 4px 40px; }
.xhead h1 { margin: 0 0 6px; font-size: 28px; }
.xhead p.muted { margin: 0 0 18px; max-width: 62ch; }
.xgrid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 440px); gap: 22px; align-items: start; }
@media (max-width: 900px) { .xgrid { grid-template-columns: 1fr; } }
.xboard { width: 100%; max-width: 620px; aspect-ratio: 1; }
.xboard > div { width: 100%; height: 100%; }
.xctl { display: flex; gap: 6px; flex-wrap: wrap; margin: 10px 0; }
.xfen { display: flex; gap: 6px; margin-bottom: 8px; }
.xfen input { flex: 1; background: var(--bg3); border: 1px solid var(--line2); border-radius: 8px; color: var(--ink); padding: 6px 10px; font: 13px ui-monospace, monospace; }
.xfen input.bad { border-color: var(--bad); }
.xpath { line-height: 2; font-size: 14px; }
.xpath b { color: var(--ink3); font-weight: 500; margin-left: 4px; }
.xpm { background: none; border: 0; padding: 2px 4px; border-radius: 6px; cursor: pointer; }
.xpm:hover { background: #ffffff12; }
.xopen { margin-top: 6px; }
.xside { padding: 14px; }
.xsrc { margin: 0 0 12px; flex-wrap: wrap; }
.xsrc button, .xcol button, .xdb button { font-size: 13px; padding: 8px; }
.xbands { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 10px; }
.xbands .chip { min-height: 28px; padding: 3px 10px; font-size: 12px; }
.xtable { display: flex; flex-direction: column; gap: 2px; }
.xrow { display: grid; grid-template-columns: 64px 58px minmax(0, 1fr) auto; gap: 8px; align-items: center; background: none; border: 0; border-radius: 8px; padding: 5px 6px; cursor: pointer; text-align: left; color: var(--ink); }
.xrow.tb { grid-template-columns: 64px minmax(0, 1fr) auto; }
.xrow:hover { background: #ffffff0d; }
.xrow.played { background: #f2b53a1a; }
.xrow.xsum { cursor: default; border-top: 1px solid var(--line); border-radius: 0; margin-top: 4px; padding-top: 8px; color: var(--ink3); }
.xrow.xsum:hover { background: none; }
.xsan { font-weight: 700; }
.xn { font-variant-numeric: tabular-nums; font-size: 13px; display: flex; flex-direction: column; line-height: 1.15; }
.xn small { color: var(--ink3); font-size: 11px; }
.xwdl { display: flex; height: 18px; border-radius: 5px; overflow: hidden; font-size: 10.5px; font-weight: 700; line-height: 18px; }
.xwdl i { font-style: normal; text-align: center; overflow: hidden; white-space: nowrap; }
.xwdl .xw { background: #e9edf2; color: #222; } .xwdl .xd { background: #7d8796; color: #fff; } .xwdl .xb { background: #2a2f38; color: #ddd; }
.xmarks { display: flex; gap: 4px; align-items: center; font-size: 12px; color: var(--ink2); }
.xtag { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; font-weight: 700; white-space: nowrap; }
.xtag.pl { background: var(--accent); color: var(--accent-ink); } .xtag.me { background: var(--accent2); color: #fff; } .xtag.top { background: #34c38f33; color: var(--green); }
.xlink { text-decoration: none; color: var(--accent); }
.xh { margin: 16px 0 6px; font-size: 12px; color: var(--ink3); font-weight: 600; text-transform: uppercase; letter-spacing: .06em; }
.xpad { padding: 4px 6px; margin: 0; }
.xnote { background: #ffffff08; border-radius: 8px; padding: 8px 10px; margin: 0 0 8px; }
#xpane { padding: 10px 12px 16px; }
.xtb { padding: 10px 12px; border-radius: 10px; margin: 0 0 8px; }
.xtb.win, .xres.win { color: var(--green); } .xtb.loss, .xres.loss { color: var(--bad); } .xtb.draw, .xres.draw { color: var(--ink2); }
.xtb.win { background: #34c38f1a; } .xtb.loss { background: #f0604d1a; } .xtb.draw { background: #ffffff0a; }
.xres { font-size: 13px; font-weight: 600; }
.xtip { margin-top: 12px; background: #8b7cff1f; border: 1px solid #8b7cff55; border-radius: 10px; padding: 10px 12px; font-size: 14px; }
.xprac { margin-top: 12px; background: #f2b53a14; border: 1px solid #f2b53a55; border-radius: 10px; padding: 10px 12px; }
.xprac p { margin: 6px 0 10px; }
.xfoot { margin: 14px 0 0; }
.xwait { display: flex; justify-content: center; padding: 30px; }
.xbandtab { overflow-x: auto; }
.xbandtab table { width: 100%; border-collapse: collapse; font-size: 13px; }
.xbandtab th { font-size: 11px; color: var(--ink3); font-weight: 600; text-align: left; padding: 4px; }
.xbandtab td { padding: 6px 4px; border-top: 1px solid var(--line); vertical-align: top; }
.xbandtab td small { display: block; color: var(--ink3); font-size: 11px; }
.xbandtab small.good { color: var(--green); } .xbandtab small.bad { color: var(--bad); }
.xlinkbtn { background: none; border: 0; cursor: pointer; font-weight: 700; padding: 0; }
.xgames { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
.xgames a { text-decoration: none; padding: 4px 6px; border-radius: 6px; } .xgames a:hover { background: #ffffff0d; }
`;
let done = false;
export function injectCss() {
  if (done || typeof document === 'undefined') return;
  done = true;
  const s = document.createElement('style');
  s.id = 'explorer-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}
