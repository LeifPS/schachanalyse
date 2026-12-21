// Stile der Insights-Ansicht (eigene Datei, damit sich parallele Arbeiten nicht in styles.css stören)
export const CSS = `
.ins { max-width: 1180px; margin: 0 auto; padding: clamp(20px, 3vw, 40px) max(16px, 3vw) 48px; display: flex; flex-direction: column; gap: 16px; animation: fadeUp .35s ease-out both; }
.ins h1 { margin: 0 0 4px; font-size: 26px; letter-spacing: -.01em; }
.ins-ctl { display: flex; flex-direction: column; gap: 8px; align-items: flex-end; }
.ins-hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 340px); gap: 16px; align-items: center; }
.ins-overall { display: flex; gap: 18px; align-items: center; }
.ins-ring { width: 96px; height: 96px; flex: none; }
.ins-big { font-size: 24px; font-weight: 800; letter-spacing: -.01em; }
.ins-sw { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.ins-pill { display: inline-block; border-radius: 999px; padding: 3px 10px; font-size: 12px; font-weight: 700; background: #ffffff12; color: var(--ink2); }
.ins-pill.good { background: #34c38f22; color: var(--green); }
.ins-pill.bad { background: #f0604d22; color: var(--bad); }
.ins-radar svg { width: 100%; height: auto; display: block; }
.ins-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
.ins-cat { text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 6px; transition: border-color .15s, transform .1s; font: inherit; color: inherit; }
.ins-cat:hover { border-color: var(--line2); }
.ins-cat.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.ins-cat:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.ins-cat-top { display: flex; align-items: center; gap: 8px; }
.ins-ic { font-size: 18px; width: 30px; height: 30px; border-radius: 9px; background: #ffffff0d; display: grid; place-items: center; }
.ins-cname { font-weight: 700; flex: 1; }
.ins-score { font-size: 34px; font-weight: 800; line-height: 1.1; letter-spacing: -.02em; }
.ins-score small { font-size: 16px; font-weight: 700; }
.ins-lv { font-size: 13px; color: var(--ink2); font-weight: 600; }
.ins-bar { position: relative; height: 6px; border-radius: 3px; background: var(--line2); margin: 4px 0; }
.ins-bar i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; }
.ins-bar b { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; background: var(--ink3); border-radius: 1px; }
.ins-main { display: flex; justify-content: space-between; gap: 8px; color: var(--ink2); flex-wrap: wrap; }
.ins-trend { font-size: 12px; font-weight: 700; border-radius: 999px; padding: 2px 8px; }
.ins-trend.up { color: var(--green); background: #34c38f1a; }
.ins-trend.down { color: var(--bad); background: #f0604d1a; }
.ins-dhead { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.ins-dhead h3 { margin: 0 0 2px; }
.ins-table { margin-top: 12px; }
.ins-advice { background: #f2b53a12; border: 1px solid #f2b53a33; border-radius: 10px; padding: 10px 14px; color: var(--ink2); margin: 14px 0 0; }
.ins-exs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.ins-ex { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 10px; text-align: left; background: var(--bg3); border: 1px solid var(--line); border-left: 3px solid var(--bad); border-radius: 10px; padding: 10px 12px; cursor: pointer; font: inherit; color: inherit; }
.ins-ex.good { border-left-color: var(--green); }
.ins-ex:hover { border-color: var(--line2); }
.ins-exw { font-weight: 600; }
.ins-exgo { grid-row: 1 / span 2; grid-column: 2; align-self: center; color: var(--accent); font-size: 13px; font-weight: 700; }
.ins-plan-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; flex-wrap: wrap; }
.ins-plan-head h3 { margin: 0 0 2px; }
.ins-weekdone { font-weight: 700; color: var(--accent); font-size: 14px; }
.ins-days { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 10px; margin-top: 12px; }
.ins-day { background: var(--bg3); border: 1px solid var(--line); border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.ins-day.today { border-color: var(--accent); }
.ins-dname { font-weight: 700; display: flex; gap: 8px; align-items: center; }
.ins-task { display: flex; gap: 8px; align-items: flex-start; justify-content: space-between; }
.ins-task label { display: flex; gap: 8px; cursor: pointer; line-height: 1.35; }
.ins-task input { margin-top: 3px; accent-color: var(--accent); width: 16px; height: 16px; flex: none; }
.ins-task.done b { text-decoration: line-through; color: var(--ink3); }
.ins-foot { max-width: 90ch; }
.ins-empty { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 32px 18px; }
.ins-empty .row { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; margin: 8px 0 18px; }
.ins-empty-ic { font-size: 40px; }
.ins-empty p { max-width: 60ch; }
.ins-preview { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; width: 100%; text-align: left; }
.ins-preview div { background: var(--bg3); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; }
@media (max-width: 900px) {
  .ins-hero { grid-template-columns: 1fr; }
  .ins-grid, .ins-preview { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ins-ctl { align-items: flex-start; }
}
@media (max-width: 560px) {
  .ins-grid, .ins-preview, .ins-exs { grid-template-columns: 1fr; }
  .ins-overall { flex-direction: column; align-items: flex-start; }
  .ins-score { font-size: 28px; }
}
`;
