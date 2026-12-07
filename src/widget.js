import {
  DEFAULT_SCRAMBLE_LENGTH,
  FACES,
  applyMove,
  applyMoves,
  createSolvedCube,
  generateScramble,
  inLayer,
  invertMove,
  isSolved,
  parseMove,
} from './core.js';
import { createRenderer, STICKER_HEX } from './gl.js';
import { injectStyles } from './styles.js';

const FACE_NAMES = { U: 'top', D: 'bottom', L: 'left', R: 'right', F: 'front', B: 'back' };
const FACE_ORDER = ['U', 'F', 'R', 'D', 'B', 'L'];
const TURN_MS = 170;
const FAST_TURN_MS = 80;
const VIEW_MS = 260;
const CAM_DIST = 11;
const MODE_KEY = 'rubiks-captcha-controls';

const ease = (t) => t * t * (3 - 2 * t);

// Camera orientation is a quaternion [x, y, z, w], so the view can orbit
// freely in every direction with no pole to get stuck on.
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qaxis = (v, a) => [...v.map((x) => x * Math.sin(a / 2)), Math.cos(a / 2)];
const qnorm = (q) => q.map((x) => x / Math.hypot(...q));
const qrot = ([x, y, z, w], v) => {
  const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0]];
};
const slerp = (a, b, t) => {
  let d = a.reduce((s, x, i) => s + x * b[i], 0);
  if (d < 0) (b = b.map((x) => -x)), (d = -d);
  if (d > 0.9995) return qnorm(a.map((x, i) => x + (b[i] - x) * t));
  const th = Math.acos(d), s = Math.sin(th);
  return a.map((x, i) => (x * Math.sin((1 - t) * th) + b[i] * Math.sin(t * th)) / s);
};
const HOME = qmul(qaxis([0, 1, 0], Math.PI / 5), qaxis([1, 0, 0], -Math.PI / 6));

function savedMode() {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === 'keyboard' || saved === 'buttons') return saved;
  } catch {}
}
const plural = (n) => `${n} move${n === 1 ? '' : 's'}`;

export function renderCaptcha(target, options = {}) {
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error('rubiks-captcha: target element not found');
  return new RubiksCaptcha(root, options);
}

export class RubiksCaptcha {
  constructor(root, options = {}) {
    this.opts = {
      scrambleLength: DEFAULT_SCRAMBLE_LENGTH,
      inputName: 'rubiks-captcha-response',
      theme: 'light',
      size: 260,
      keyboard: true,
      controls: 'keyboard',
      cameraControls: false,
      ...options,
    };
    this.opts.controls = savedMode() ?? this.opts.controls;
    this.root = root;
    this.view = HOME;
    this._tasks = new Set();
    this._raf = 0;
    this._reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
    injectStyles();
    this._buildDom();
    const solved = createSolvedCube();
    this.gl = createRenderer(this.canvas, solved.cubies);
    if (this.gl) {
      this.gl.resize(Math.round(this.opts.size * Math.min(devicePixelRatio || 1, 2)));
      this.gl.onRestore = () => this._requestFrame();
    } else {
      this.el.querySelector('.rcap-stage').textContent = 'This check needs WebGL, which this browser has turned off.';
    }
    this._bindEvents();
    this._start(this.opts.scramble);
  }

  reset() {
    if (this.solved) return;
    this._cancelTurns();
    this.moves = [];
    this.cube = applyMoves(createSolvedCube(), this.scramble);
    this._changed();
  }

  setChallenge({ scramble, token } = {}) {
    this.opts.token = token;
    this._start(scramble);
  }

  turn(move) {
    parseMove(move);
    if (this.solved) return;
    this.queue.push(move);
    this._pump();
  }

  undo() {
    if (this.solved) return;
    this.queue.push(null);
    this._pump();
  }

  /** "keyboard" or "buttons". `remember` saves it as this browser's preference. */
  setControls(mode, remember = false) {
    this.opts.controls = mode === 'buttons' ? 'buttons' : 'keyboard';
    this.el.classList.toggle('rcap--buttons', mode === 'buttons');
    this.el.classList.toggle('rcap--keys', mode !== 'buttons');
    this.modeBtn.textContent = mode === 'buttons' ? 'Use keyboard' : 'Use buttons';
    if (remember) {
      try {
        localStorage.setItem(MODE_KEY, this.opts.controls);
      } catch {}
    }
  }

