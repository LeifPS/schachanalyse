// Eigene Styles der Trainer. Werden zur Laufzeit eingefügt, damit dieses Paket
// die gemeinsame styles.css nicht anfassen muss.
const CSS = `
.trgrid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
.trcard { display: flex; flex-direction: column; gap: 10px; cursor: pointer; transition: transform .18s, border-color .18s, background .18s; animation: fadeUp .35s ease-out both; }
.trcard:hover { transform: translateY(-2px); border-color: var(--line2); }
.trcard.rec { border-color: #f2b53a66; background: linear-gradient(160deg, #f2b53a12, var(--bg2) 55%); }
.trcard.off { opacity: .55; cursor: default; }
.trcard.off:hover { transform: none; }
.trtop { display: flex; align-items: center; gap: 12px; }
.trname { flex: 1; display: flex; flex-direction: column; }
.trname h3 { margin: 0 !important; }
.tric { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; flex: none; background: #ffffff0d; color: var(--ink); }
.tric .ic { width: 22px; height: 22px; }
.tric-advantage { background: #34c38f22; color: var(--green); }
.tric-defense { background: #749bbf26; color: #9cc0e3; }
.tric-blunder { background: #fa412d22; color: #ff8a7a; }
.tric-intuition { background: #8b7cff26; color: #b2a8ff; }
.tric-time { background: #f7c63122; color: var(--c-C); }
.tric-mix { background: #f2b53a22; color: var(--accent); }
.trgoal { margin: 0; color: var(--ink2); flex: 1; }
.trfoot { display: flex; align-items: center; gap: 10px; }
.trfoot > .btn { margin-left: auto; }
.trfoot > .muted { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.trrec { background: #f2b53a33; color: var(--accent-hi); margin: 0; }
.trtrend { font-size: 12px; font-weight: 700; }
.trtrend.up { color: var(--green); } .trtrend.down { color: var(--c-V); }
.trring { width: 52px; height: 52px; flex: none; }
.trring circle { fill: none; stroke-width: 5; }
.trr-bg { stroke: #ffffff12; }
.trr-fg { stroke: var(--accent); stroke-linecap: round; transform: rotate(-90deg); transform-origin: 50% 50%; transition: stroke-dasharray .6s; }
.trring text { fill: var(--ink); font-size: 15px; font-weight: 800; font-family: inherit; }
.trtime .trbars { margin-bottom: 10px; }
.trtime .mbar, .tdone .mbar { grid-template-columns: minmax(130px, 220px) 1fr auto; }
.trhead { display: flex; align-items: center; gap: 12px; margin-top: 12px; }
.trhead .tric { width: 34px; height: 34px; border-radius: 10px; }
.trhead .tric .ic { width: 19px; height: 19px; }
.trbtns { margin-top: 16px; }
.trbar { height: 6px; border-radius: 99px; background: #ffffff12; overflow: hidden; }
.trbar i { display: block; height: 100%; width: 100%; background: var(--accent); border-radius: 99px; }
.trbar.urgent i { background: linear-gradient(90deg, var(--c-F), var(--c-C)); }
.trbar.think i { background: var(--accent2); }
.trclock { font-size: 34px; font-weight: 800; font-variant-numeric: tabular-nums; margin: 10px 0 0; letter-spacing: -.02em; }
.trwin { display: grid; grid-template-columns: auto 1fr auto; gap: 10px; align-items: center; font-size: 13px; color: var(--ink3); margin: 14px 0 6px; }
.trwtrack { position: relative; height: 10px; border-radius: 99px; background: #ffffff12; }
.trwtrack i { position: absolute; inset: 0 auto 0 0; border-radius: 99px; background: linear-gradient(90deg, var(--c-V), var(--c-C) 50%, var(--green)); transition: width .5s; }
.trwtrack b { position: absolute; top: -4px; bottom: -4px; width: 2px; background: var(--ink); border-radius: 2px; opacity: .7; }
.trwnum { color: var(--ink); font-weight: 700; font-variant-numeric: tabular-nums; min-width: 42px; text-align: right; }
.trprog { font-size: 13px; color: var(--ink3); }
.trprog b { color: var(--ink); font-size: 18px; }
.trmoves { color: var(--ink2); word-spacing: 2px; margin: 8px 0; }
.tropts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 14px 0 10px; }
.tropt { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 10px 14px; border-radius: 12px; border: 1px solid var(--line2); background: #ffffff0a; cursor: pointer; font-size: 17px; font-weight: 700; transition: background .15s, border-color .15s, transform .1s; }
.tropt:hover:not(:disabled), .tropt:focus-visible { background: #8b7cff22; border-color: var(--accent2); outline: none; }
.tropt:active:not(:disabled) { transform: translateY(1px); }
.tropt:disabled { cursor: default; }
.troptk { width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; background: #ffffff14; font-size: 12px; color: var(--ink3); }
.tropt.good { border-color: #34c38f66; }
.tropt.bad { border-color: var(--c-F); background: #fa412d1f; }
.tropt.picked { box-shadow: 0 0 0 2px var(--ink) inset; }
.trsession .boardcol { gap: 8px; }
#trBoard { width: 100%; height: 100%; }
`;

let done = false;
export function injectStyles() {
  if (done || typeof document === 'undefined') return;
  done = true;
  const s = document.createElement('style');
  s.dataset.src = 'trainers';
  s.textContent = CSS;
  document.head.appendChild(s);
}
