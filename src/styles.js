const CSS = `
.rcap{--rcap-bg:#fff;--rcap-fg:#1d1d1f;--rcap-muted:#6e6e73;--rcap-border:#d8d8dc;--rcap-btn:#f2f2f5;--rcap-btn-hover:#e6e6ea;--rcap-ok:#1f9d55;--rcap-stage:radial-gradient(circle at 50% 40%,#f7f7fa,#e9e9ee);
  box-sizing:border-box;display:inline-flex;flex-direction:column;gap:10px;width:calc(var(--rcap-size) + 28px);padding:14px;
  background:var(--rcap-bg);color:var(--rcap-fg);border:1px solid var(--rcap-border);border-radius:12px;
  font:13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;outline:none;user-select:none;-webkit-user-select:none}
.rcap-box.rcap--dark,.rcap--dark{--rcap-bg:#1c1c1f;--rcap-fg:#f2f2f5;--rcap-muted:#9a9aa2;--rcap-border:#34343a;--rcap-btn:#2a2a2f;--rcap-btn-hover:#36363c;--rcap-ok:#3ccf7c;--rcap-stage:radial-gradient(circle at 50% 40%,#2a2a31,#151518)}
.rcap-box{--rcap-bg:#fff;--rcap-fg:#1d1d1f;--rcap-muted:#6e6e73;--rcap-border:#d8d8dc;--rcap-btn:#f2f2f5;--rcap-btn-hover:#e6e6ea;--rcap-ok:#1f9d55;--rcap-stage:radial-gradient(circle at 50% 40%,#f7f7fa,#e9e9ee);
  box-sizing:border-box;display:inline-flex;align-items:center;gap:12px;min-width:260px;padding:13px 16px;color:var(--rcap-fg);background:var(--rcap-bg);border:1px solid var(--rcap-border);border-radius:6px;
  box-shadow:0 1px 3px rgba(0,0,0,.06);font:14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;user-select:none;-webkit-user-select:none}
.rcap-check{flex:none;display:grid;place-items:center;width:26px;height:26px;padding:0;color:var(--rcap-ok);background:var(--rcap-bg);border:2px solid var(--rcap-border);border-radius:4px;cursor:pointer}
.rcap-check:focus-visible{outline:2px solid #0071e3;outline-offset:2px}
.rcap-check svg{opacity:0;transform:scale(.5);transition:opacity .2s,transform .2s}
.rcap-box--checked{cursor:default}
.rcap-box--checked .rcap-check{border-color:transparent}
.rcap-box--checked .rcap-check svg{opacity:1;transform:none}
.rcap-box--busy .rcap-check{border-radius:50%;border-color:#0071e3 transparent #0071e3 #0071e3;animation:rcap-spin .6s linear infinite}
@keyframes rcap-spin{to{transform:rotate(360deg)}}
.rcap-panel{position:fixed;z-index:2147483000;box-shadow:0 10px 30px rgba(0,0,0,.18)}
.rcap-panel--inline{position:static;box-shadow:none}
.rcap-label{flex:1}
.rcap-brand{display:none;align-items:center;gap:4px;font-size:10px;color:var(--rcap-muted);fill:currentColor;letter-spacing:.02em}
.rcap[hidden]{display:none}
.rcap *,.rcap *::before,.rcap *::after{box-sizing:border-box}
.rcap:focus-visible{box-shadow:0 0 0 3px rgba(0,113,227,.35)}
.rcap-title{font-weight:600;font-size:14px}
.rcap-stage{position:relative;width:var(--rcap-size);height:var(--rcap-size);border-radius:8px;background:var(--rcap-stage);overflow:hidden}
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
.rcap-count{white-space:nowrap}
.rcap-done{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  color:var(--rcap-ok);font-weight:600;font-size:15px;background:color-mix(in srgb,var(--rcap-bg) 55%,transparent);opacity:0;pointer-events:none;transition:opacity .35s}
.rcap--solved .rcap-done{opacity:1}
.rcap--solved{border-color:var(--rcap-ok)}
.rcap--solved .rcap-view{display:none}
.rcap--keys .rcap-moves{display:none}
.rcap-count{white-space:nowrap}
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
