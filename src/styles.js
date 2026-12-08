const CSS = `
.rcap{--rcap-bg:#fff;--rcap-fg:#1d1d1f;--rcap-muted:#6e6e73;--rcap-border:#d8d8dc;--rcap-btn:#f2f2f5;--rcap-btn-hover:#e6e6ea;--rcap-ok:#1f9d55;--rcap-stage:radial-gradient(circle at 50% 35%,#fff,#eef0f4 70%);
  box-sizing:border-box;display:inline-flex;flex-direction:column;gap:12px;width:calc(var(--rcap-size) + 36px);padding:18px;
  background:var(--rcap-bg);color:var(--rcap-fg);border:1px solid transparent;border-radius:18px;
  font:13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;outline:none;user-select:none;-webkit-user-select:none}
.rcap-box.rcap--dark,.rcap--dark{--rcap-bg:#0b1020;--rcap-fg:#e8ecff;--rcap-muted:#8790b8;--rcap-border:#1e2747;--rcap-btn:#141b35;--rcap-btn-hover:#1c2547;--rcap-ok:#6ee7b7;--rcap-tile:#2a3358;
  --rcap-stage:radial-gradient(circle at 50% 50%,rgba(99,102,241,.45),transparent 60%),radial-gradient(circle at 50% 120%,#1b2350,#0b1020 70%)}
.rcap.rcap--dark{border-color:var(--rcap-border)}
.rcap-box{--rcap-bg:#fff;--rcap-fg:#1d1d1f;--rcap-muted:#6e6e73;--rcap-border:#d8d8dc;--rcap-btn:#f2f2f5;--rcap-btn-hover:#e6e6ea;--rcap-ok:#1f9d55;--rcap-tile:#dedee6;
  box-sizing:border-box;display:inline-flex;align-items:center;gap:12px;min-width:260px;padding:13px 16px;color:var(--rcap-fg);background:var(--rcap-bg);border:1px solid var(--rcap-border);border-radius:12px;
  box-shadow:0 1px 2px rgba(0,0,0,.05);font:600 14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;user-select:none;-webkit-user-select:none}
.rcap-check{--g:repeating-linear-gradient(90deg,transparent 0 9px,var(--rcap-bg) 9px 10.5px),repeating-linear-gradient(0deg,transparent 0 9px,var(--rcap-bg) 9px 10.5px);
  flex:none;width:30px;height:30px;padding:0;background:var(--g),var(--rcap-tile);border:0;border-radius:6px;cursor:pointer;transition:background .4s}
.rcap-check:focus-visible{outline:2px solid #0071e3;outline-offset:2px}
.rcap-check svg{display:none}
.rcap-box--checked{cursor:default}
.rcap-box--checked .rcap-check{background:var(--g),linear-gradient(90deg,#c91a33 0 33.3%,#00a366 0 66.6%,#0d5cc7 0)}
.rcap-box--busy .rcap-check{animation:rcap-spin .5s ease-in-out infinite}
@keyframes rcap-spin{50%{transform:rotate(90deg) scale(.85)}100%{transform:rotate(180deg)}}
.rcap-panel{position:fixed;z-index:2147483000;box-shadow:0 1px 2px rgba(0,0,0,.06),0 20px 50px rgba(30,40,80,.14)}
.rcap-panel.rcap--dark{box-shadow:0 20px 60px rgba(8,12,40,.55)}
.rcap-panel--inline{position:static}
.rcap-label{flex:1}
.rcap-brand{display:none;align-items:center;gap:4px;font-size:10px;color:var(--rcap-muted);fill:currentColor;letter-spacing:.02em}
.rcap[hidden]{display:none}
.rcap *,.rcap *::before,.rcap *::after{box-sizing:border-box}
.rcap:focus-visible{border-color:rgba(0,113,227,.5)}
.rcap-title{font-weight:600;font-size:15px;letter-spacing:-.01em}
.rcap-stage{position:relative;width:var(--rcap-size);height:var(--rcap-size);border-radius:14px;background:var(--rcap-stage);overflow:hidden}
.rcap-canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
.rcap-canvas:active{cursor:grabbing}
.rcap button{font:inherit;color:inherit;background:var(--rcap-btn);border:1px solid var(--rcap-border);border-radius:6px;cursor:pointer;padding:0}
.rcap button:hover:not(:disabled){background:var(--rcap-btn-hover)}
.rcap button:disabled{opacity:.4;cursor:default}
.rcap-view{position:absolute;right:6px;bottom:6px;display:grid;grid-template-columns:repeat(3,22px);grid-template-rows:repeat(3,22px);gap:2px}
.rcap-view button{font-size:9px;line-height:20px;opacity:.75;background:var(--rcap-bg)}
.rcap-view [data-view=up]{grid-area:1/2}.rcap-view [data-view=left]{grid-area:2/1}.rcap-view [data-view=home]{grid-area:2/2}
.rcap-view [data-view=right]{grid-area:2/3}.rcap-view [data-view=down]{grid-area:3/2}
.rcap-moves{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
.rcap-face{display:flex;flex-direction:column;align-items:stretch;gap:3px}
.rcap-face>span{display:flex;align-items:center;justify-content:center;gap:4px;font-weight:600;font-size:12px}
.rcap-face>span i{width:9px;height:9px;border-radius:2px;background:var(--face);box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}
.rcap-face button{height:30px;font-size:17px;line-height:1;border-bottom:3px solid var(--face)}
.rcap-foot{display:flex;align-items:center;justify-content:space-between;color:var(--rcap-muted);font-size:12px}
.rcap-count{white-space:nowrap;font-variant-numeric:tabular-nums}
.rcap-count--low{color:#e5484d}
.rcap-done{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  color:var(--rcap-ok);font-weight:600;font-size:15px;background:color-mix(in srgb,var(--rcap-bg) 55%,transparent);opacity:0;pointer-events:none;transition:opacity .35s}
.rcap--solved .rcap-done{opacity:1}
.rcap-out{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-weight:600;font-size:15px;background:color-mix(in srgb,var(--rcap-bg) 70%,transparent)}
.rcap--expired .rcap-out{display:flex}
.rcap .rcap-out button{padding:6px 14px;font-size:13px}
.rcap--solved{border-color:var(--rcap-ok)}
.rcap--solved .rcap-view{display:none}
.rcap--keys .rcap-moves{display:none}
.rcap-help{position:relative}
.rcap .rcap-link{background:none;border:0;padding:0;color:var(--rcap-muted);font-size:12px;text-decoration:underline dotted;text-underline-offset:2px}
.rcap .rcap-link:hover:not(:disabled){background:none;color:var(--rcap-fg)}
.rcap-pop{position:absolute;right:-6px;bottom:calc(100% + 6px);z-index:1;width:230px;padding:8px 10px;color:var(--rcap-fg);background:var(--rcap-bg);border:1px solid var(--rcap-border);border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.12);visibility:hidden;opacity:0;transition:opacity .12s,visibility .12s}
.rcap-help:hover .rcap-pop,.rcap-help:focus-within .rcap-pop{visibility:visible;opacity:1}
.rcap-pop ul{margin:0 0 6px;padding-left:16px}
.rcap-pop li{margin:2px 0}
`;

let injected = false;

export function injectStyles() {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const style = document.createElement('style');
  style.dataset.rubiksCaptcha = '';
  style.textContent = CSS;
  document.head.appendChild(style);
}