  getResponse() {
    if (!this.solved) return null;
    return { token: this.opts.token ?? null, scramble: this.scramble, moves: [...this.moves] };
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    this._unbind();
    this.gl?.dispose();
    this.el.remove();
  }

  _start(scramble) {
    this.scramble = scramble ? [...scramble] : generateScramble(this.opts.scrambleLength);
    this.scramble.forEach(parseMove);
    this.solved = false;
    this.queue = [];
    this.el.classList.remove('rcap--solved');
    this.input.value = '';
    this.reset();
  }

  _cancelTurns() {
    this.queue = [];
    if (this.active) this._tasks.delete(this.active.task);
    this.active = null;
  }

  _pump() {
    if (this.active || this.solved) return;
    while (this.queue.length) {
      const next = this.queue.shift();
      const undo = next === null;
      if (undo && !this.moves.length) continue;
      const move = undo ? invertMove(this.moves.at(-1)) : next;
      const { normal, sign } = parseMove(move);
      const ms = this._reduced?.matches ? 0 : this.queue.length > 2 ? FAST_TURN_MS : TURN_MS;
      const anim = { normal, angle: 0, test: (c) => inLayer(c, move) };
      this.active = { anim };
      this.active.task = this._animate(
        ms,
        (t) => (anim.angle = (sign * Math.PI * ease(t)) / 2),
        () => {
          this.active = null;
          applyMove(this.cube, move);
          if (undo) this.moves.pop();
          else this.moves.push(move);
          const solved = isSolved(this.cube);
          this.opts.onMove?.({ move, moves: [...this.moves], solved });
          if (solved) this._onSolved();
          this._changed();
          this._pump();
        },
      );
      return;
    }
  }

  _onSolved() {
    this.solved = true;
    this.queue = [];
    this.el.classList.add('rcap--solved');
    const res = this.getResponse();
    this.input.value = JSON.stringify(res.token ? { token: res.token, moves: res.moves } : res);
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
    this.opts.onSuccess?.(res);
  }

  _changed() {
    const n = this.moves.length;
    this.countEl.textContent = this.solved ? `Solved in ${plural(n)}` : plural(n);
    for (const b of this.el.querySelectorAll('.rcap-moves button,.rcap-actions button')) b.disabled = this.solved;
    this._requestFrame();
  }

  _buildDom() {
    const el = (this.el = document.createElement('div'));
    el.className = `rcap rcap--${this.opts.theme}`;
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', "Rubik's cube verification");
    el.style.setProperty('--rcap-size', `${this.opts.size}px`);
    const btn = (attr, label, text) => `<button type="button" ${attr} aria-label="${label}">${text}</button>`;
    el.innerHTML = `
<div class="rcap-title">Solve the cube</div>
<div class="rcap-stage"><canvas class="rcap-canvas" aria-hidden="true"></canvas>
${this.opts.cameraControls ? `<div class="rcap-view">${[['up', 'Tilt view up', '&#9650;'], ['left', 'Rotate view left', '&#9664;'], ['home', 'Reset view', '&#9679;'], ['right', 'Rotate view right', '&#9654;'], ['down', 'Tilt view down', '&#9660;']]
      .map(([v, l, t]) => btn(`data-view="${v}"`, l, t)).join('')}</div>` : ''}
<div class="rcap-hint" aria-hidden="true">Click here, then type</div>
<div class="rcap-done" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</div></div>
<div class="rcap-keys"><span>${FACE_ORDER.map((f) => `<kbd style="--face:${STICKER_HEX[FACES[f].color]}">${f}</kbd>`).join('')}</span><span>turn that face clockwise</span>
<span><kbd>Shift</kbd> + face</span><span>turn it the other way</span>
<span><kbd>&larr;</kbd><kbd>&uarr;</kbd><kbd>&rarr;</kbd><kbd>&darr;</kbd></span><span>look around, or drag</span>
<span><kbd>Backspace</kbd></span><span>undo</span></div>
<div class="rcap-moves">${FACE_ORDER.map((f) => `<div class="rcap-face" style="--face:${STICKER_HEX[FACES[f].color]}"><span><i></i>${f}</span>${btn(`data-move="${f}" title="${f} (key ${f})"`, `Turn ${FACE_NAMES[f]} face clockwise`, '&#8635;')}${btn(`data-move="${f}'" title="${f}' (Shift+${f})"`, `Turn ${FACE_NAMES[f]} face counter-clockwise`, '&#8634;')}</div>`).join('')}</div>
<div class="rcap-foot"><span class="rcap-count" aria-live="polite"></span><span class="rcap-actions">${btn('data-action="mode"', 'Switch controls', '')}${btn('data-action="undo"', 'Undo', 'Undo')}${btn('data-action="reset"', 'Reset', 'Reset')}</span></div>
<input type="hidden">`;
    this.canvas = el.querySelector('canvas');
    this.countEl = el.querySelector('.rcap-count');
    this.input = el.querySelector('input');
    this.input.name = this.opts.inputName;
    this.modeBtn = el.querySelector('[data-action=mode]');
    this.setControls(this.opts.controls);
    this.root.appendChild(el);
  }

