const CSS = `
.rcap{--rcap-bg:#fff;--rcap-fg:#1d1d1f;--rcap-muted:#6e6e73;--rcap-border:#d8d8dc;--rcap-btn:#f2f2f5;--rcap-btn-hover:#e6e6ea;--rcap-ok:#1f9d55;--rcap-stage:radial-gradient(circle at 50% 40%,#f7f7fa,#e9e9ee);
  box-sizing:border-box;display:inline-flex;flex-direction:column;gap:10px;width:calc(var(--rcap-size) + 28px);padding:14px;
  background:var(--rcap-bg);color:var(--rcap-fg);border:1px solid var(--rcap-border);border-radius:12px;
  font:13px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;outline:none;user-select:none;-webkit-user-select:none}
.rcap--dark{--rcap-bg:#1c1c1f;--rcap-fg:#f2f2f5;--rcap-muted:#9a9aa2;--rcap-border:#34343a;--rcap-btn:#2a2a2f;--rcap-btn-hover:#36363c;--rcap-ok:#3ccf7c;--rcap-stage:radial-gradient(circle at 50% 40%,#2a2a31,#151518)}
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
.rcap-actions{display:flex;gap:6px}
.rcap-actions button{padding:4px 8px;font-size:12px;white-space:nowrap}
.rcap-count{white-space:nowrap}
.rcap-done{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
  color:var(--rcap-ok);font-weight:600;font-size:15px;background:color-mix(in srgb,var(--rcap-bg) 55%,transparent);opacity:0;pointer-events:none;transition:opacity .35s}
.rcap--solved .rcap-done{opacity:1}
.rcap--solved{border-color:var(--rcap-ok)}
.rcap--solved .rcap-view{display:none}
.rcap--keys .rcap-moves,.rcap--buttons .rcap-keys,.rcap--buttons .rcap-hint{display:none}
.rcap-keys{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:6px 10px;font-size:12px;line-height:1.25;color:var(--rcap-muted)}
.rcap-keys>span:nth-child(odd){white-space:nowrap;color:var(--rcap-fg)}
.rcap-keys kbd{display:inline-block;min-width:18px;padding:0 4px;margin-right:3px;text-align:center;font:600 11px/16px ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--rcap-fg);background:var(--rcap-btn);border:1px solid var(--rcap-border);border-bottom:2px solid var(--face,var(--rcap-border));border-radius:4px}
.rcap-hint{position:absolute;left:50%;top:10px;transform:translateX(-50%);padding:3px 9px;border-radius:99px;font-size:11px;white-space:nowrap;color:#fff;background:rgba(0,0,0,.55);pointer-events:none;transition:opacity .2s}
.rcap:focus-within .rcap-hint,.rcap--solved .rcap-hint{opacity:0}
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
