// Gestaltung für Review 2.0. Wird beim Start als <style> eingefügt, damit das
// Paket keine gemeinsame CSS-Datei anfassen muss.
export const CSS = `
.r2-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 700; margin: 2px 0 8px; }
.r2-card, .r2-take, .r2-sec { border-top: 1px solid var(--line); margin-top: 12px; padding-top: 10px; }
.r2-sec:first-child { border-top: 0; margin-top: 4px; }
.r2-area { display: grid; grid-template-columns: 118px minmax(0, 1fr) 30px; align-items: center; gap: 4px 10px; padding: 4px 0; font-size: 14px; }
.r2-area.none { opacity: .55; }
.r2-aname { color: var(--ink2); }
.r2-bar { height: 8px; border-radius: 99px; background: #ffffff10; overflow: hidden; }
.r2-bar i { display: block; height: 100%; border-radius: 99px; transition: width .5s ease; }
.r2-bar .g-S { background: var(--c-S); } .r2-bar .g-A { background: var(--c-A); } .r2-bar .g-B { background: var(--c-B); }
.r2-bar .g-C { background: var(--c-C); } .r2-bar .g-D { background: var(--c-D); } .r2-bar .g-F { background: var(--c-F); }
.r2-sc { font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
.r2-det { grid-column: 2 / 4; font-size: 12px; margin-top: -3px; }
.r2-take ul, .r2-why ul, .r2-rlist { margin: 0; padding-left: 18px; }
.r2-take li { margin: 4px 0; font-size: 14px; line-height: 1.45; }
.r2-take li.link { cursor: pointer; text-decoration: underline dotted #ffffff40; text-underline-offset: 3px; }
.r2-take li.link:hover { color: #fff; }
.r2-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.r2-moms { display: flex; flex-direction: column; gap: 4px; }
.r2-mom { display: grid; grid-template-columns: 20px auto minmax(0, 1fr) auto; align-items: center; gap: 10px; background: #ffffff08; border: 1px solid transparent; border-radius: 8px; padding: 8px 10px; cursor: pointer; text-align: left; }
.r2-mom:hover { background: #ffffff12; } .r2-mom.cur { border-color: var(--accent); }
.r2-mmv { font-weight: 700; white-space: nowrap; }
.r2-mk { font-size: 13px; color: var(--ink2); overflow: hidden; text-overflow: ellipsis; }
.r2-sw { font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
.r2-nav { display: flex; justify-content: space-between; margin-top: 8px; }
.r2-check input { width: auto; min-height: 0; flex: none; margin: 0; accent-color: var(--accent); }
.r2-check { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--ink2); margin-top: 10px; cursor: pointer; }
.r2-labs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.r2-lab { font-size: 12px; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: #ffffff12; }
.r2-lab.crit { color: #ffcf6e; background: #f2b53a22; } .r2-lab.trk { color: #c3b9ff; background: #8b7cff22; } .r2-lab.turn { color: #ff9a8f; background: #ff776922; }
.r2-cbtns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.r2-cbtns .btn[disabled] { opacity: .45; cursor: default; }
.r2-why { margin-top: 10px; background: #ffffff0a; border-left: 3px solid var(--accent2); border-radius: 8px; padding: 10px 12px; font-size: 14px; line-height: 1.5; animation: fadeUp .25s ease-out both; }
.r2-ws + .r2-ws { margin-top: 8px; }
.r2-ws b { display: block; color: #fff; font-size: 13px; margin-bottom: 2px; }
.r2-why .muted.small { margin-top: 8px; font-size: 11px; }
.mv .r2-crit, .mv .r2-trk { width: 6px; height: 6px; border-radius: 50%; flex: none; margin-left: -2px; }
.r2-crit { background: var(--accent); } .r2-trk { background: var(--accent2); }
.r2-retry .r2-h { margin-bottom: 4px; }
.r2-retry p { margin: 6px 0; font-size: 14px; }
.r2-msg { border-radius: 8px; padding: 8px 10px; font-size: 14px; font-weight: 600; margin-top: 6px; }
.r2-msg.good { background: #34c38f22; color: #7be3b8; border-left: 3px solid var(--green); }
.r2-msg.bad { background: #ff776922; border-left: 3px solid var(--c-V); }
.r2-msg.try { background: #f7c63118; border-left: 3px solid var(--c-C); }
.r2-msg.wait { background: #ffffff0d; color: var(--ink2); }
.r2-dots { display: flex; gap: 5px; margin: 4px 0 2px; }
.r2-dots i { width: 10px; height: 10px; border-radius: 50%; background: #ffffff1a; }
.r2-dots i.cur { background: var(--accent); } .r2-dots i.yes { background: var(--green); } .r2-dots i.no { background: var(--c-V); }
.r2-accs { display: flex; align-items: center; justify-content: center; gap: 18px; margin: 10px 0; }
.r2-accs > div { display: flex; flex-direction: column; align-items: center; background: #ffffff0d; border-radius: 10px; padding: 8px 16px; }
.r2-accs b { font-size: 26px; font-variant-numeric: tabular-nums; }
.r2-arrow { font-size: 22px; color: var(--ink3); }
.ok { color: #7be3b8; }
.r2-rlist { list-style: none; padding: 0; margin: 6px 0 0; font-size: 14px; }
.r2-rlist li { display: flex; align-items: center; gap: 6px; padding: 3px 0; }
.ctl.on { background: var(--accent); } .ctl.on svg { fill: var(--accent-ink); }
@media (max-width: 520px) { .r2-area { grid-template-columns: 96px minmax(0, 1fr) 28px; } .r2-mom { grid-template-columns: 20px auto minmax(0, 1fr); } .r2-sw { display: none; } }
`;