  _moveView(axis, angle, to) {
    const from = this.view;
    to ??= qnorm(qmul(from, qaxis(axis, angle)));
    this._animate(this._reduced?.matches ? 0 : VIEW_MS, (t) => (this.view = slerp(from, to, ease(t))));
  }

  _animate(ms, step, done) {
    const task = { start: performance.now(), ms, step, done };
    this._tasks.add(task);
    this._requestFrame();
    return task;
  }

  _requestFrame() {
    if (!this._raf && this.gl) this._raf = requestAnimationFrame((now) => this._frame(now));
  }

  _frame(now) {
    this._raf = 0;
    for (const task of [...this._tasks]) {
      const t = task.ms ? Math.min(1, (now - task.start) / task.ms) : 1;
      task.step(t);
      if (t === 1) {
        this._tasks.delete(task);
        task.done?.();
      }
    }
    const cam = { eye: qrot(this.view, [0, 0, CAM_DIST]), up: qrot(this.view, [0, 1, 0]) };
    this.gl.draw(this.cube, cam, this.active?.anim);
    if (this._tasks.size) this._requestFrame();
  }

  _bindEvents() {
    const { el, canvas } = this;
    const q = Math.PI / 2, X = [1, 0, 0], Y = [0, 1, 0];
    const views = { left: [Y, -q], right: [Y, q], up: [X, q], down: [X, -q] };

    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const { move, action, view } = b.dataset;
      if (move) this.turn(move);
      else if (action === 'undo') this.undo();
      else if (action === 'reset') this.reset();
      else if (action === 'mode') {
        this.setControls(this.opts.controls === 'buttons' ? 'keyboard' : 'buttons', true);
        if (this.opts.controls === 'keyboard') el.focus({ preventScroll: true });
      } else if (view === 'home') this._moveView(null, 0, HOME);
      else if (views[view]) this._moveView(...views[view]);
    };

    const arrows = { ArrowLeft: views.left, ArrowRight: views.right, ArrowUp: views.up, ArrowDown: views.down };
    const onKey = (e) => {
      if (!this.opts.keyboard || e.metaKey || e.altKey || e.repeat) return;
      if ((e.ctrlKey && e.key.toLowerCase() === 'z') || e.key === 'Backspace') {
        e.preventDefault();
        return this.undo();
      }
      if (e.ctrlKey) return;
      const k = e.key.toUpperCase();
      if (FACES[k]) {
        e.preventDefault();
        this.turn(e.shiftKey ? `${k}'` : k);
      } else if (arrows[e.key]) {
        e.preventDefault();
        this._moveView(...arrows[e.key]);
      }
    };

    let drag = null;
    const onDown = (e) => {
      drag = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
      el.focus({ preventScroll: true });
    };
    const onMove = (e) => {
      if (!drag) return;
      const k = Math.PI / this.opts.size, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag = { x: e.clientX, y: e.clientY };
      this.view = qnorm(qmul(qmul(this.view, qaxis(Y, -dx * k)), qaxis(X, -dy * k)));
      this._requestFrame();
    };
    const onUp = () => (drag = null);

    const listeners = [
      [el, 'click', onClick],
      [el, 'keydown', onKey],
      [canvas, 'pointerdown', onDown],
      [canvas, 'pointermove', onMove],
      [canvas, 'pointerup', onUp],
      [canvas, 'pointercancel', onUp],
    ];
    for (const [t, ev, fn] of listeners) t.addEventListener(ev, fn);
    this._unbind = () => listeners.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
  }
}
