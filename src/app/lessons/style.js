// Gestaltung der Lektionen. Liegt im eigenen Ordner und wird beim Start eingefügt,
// damit die gemeinsame styles.css unberührt bleibt.
const CSS = `
.lpage { max-width: 1080px; margin: 0 auto; }
.lhead { display: flex; justify-content: space-between; align-items: flex-end; gap: 20px; flex-wrap: wrap; }
.lhead h1 { margin: 0 0 6px; font-size: clamp(24px, 3vw, 32px); letter-spacing: -.02em; }
.lhead p { margin: 0; max-width: 60ch; }
.lrec { display: grid; grid-template-columns: auto 1fr auto; gap: 16px; align-items: center; text-align: left; cursor: pointer; color: inherit; font: inherit;
  background: linear-gradient(120deg, #f2b53a1c, #8b7cff14 70%), var(--bg2); border-color: #f2b53a55; transition: transform .15s, border-color .15s; }
.lrec:hover { transform: translateY(-2px); border-color: var(--accent); }
.lrec small { color: var(--accent); font-weight: 700; letter-spacing: .08em; font-size: 11px; }
.lrec h3 { margin: 2px 0 4px; font-size: 19px; }
.lrec p { margin: 0; }
.lrec-ic { width: 58px; height: 58px; border-radius: 16px; display: grid; place-items: center; font-size: 32px; background: #f2b53a22; color: var(--accent); }
.lchap { margin-top: 18px; }
.lchap-head { display: flex; gap: 18px; align-items: center; margin-bottom: 12px; }
.lchap-head img { width: 112px; height: 112px; border-radius: 18px; object-fit: cover; flex: none; border: 1px solid var(--line2); box-shadow: 0 10px 30px -14px var(--lc); }
.lchap-head small { color: var(--lc); font-weight: 800; letter-spacing: .1em; font-size: 11px; }
.lchap-head h2 { margin: 2px 0 4px; font-size: 22px; }
.lchap-head p { margin: 0; max-width: 62ch; }
.lgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px; }
.lcard { position: relative; display: grid; grid-template-columns: auto 1fr; gap: 12px; padding-right: 74px !important; align-items: center; text-align: left; padding: 14px; border-radius: var(--r);
  background: var(--bg2); border: 1px solid var(--line); color: inherit; font: inherit; cursor: pointer; transition: transform .15s, border-color .15s, background .15s; }
.lcard:hover:not(:disabled) { transform: translateY(-2px); border-color: var(--lc); }
.lcard:disabled { opacity: .5; cursor: default; }
.lcard.done { background: linear-gradient(90deg, color-mix(in srgb, var(--lc) 10%, transparent), transparent 60%), var(--bg2); }
.lnum { position: absolute; left: 6px; top: 5px; font-size: 10.5px; font-weight: 800; color: var(--ink3); }
.lstate { position: absolute; right: 12px; top: 12px; }
.lic { width: 42px; height: 42px; border-radius: 12px; display: grid; place-items: center; font-size: 24px; background: color-mix(in srgb, var(--lc) 18%, transparent); color: var(--lc); }
.lbody { display: flex; flex-direction: column; gap: 2px; }
.lbody b { font-size: 15px; }
.lmeta { font-size: 11.5px; color: var(--ink3); font-weight: 600; margin-top: 2px; }
.lpill { font-size: 11px; font-weight: 700; color: var(--ink3); border: 1px solid var(--line2); border-radius: 99px; padding: 2px 8px; white-space: nowrap; }
.lstars { display: inline-flex; gap: 1px; }
.lstar { width: 16px; height: 16px; fill: #ffffff1f; }
.lstar.on { fill: var(--accent); }
.lbigstars .lstar { width: 44px; height: 44px; }
.lbigstars { margin: 8px 0 10px; }
.lbigstars .lstar.on { animation: lpop .5s cubic-bezier(.3,1.6,.5,1) both; }
.lbigstars .lstar:nth-child(2) { animation-delay: .12s; } .lbigstars .lstar:nth-child(3) { animation-delay: .24s; }
@keyframes lpop { from { transform: scale(.3); opacity: 0; } }
#lboard { width: 100%; height: 100%; }
.lplayer .panel { max-height: none; }
.lsteph { margin: 14px 0 0; font-size: 17px; }
.ltext { color: var(--ink2); }
.ltext p { margin: 10px 0; }
.ltext b { color: var(--ink); }
.ltext ul { margin: 8px 0; padding-left: 20px; }
.ltext li { margin: 4px 0; }
.lclose { width: 32px; height: 32px; }
.lact { margin-top: 18px; }
.lopts { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.lopt { text-align: left; padding: 11px 14px; border-radius: 10px; background: #ffffff0a; border: 1px solid var(--line2); color: var(--ink); font: inherit; cursor: pointer; transition: background .15s, border-color .15s; }
.lopt:hover:not(:disabled) { background: #ffffff14; }
.lopt.ok { border-color: var(--green); background: #34c38f1f; }
.lopt.no { border-color: var(--c-V); background: #ff77691f; }
.lopt:disabled { cursor: default; }
.lgoal { margin-top: 12px; padding: 10px 12px; border-radius: 10px; background: #8b7cff17; border-left: 3px solid var(--accent2); display: flex; flex-direction: column; gap: 4px; }
.lthink { animation: blink .8s infinite alternate; }
.ltake { margin-top: 14px; text-align: left; }
.ltake h3 { margin: 0 0 6px; font-size: 15px; }
.ltake ul { margin: 0; padding-left: 20px; color: var(--ink2); }
.lfinish { max-width: 620px; }
@media (max-width: 760px) {
  .lchap-head img { width: 76px; height: 76px; border-radius: 14px; }
  .lrec { grid-template-columns: auto 1fr; }
  .lrec .btn { grid-column: 1 / -1; }
  .lgrid { grid-template-columns: 1fr; }
}
`;

export function injectStyles() {
  if (document.getElementById('lessons-css')) return;
  const s = document.createElement('style');
  s.id = 'lessons-css';
  s.textContent = CSS;
  document.head.appendChild(s);
}
