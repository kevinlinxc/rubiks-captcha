const CSS = `
.ccap{--ccap-bg:#fff;--ccap-fg:#1d1d1f;--ccap-muted:#6e6e73;--ccap-border:#d8d8dc;--ccap-btn:#f2f2f5;--ccap-btn-hover:#e6e6ea;--ccap-ok:#1f9d55;--ccap-stage:radial-gradient(circle at 50% 35%,#fff,#eef0f4 70%);
  box-sizing:border-box;display:inline-flex;flex-direction:column;gap:12px;width:calc(var(--ccap-size) + 36px);padding:18px;
  background:var(--ccap-bg);color:var(--ccap-fg);border:1px solid transparent;border-radius:18px;
  font:13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;outline:none;user-select:none;-webkit-user-select:none}
.ccap-box.ccap--dark,.ccap--dark{--ccap-bg:#0b1020;--ccap-fg:#e8ecff;--ccap-muted:#8790b8;--ccap-border:#1e2747;--ccap-btn:#141b35;--ccap-btn-hover:#1c2547;--ccap-ok:#6ee7b7;--ccap-tile:#2a3358;
  --ccap-stage:radial-gradient(circle at 50% 50%,rgba(99,102,241,.45),transparent 60%),radial-gradient(circle at 50% 120%,#1b2350,#0b1020 70%)}
.ccap.ccap--dark{border-color:var(--ccap-border)}
.ccap-box{--ccap-bg:#fff;--ccap-fg:#1d1d1f;--ccap-muted:#6e6e73;--ccap-border:#d8d8dc;--ccap-btn:#f2f2f5;--ccap-btn-hover:#e6e6ea;--ccap-ok:#1f9d55;--ccap-tile:#dedee6;
  box-sizing:border-box;display:inline-flex;align-items:center;gap:12px;min-width:260px;padding:13px 16px;color:var(--ccap-fg);background:var(--ccap-bg);border:1px solid var(--ccap-border);border-radius:12px;
  box-shadow:0 1px 2px rgba(0,0,0,.05);font:600 14px/1.3 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;user-select:none;-webkit-user-select:none}
.ccap-check{--g:repeating-linear-gradient(90deg,transparent 0 9px,var(--ccap-bg) 9px 10.5px),repeating-linear-gradient(0deg,transparent 0 9px,var(--ccap-bg) 9px 10.5px);
  flex:none;width:30px;height:30px;padding:0;background:var(--g),var(--ccap-tile);border:0;border-radius:6px;cursor:pointer;transition:background .4s}
.ccap-check:focus-visible{outline:2px solid #0071e3;outline-offset:2px}
.ccap-check svg{display:none}
.ccap-box--checked{cursor:default}
.ccap-box--checked .ccap-check{background:var(--g),linear-gradient(90deg,#c91a33 0 33.3%,#00a366 0 66.6%,#0d5cc7 0)}
.ccap-box--busy .ccap-check{animation:ccap-press .45s cubic-bezier(.3,.7,.4,1) both}
@keyframes ccap-press{35%{transform:scale(.7)}75%{transform:scale(1.12)}100%{transform:none}}
.ccap-panel{position:fixed;z-index:2147483000;box-shadow:0 1px 2px rgba(0,0,0,.06),0 20px 50px rgba(30,40,80,.14)}
.ccap-panel.ccap--dark{box-shadow:0 20px 60px rgba(8,12,40,.55)}
.ccap-panel--inline{position:static}
.ccap-label{flex:1}
.ccap-brand{display:none;align-items:center;gap:4px;font-size:10px;color:var(--ccap-muted);fill:currentColor;letter-spacing:.02em}
.ccap[hidden]{display:none}
.ccap *,.ccap *::before,.ccap *::after{box-sizing:border-box}
.ccap:focus-visible{border-color:rgba(0,113,227,.5)}
.ccap-title{font-weight:600;font-size:15px;letter-spacing:-.01em}
.ccap-stage{position:relative;width:var(--ccap-size);height:var(--ccap-size);border-radius:14px;background:var(--ccap-stage);overflow:hidden}
.ccap-canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none}
.ccap-canvas:active{cursor:grabbing}
.ccap button{font:inherit;color:inherit;background:var(--ccap-btn);border:1px solid var(--ccap-border);border-radius:6px;cursor:pointer;padding:0}
.ccap button:hover:not(:disabled){background:var(--ccap-btn-hover)}
.ccap button:disabled{opacity:.4;cursor:default}
.ccap-orbit{position:absolute;right:10px;bottom:10px;color:var(--ccap-muted);opacity:.7;pointer-events:none;transition:opacity .3s}
.ccap-moves{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
.ccap-face{display:flex;flex-direction:column;align-items:stretch;gap:3px}
.ccap-face>span{display:flex;align-items:center;justify-content:center;gap:4px;font-weight:600;font-size:12px}
.ccap-face>span i{width:9px;height:9px;border-radius:2px;background:var(--face);box-shadow:inset 0 0 0 1px rgba(0,0,0,.25)}
.ccap-face button{height:30px;font-size:17px;line-height:1;border-bottom:3px solid var(--face)}
.ccap-foot{display:flex;align-items:center;justify-content:space-between;color:var(--ccap-muted);font-size:12px}
.ccap-count{white-space:nowrap;font-variant-numeric:tabular-nums}
.ccap-count--low{color:#e5484d}
.ccap-done{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  color:var(--ccap-ok);font-weight:600;font-size:15px;background:color-mix(in srgb,var(--ccap-bg) 55%,transparent);opacity:0;pointer-events:none;transition:opacity .35s}
.ccap--solved .ccap-done{opacity:1}
.ccap-out{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;font-weight:600;font-size:15px;background:color-mix(in srgb,var(--ccap-bg) 70%,transparent)}
.ccap--expired .ccap-out{display:flex}
.ccap .ccap-out button{padding:6px 14px;font-size:13px}
.ccap--solved{border-color:var(--ccap-ok)}
.ccap--solved .ccap-orbit,.ccap--expired .ccap-orbit{opacity:0}
.ccap--keys .ccap-moves{display:none}
.ccap-help{position:relative}
.ccap .ccap-link{background:none;border:0;padding:0;color:var(--ccap-muted);font-size:12px;text-decoration:underline dotted;text-underline-offset:2px}
.ccap .ccap-link:hover:not(:disabled){background:none;color:var(--ccap-fg)}
.ccap-pop{position:absolute;right:-6px;bottom:calc(100% + 6px);z-index:1;width:230px;padding:8px 10px;color:var(--ccap-fg);background:var(--ccap-bg);border:1px solid var(--ccap-border);border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.12);visibility:hidden;opacity:0;transition:opacity .12s,visibility .12s}
.ccap-help:hover .ccap-pop,.ccap-help:focus-within .ccap-pop{visibility:visible;opacity:1}
.ccap-pop ul{margin:0 0 6px;padding-left:16px}
.ccap-pop li{margin:2px 0}
`;

let injected = false;

export function injectStyles() {
  if (injected || typeof document === 'undefined') return;
  injected = true;
  const style = document.createElement('style');
  style.dataset.cubeCaptcha = '';
  style.textContent = CSS;
  document.head.appendChild(style);
}
