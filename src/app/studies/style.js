// Stile der Studien (eigene Datei statt src/styles.css, wegen paralleler Arbeit).
const CSS = `
.st-page { max-width: 1280px; margin: 0 auto; width: 100%; padding-bottom: 40px; }
.st-head { display: flex; justify-content: space-between; gap: 16px; align-items: flex-end; flex-wrap: wrap; margin-bottom: 16px; }
.st-head h1 { margin: 0 0 4px; }
.st-acts { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.st-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 12px; }
.st-card { display: flex; flex-direction: column; gap: 4px; text-align: left; padding: 16px; cursor: pointer; color: var(--ink); font: inherit; transition: transform .15s, border-color .15s; }
.st-card:hover { transform: translateY(-2px); border-color: var(--line2); }
.st-card b { font-size: 16px; }
.st-empty { padding: 24px; }
.st-bar { display: flex; gap: 12px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
.st-name { flex: 1; min-width: 160px; font: inherit; font-size: 20px; font-weight: 700; background: transparent; color: var(--ink); border: 1px solid transparent; border-radius: 8px; padding: 4px 8px; }
.st-name:hover, .st-name:focus { border-color: var(--line2); background: var(--bg3); outline: none; }
.st-main { display: grid; grid-template-columns: 220px minmax(300px, 600px) minmax(260px, 1fr); gap: 16px; align-items: start; }
.st-chs { padding: 12px; }
.st-chs ol { list-style: none; margin: 8px 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
.st-chs li { display: flex; align-items: center; border-radius: 8px; }
.st-chs li.on { background: var(--bg3); }
.st-chs li > button { flex: 1; text-align: left; background: none; border: 0; color: var(--ink2); padding: 7px 8px; cursor: pointer; font: inherit; font-size: 14px; }
.st-chs li.on > button { color: var(--ink); font-weight: 600; }
.st-chs .iconbtn { width: 26px; height: 26px; font-size: 13px; }
.st-add summary { list-style: none; cursor: pointer; display: inline-flex; }
.st-add summary::-webkit-details-marker { display: none; }
.st-addbox { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
.st-addbox textarea, .st-node textarea { width: 100%; background: var(--bg3); color: var(--ink); border: 1px solid var(--line2); border-radius: 8px; padding: 8px; font: inherit; font-size: 13px; resize: vertical; box-sizing: border-box; }
.st-board { width: 100%; aspect-ratio: 1; }
.st-ctl { justify-content: center; margin-top: 8px; }
.st-side { padding: 12px; display: flex; flex-direction: column; gap: 10px; max-height: calc(100dvh - 140px); }
.st-moves { overflow-y: auto; min-height: 120px; flex: 1; line-height: 1.9; font-size: 14px; }
.st-mv { cursor: pointer; padding: 2px 5px; border-radius: 5px; white-space: nowrap; }
.st-mv i { font-style: normal; color: var(--ink3); margin-right: 3px; }
.st-mv:hover { background: var(--bg3); }
.st-mv.on { background: var(--accent); color: var(--accent-ink); }
.st-mv.on i { color: inherit; }
.st-nagt { color: var(--accent2); margin-left: 1px; }
.st-mv.on .st-nagt { color: inherit; }
.st-arr { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: #00cd9c; margin-left: 2px; vertical-align: super; }
.st-cmt { display: inline; color: #9fd8ff; font-size: 13px; margin: 0 4px; }
.st-var { margin: 2px 0 2px 14px; padding-left: 8px; border-left: 2px solid var(--line2); font-size: 13px; }
.st-node { border-top: 1px solid var(--line); padding-top: 10px; display: flex; flex-direction: column; gap: 8px; }
.st-nags { display: flex; gap: 4px; flex-wrap: wrap; }
.st-nag { min-width: 34px; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--line2); background: var(--bg3); color: var(--ink); cursor: pointer; font-weight: 700; }
.st-nag.on { background: var(--accent2); border-color: var(--accent2); color: #fff; }
.st-nodeacts { display: flex; gap: 6px; flex-wrap: wrap; }
@media (max-width: 1100px) { .st-main { grid-template-columns: minmax(280px, 1fr) minmax(260px, 1fr); } .st-chs { grid-column: 1 / -1; } }
@media (max-width: 760px) { .st-main { grid-template-columns: 1fr; } .st-side { max-height: none; } }
`;
let done = false;
export function injectStudyStyles() {
  if (done) return;
  done = true;
  const s = document.createElement('style');
  s.textContent = CSS;
  document.head.appendChild(s);
}
