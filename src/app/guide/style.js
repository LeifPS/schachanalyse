// Stile der Hilfe und der Tour (eigene Datei statt src/styles.css, wie bei den anderen Bereichen).
export const CSS = `
.gd-page { max-width: 1100px; margin: 0 auto; width: 100%; display: flex; flex-direction: column; gap: 14px; padding: 4px 0 40px; }
.gd-page .card { padding: 18px; }
.gd-page h1 { margin: 2px 0 6px; font-size: 30px; letter-spacing: -.02em; }
.gd-page h3 { margin: 0 0 8px; display: flex; align-items: center; gap: 8px; }
.gd-hero { display: flex; gap: 20px; align-items: center; justify-content: space-between; background: linear-gradient(135deg, #f2b53a14, #8b7cff14 60%, transparent), var(--bg2); }
.gd-hero p { margin: 0; max-width: 640px; }
.gd-hero .btn { flex: none; display: inline-flex; gap: 8px; align-items: center; }
.gd-h { margin: 14px 0 0; font-size: 18px; display: flex; gap: 8px; align-items: center; }
.gd-h .sym { color: var(--accent); }
.gd-first ol, .gd-rt ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 8px; color: var(--ink2); }
.gd-first .sym { color: var(--accent); }
.gd-inl { background: none; border: 0; padding: 0; color: var(--accent); font: inherit; font-weight: 600; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; }
.gd-two { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.gd-rt li { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; }
.gd-rt ol { list-style: none; padding: 0; }
.gd-link { display: inline-flex; align-items: center; gap: 6px; background: var(--surface); border: 1px solid var(--line2); color: var(--ink); border-radius: 8px; padding: 3px 9px; font: inherit; font-size: 13px; cursor: pointer; }
.gd-link:hover { border-color: var(--accent); }
.gd-link svg { width: 15px; height: 15px; color: var(--accent); }
.gd-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.gd-area { display: flex; flex-direction: column; gap: 8px; }
.gd-area p { margin: 0; color: var(--ink2); line-height: 1.5; }
.gd-at { display: flex; gap: 10px; align-items: center; }
.gd-at h3 { margin: 0; }
.gd-at svg { width: 22px; height: 22px; color: var(--accent); flex: none; }
.gd-gain { display: flex; gap: 8px; align-items: flex-start; color: var(--ink) !important; }
.gd-gain .sym { color: var(--green); margin-top: 3px; }
.gd-area .btn { align-self: flex-start; margin-top: auto; }
@media (max-width: 760px) { .gd-two { grid-template-columns: 1fr; } .gd-hero { flex-direction: column; align-items: flex-start; } }

.gd-tour { position: fixed; inset: 0; z-index: 1000; }
.gd-tour.gd-dim { background: rgba(5, 7, 11, .72); }
.gd-spot { position: fixed; border-radius: 12px; box-shadow: 0 0 0 9999px rgba(5, 7, 11, .72), 0 0 0 2px var(--accent); transition: all .25s ease; pointer-events: none; }
.gd-card { position: fixed; background: var(--bg2); border: 1px solid var(--line2); border-radius: var(--r); padding: 18px; box-shadow: 0 18px 50px rgba(0,0,0,.5); transition: top .25s ease, left .25s ease; }
.gd-card h3 { margin: 0 0 6px; font-size: 18px; }
.gd-card p { margin: 0; color: var(--ink2); line-height: 1.5; }
.gd-card .gd-n { font-size: 12px; color: var(--ink3); margin-bottom: 4px; }
.gd-dots { display: flex; gap: 5px; margin: 14px 0 12px; flex-wrap: wrap; }
.gd-dots i { width: 6px; height: 6px; border-radius: 50%; background: var(--line2); }
.gd-dots i.on { background: var(--accent); width: 16px; border-radius: 3px; }
.gd-btns { display: flex; gap: 8px; align-items: center; }
.gd-btns span { flex: 1; }
`;
