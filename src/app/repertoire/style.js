// Eigene Styles der Repertoire-Werkstatt. Werden beim ersten Öffnen eingefügt,
// damit die gemeinsame styles.css unberührt bleibt.
const CSS = `
#rpBd, #rpTb { width: 100%; height: 100%; }
.rp { display: flex; flex-direction: column; gap: 16px; }
.rp-head { display: flex; flex-wrap: wrap; gap: 14px; justify-content: space-between; align-items: flex-end; }
.rp-head h2 { margin: 0 0 4px; font-size: 26px; letter-spacing: -.01em; }
.rp-side { display: inline-flex; background: var(--bg2); border-radius: 12px; padding: 4px; gap: 4px; }
.rp-side button { border: 0; background: none; color: var(--ink2); font-weight: 700; padding: 8px 16px; border-radius: 9px; cursor: pointer; display: inline-flex; gap: 8px; align-items: center; }
.rp-side button.on { background: var(--surface); color: var(--ink); box-shadow: 0 1px 0 #ffffff14 inset; }
.rp-side i { width: 12px; height: 12px; border-radius: 3px; border: 1px solid var(--line2); }
.rp-side i.w { background: #eef1f6; } .rp-side i.b { background: #0b0d12; }
.rp-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 10px; }
.rp-tile { background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
.rp-tile b { font-size: 22px; font-variant-numeric: tabular-nums; }
.rp-tile span { font-size: 12px; color: var(--ink3); }
.rp-tile .bar { height: 5px; border-radius: 9px; background: #ffffff12; overflow: hidden; margin-top: 6px; }
.rp-tile .bar i { display: block; height: 100%; background: var(--green); border-radius: 9px; }
.rp-tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
.rp-tabs button { background: none; border: 0; padding: 10px 14px; color: var(--ink3); font-weight: 700; cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; white-space: nowrap; display: inline-flex; gap: 6px; align-items: center; }
.rp-tabs button.on { color: var(--ink); border-color: var(--accent); }
.rp-tabs .n { background: var(--accent); color: var(--accent-ink); border-radius: 99px; font-size: 11px; padding: 1px 7px; }
.rp-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.rp-card { background: var(--bg2); border: 1px solid var(--line); border-radius: 14px; padding: 16px; display: flex; flex-direction: column; gap: 8px; text-align: left; color: inherit; }
.rp-card h3 { margin: 0; font-size: 17px; }
.rp-card p { margin: 0; color: var(--ink2); font-size: 14px; }
.rp-card .btn { align-self: flex-start; margin-top: 4px; }
.rp-card.hl { border-color: #f2b53a66; background: linear-gradient(160deg, #f2b53a14, var(--bg2) 60%); }
.rp-list { display: flex; flex-direction: column; gap: 8px; }
.rp-row { background: var(--bg2); border: 1px solid var(--line); border-radius: 12px; padding: 12px 14px; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 14px; align-items: center; }
.rp-row .t { font-weight: 700; }
.rp-row .s { font-size: 13px; color: var(--ink3); }
.rp-row .acts { display: flex; flex-wrap: wrap; gap: 6px; justify-content: flex-end; }
.rp-row .path { font-size: 12.5px; color: var(--ink3); grid-column: 1 / -1; word-break: break-word; }
.rp-row .bad { color: var(--c-V); } .rp-row .ok { color: var(--green); }
.rp-pill { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: #ffffff12; color: var(--ink2); margin-left: 6px; vertical-align: 1px; }
.rp-pill.main { background: #34c38f26; color: var(--green); }
.rp-pill.gap { background: #ff776926; color: var(--c-V); }
.rp-pill.src { background: #8b7cff26; color: var(--accent2); }
.rp-panel { background: var(--bg2); border: 1px solid var(--line); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.rp-panel h4 { margin: 0; font-size: 12px; letter-spacing: .08em; text-transform: uppercase; color: var(--ink3); }
.rp-crumbs { display: flex; flex-wrap: wrap; gap: 2px 4px; font-size: 14px; min-height: 22px; }
.rp-crumbs button { background: none; border: 0; color: var(--ink2); cursor: pointer; padding: 2px 4px; border-radius: 6px; font: inherit; }
.rp-crumbs button:hover { background: #ffffff12; color: var(--ink); }
.rp-crumbs button.cur { background: var(--accent); color: var(--accent-ink); font-weight: 700; }
.rp-crumbs b { color: var(--ink3); font-weight: 600; padding: 2px 0; }
.rp-nav { display: flex; gap: 6px; }
.rp-nav .btn { flex: 1; }
.rp-mv { display: flex; align-items: center; gap: 8px; padding: 7px 10px; border-radius: 10px; background: var(--bg3); }
.rp-mv .san { font-weight: 800; min-width: 52px; cursor: pointer; }
.rp-mv .rp-grow { flex: 1; min-width: 0; font-size: 12.5px; color: var(--ink3); }
.rp-x { display: grid; grid-template-columns: 54px 1fr 46px 34px; gap: 8px; align-items: center; font-size: 13.5px; padding: 4px 6px; border-radius: 8px; }
.rp-x:hover { background: #ffffff08; }
.rp-x .san { font-weight: 800; cursor: pointer; }
.rp-x .wdl { display: flex; height: 14px; border-radius: 4px; overflow: hidden; background: #ffffff10; font-size: 0; }
.rp-x .wdl i:nth-child(1) { background: #e9edf2; } .rp-x .wdl i:nth-child(2) { background: #7a8596; } .rp-x .wdl i:nth-child(3) { background: #10141b; }
.rp-x .pct { text-align: right; color: var(--ink3); font-variant-numeric: tabular-nums; }
.rp-x .add { width: 30px; height: 26px; border-radius: 7px; border: 0; background: #ffffff10; color: var(--ink); cursor: pointer; font-weight: 800; }
.rp-x .add:hover { background: var(--accent); color: var(--accent-ink); }
.rp-x .add.in { background: #34c38f26; color: var(--green); cursor: default; }
.rp-x.mine .san { color: var(--green); }
.rp-note { min-height: 64px; resize: vertical; font-size: 14px; }
.rp-eng { font-size: 13.5px; display: flex; flex-direction: column; gap: 4px; }
.rp-eng div { display: flex; gap: 8px; align-items: center; }
.rp-eng .ev { min-width: 54px; font-weight: 800; font-variant-numeric: tabular-nums; }
.rp-eng .pv { color: var(--ink3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; }
.rp-train .tpanelin { display: flex; flex-direction: column; gap: 10px; }
.rp-prog { height: 6px; border-radius: 9px; background: #ffffff12; overflow: hidden; }
.rp-prog i { display: block; height: 100%; background: var(--green); transition: width .3s; }
.rp-gaps { display: flex; flex-direction: column; gap: 6px; }
.rp-drop { border: 2px dashed var(--line2); border-radius: 12px; padding: 14px; text-align: center; color: var(--ink3); font-size: 14px; }
.rp-drop.over { border-color: var(--accent); color: var(--ink); }
.rp-pgn { min-height: 160px; font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 13px; }
.rp-inline { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.rp-inline select { background: var(--bg3); border: 1px solid var(--line2); color: var(--ink); border-radius: 9px; padding: 8px 10px; font: inherit; }
.rp-empty { text-align: center; padding: 28px 16px; color: var(--ink2); }
.rp-empty h3 { margin: 0 0 6px; color: var(--ink); }
.rp-msg { padding: 10px 12px; border-radius: 10px; background: #ffffff0d; font-size: 14px; }
.rp-msg.good { background: #34c38f22; border-left: 3px solid var(--green); }
.rp-msg.bad { background: #ff776922; border-left: 3px solid var(--c-V); }
.rp-msg.hint { background: #f7c63120; border-left: 3px solid var(--c-C); }
`;

let done = false;
export function injectStyle() {
  if (done || typeof document === 'undefined') return;
  done = true;
  const s = document.createElement('style');
  s.id = 'rp-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}
