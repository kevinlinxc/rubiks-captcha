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
import { createRenderer, DEFAULT_PALETTE } from './gl.js';
import { injectStyles } from './styles.js';

const FACE_NAMES = { U: 'top', D: 'bottom', L: 'left', R: 'right', F: 'front', B: 'back' };
const FACE_ORDER = ['U', 'F', 'R', 'D', 'B', 'L'];
const TURN_MS = 170;
const FAST_TURN_MS = 80;
const VIEW_MS = 260;
const SCRAMBLE_MS = 2000;
const CAM_DIST = 11;
const MODE_KEY = 'cube-captcha-controls';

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
const clock = (ms) => {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

export function renderCaptcha(target, options = {}) {
  const root = typeof target === 'string' ? document.querySelector(target) : target;
  if (!root) throw new Error('cube-captcha: target element not found');
  return new CubeCaptcha(root, options);
}

export class CubeCaptcha {
  constructor(root, options = {}) {
    this.opts = {
      scrambleLength: DEFAULT_SCRAMBLE_LENGTH,
      inputName: 'cube-captcha-response',
      theme: 'light',
      size: 260,
      keyboard: true,
      defaultControls: 'keyboard',
      orbitHint: true,
      inline: false,
      className: '',
      timeLimit: 300,
      scrambleAnimation: true,
      ...options,
    };
    this.palette = { ...DEFAULT_PALETTE, ...(this.opts.theme === 'dark' && { body: '#0b1020' }), ...this.opts.palette };
    // The user's own switch (saved per browser) wins over the default.
    this.controls = savedMode() ?? (this.opts.defaultControls === 'buttons' ? 'buttons' : 'keyboard');
    this.root = root;
    this.view = HOME;
    this._tasks = new Set();
    this._raf = 0;
    this._reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
    injectStyles();
    this._buildBox();
    this._start(this.opts.scramble);
    if (this.opts.challengeUrl && !this.opts.scramble) this._loading = this._fetchChallenge();
  }

  // Get { scramble, token } from your server (captcha.challenge() on the server side).
  async _fetchChallenge() {
    try {
      const res = await fetch(this.opts.challengeUrl, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      this.setChallenge(await res.json());
    } catch (err) {
      console.error('cube-captcha: could not load a challenge from challengeUrl', err);
    } finally {
      this._loading = null;
    }
  }

  /** Show the cube. Clicking the box does this; the cube is built on first open. */
  open() {
    if (this.solved || this._opening || (this.el && !this.el.hidden)) return;
    this._opening = true;
    this.box.classList.add('ccap-box--busy');
    setTimeout(async () => {
      await this._loading;
      this._opening = false;
      this.box.classList.remove('ccap-box--busy');
      this._ensurePanel();
      this.el.hidden = false;
      this._place();
      if (this._needsScramble) this._playScramble();
      else if (!this.deadline) this._startTimer();
      if (!this.opts.inline) {
        this.el.focus({ preventScroll: true });
        for (const [t, ev, fn] of this._docListeners) t.addEventListener(ev, fn, true);
      }
      this._requestFrame();
    }, this._reduced?.matches ? 0 : 450);
  }

  close() {
    if (!this.el || this.el.hidden) return;
    this.el.hidden = true;
    for (const [t, ev, fn] of this._docListeners) t.removeEventListener(ev, fn, true);
    if (!this.solved) this.check.focus({ preventScroll: true });
  }

  reset() {
    if (this._locked) return;
    this._needsScramble = false;
    this._cancelTurns();
    this.moves = [];
    this.cube = applyMoves(createSolvedCube(), this.scramble);
    if (this.el) this._changed();
  }

  setChallenge({ scramble, token } = {}) {
    this.opts.token = token;
    this._start(scramble);
  }

  turn(move) {
    parseMove(move);
    if (this._locked) return;
    this.queue.push(move);
    this._pump();
  }

  undo() {
    if (this._locked) return;
    this.queue.push(null);
    this._pump();
  }

  /** "keyboard" or "buttons". `remember` saves it as this browser's preference. */
  setControls(mode, remember = false) {
    this.controls = mode === 'buttons' ? 'buttons' : 'keyboard';
    this.el.classList.toggle('ccap--buttons', mode === 'buttons');
    this.el.classList.toggle('ccap--keys', mode !== 'buttons');
    const keys = mode !== 'buttons';
    this.helpList.innerHTML = (keys
      ? ['Type U, D, L, R, F or B to turn that face clockwise', 'Hold Shift to turn it the other way']
      : ['Each button turns its face; the top row is clockwise']
    ).concat('Drag or use the arrow keys to look around').map((t) => `<li>${t}</li>`).join('');
    this.modeBtn.textContent = keys ? 'Use on-screen buttons' : 'Use the keyboard';
    if (remember) {
      try {
        localStorage.setItem(MODE_KEY, this.controls);
      } catch {}
    }
  }

  getResponse() {
    if (!this.solved) return null;
    return { token: this.opts.token ?? null, scramble: this.scramble, moves: [...this.moves] };
  }

  /** Seconds left on the countdown, or null when there is no timer running. */
  get timeLeft() {
    return this.deadline ? Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000)) : null;
  }

  get _locked() {
    return this.solved || this.expired || this._scrambling;
  }

  destroy() {
    clearInterval(this._timer);
    this.close();
    cancelAnimationFrame(this._raf);
    this._unbind?.();
    this.gl?.dispose();
    this.el?.remove();
    this.box.remove();
  }

  _buildBox() {
    const box = (this.box = document.createElement('div'));
    box.className = `ccap-box ccap--${this.opts.theme} ${this.opts.className}`.trim();
    box.innerHTML = `<button type="button" class="ccap-check" role="checkbox" aria-checked="false" aria-label="I'm not a robot"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M4.5 12.5l5 5L20 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span class="ccap-label">I'm not a robot</span><span class="ccap-brand" aria-hidden="true"><svg viewBox="0 0 12 12" width="14" height="14">${[0, 4, 8].flatMap((y) => [0, 4, 8].map((x) => `<rect x="${x}" y="${y}" width="3.4" height="3.4" rx=".7"/>`)).join('')}</svg>cube check</span><input type="hidden">`;
    this.check = box.querySelector('button');
    this.input = box.querySelector('input');
    this.input.name = this.opts.inputName;
    box.addEventListener('click', () => this.open());
    this._docListeners = [
      [document, 'pointerdown', (e) => !this.el.contains(e.target) && !box.contains(e.target) && this.close()],
      [document, 'keydown', (e) => e.key === 'Escape' && this.close()],
      [window, 'resize', () => this._place()],
      [window, 'scroll', () => this._place()],
    ];
    this.root.appendChild(box);
  }

  _ensurePanel() {
    if (this.el) return;
    this._buildDom();
    this.gl = createRenderer(this.canvas, createSolvedCube().cubies, this.palette);
    if (this.gl) {
      this.gl.resize(Math.round(this.opts.size * Math.min(devicePixelRatio || 1, 2)));
      this.gl.onRestore = () => this._requestFrame();
    } else {
      this.el.querySelector('.ccap-stage').textContent = 'This check needs WebGL, which this browser has turned off.';
    }
    this._bindEvents();
    this._changed();
  }

  // Float the panel under the box, or above it when there's no room below.
  _place() {
    if (!this.el || this.el.hidden || this.opts.inline) return;
    const b = this.box.getBoundingClientRect(), p = this.el.getBoundingClientRect(), m = 8;
    let top = b.bottom + m;
    if (top + p.height > innerHeight - m && b.top - m - p.height >= m) top = b.top - m - p.height;
    this.el.style.top = `${Math.max(m, top)}px`;
    this.el.style.left = `${Math.max(m, Math.min(b.left, innerWidth - p.width - m))}px`;
  }

  _setChecked(on) {
    this.check.setAttribute('aria-checked', String(on));
    this.box.classList.toggle('ccap-box--checked', on);
  }

  _start(scramble) {
    this.scramble = scramble ? [...scramble] : generateScramble(this.opts.scrambleLength);
    this.scramble.forEach(parseMove);
    this.solved = false;
    this._scrambling = false;
    this._cancelTurns();
    this.el?.classList.remove('ccap--solved', 'ccap--scrambling');
    this.input.value = '';
    this._setChecked(false);
    this._retry();
    if (this.opts.scrambleAnimation) {
      // Start solved and play the scramble when the cube first shows.
      clearInterval(this._timer);
      this.deadline = 0;
      this.cube = createSolvedCube();
      this._needsScramble = true;
      if (this.el && !this.el.hidden) this._playScramble();
      else if (this.el) this._changed();
    }
  }

  // Animate the scramble on a solved cube; the user gets control (and the clock starts) after.
  // Play the whole scramble on a solved cube over SCRAMBLE_MS, however long it is.
  // The user gets control (and the clock starts) after.
  _playScramble() {
    this._needsScramble = false;
    this._scrambling = true;
    this.el.classList.add('ccap--scrambling');
    const moves = this.scramble, n = moves.length, base = this.view;
    let applied = 0;
    const anim = { normal: [0, 0, 1], angle: 0, test: () => false };
    const finish = () => {
      while (applied < n) applyMove(this.cube, moves[applied++]);
      this.active = null;
      this.view = base;
      this._scrambling = false;
      this.el.classList.remove('ccap--scrambling');
      this._startTimer();
      this._changed();
    };
    this.active = { anim };
    this.active.task = this._animate(
      this._reduced?.matches ? 0 : SCRAMBLE_MS,
      (t) => {
        if (!this._scrambling) return;
        // Turns run back to back at a steady speed inside one ease-in-out
        // over the whole scramble, so it speeds up and settles instead of
        // stopping between every turn.
        const p = n * (0.5 - Math.cos(Math.PI * t) / 2);
        while (applied < Math.min(n, Math.floor(p))) applyMove(this.cube, moves[applied++]);
        if (applied < n) {
          const move = moves[applied], { normal, sign } = parseMove(move);
          Object.assign(anim, { normal, angle: (sign * Math.PI * (p - applied)) / 2, test: (c) => inLayer(c, move) });
        }
        // A gentle sway of the whole cube that ends back on the resting view.
        const yaw = 0.5 * Math.sin(Math.PI * t), pitch = 0.18 * Math.sin(2 * Math.PI * t);
        this.view = qnorm(qmul(qmul(base, qaxis([0, 1, 0], yaw)), qaxis([1, 0, 0], pitch)));
      },
      () => this._scrambling && finish(),
    );
    this._changed();
  }

  // Back to the scramble with a fresh clock. The clock starts on first open.
  _retry() {
    clearInterval(this._timer);
    this.deadline = 0;
    this.expired = false;
    this.el?.classList.remove('ccap--expired');
    this.reset();
    if (this.el && !this.el.hidden) this._startTimer();
  }

  _startTimer() {
    const limit = +this.opts.timeLimit;
    if (!(limit > 0) || this._locked) return;
    this.deadline = Date.now() + limit * 1000;
    clearInterval(this._timer);
    this._timer = setInterval(() => this._tick(), 250);
    this._tick();
  }

  _tick() {
    if (this._locked) return clearInterval(this._timer);
    if (Date.now() >= this.deadline) return this._onTimeout();
    if (this.el) this._changed();
  }

  _onTimeout() {
    clearInterval(this._timer);
    this.expired = true;
    this._cancelTurns();
    this.el?.classList.add('ccap--expired');
    if (this.el) this._changed();
    this.opts.onTimeout?.();
  }

  _cancelTurns() {
    this.queue = [];
    if (this.active) this._tasks.delete(this.active.task);
    this.active = null;
  }

  _pump() {
    if (this.active || this._locked) return;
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
    clearInterval(this._timer);
    this.queue = [];
    this.el.classList.add('ccap--solved');
    const res = this.getResponse();
    this.input.value = JSON.stringify(res.token ? { token: res.token, moves: res.moves } : res);
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
    this._setChecked(true);
    setTimeout(() => this.close(), 900);
    this.opts.onSuccess?.(res);
  }

  _changed() {
    const left = this.deadline - Date.now(), limit = +this.opts.timeLimit;
    let text = '';
    if (this._scrambling) text = 'Scrambling...';
    else if (this.solved) text = limit > 0 ? `Solved with ${clock(left)} left` : 'Solved';
    else if (this.expired) text = '0:00';
    else if (this.deadline) text = clock(left);
    else if (limit > 0) text = clock(limit * 1000);
    if (this.countEl.textContent !== text) this.countEl.textContent = text;
    this.countEl.classList.toggle('ccap-count--low', !this.solved && this.deadline > 0 && left <= 30000);
    for (const b of this.el.querySelectorAll('.ccap-moves button')) b.disabled = this._locked;
    this._requestFrame();
  }

  _buildDom() {
    const el = (this.el = document.createElement('div'));
    el.className = `ccap ccap-panel${this.opts.inline ? ' ccap-panel--inline' : ''} ccap--${this.opts.theme} ${this.opts.className}`.trim();
    el.hidden = true;
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', "Cube puzzle verification");
    el.style.setProperty('--ccap-size', `${this.opts.size}px`);
    const btn = (attr, label, text) => `<button type="button" ${attr} aria-label="${label}">${text}</button>`;
    el.innerHTML = `
<div class="ccap-title">Solve the cube</div>
<div class="ccap-stage"><canvas class="ccap-canvas" aria-hidden="true"></canvas>
${this.opts.orbitHint ? '<svg class="ccap-orbit" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5.5l4.5 2.4v5.2L12 15.5l-4.5-2.4V7.9zM7.5 7.9l4.5 2.4 4.5-2.4M12 10.3v5.2M5.2 10.6C2.9 11.5 1.8 12.5 1.8 13.6c0 2.6 4.6 4.6 10.2 4.6s10.2-2 10.2-4.6c0-1.1-1.1-2.1-3-2.9M17.6 18.9l2.6-1.3-1.2-2.6"/></svg>' : ''}
<div class="ccap-done" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</div>
<div class="ccap-out"><span>Time's up</span><button type="button" data-action="retry">Try again</button></div></div>
<div class="ccap-moves">${FACE_ORDER.map((f) => `<div class="ccap-face" style="--face:${this.palette[FACES[f].color]}"><span><i></i>${f}</span>${btn(`data-move="${f}" title="${f} (key ${f})"`, `Turn ${FACE_NAMES[f]} face clockwise`, '&#8635;')}${btn(`data-move="${f}'" title="${f}' (Shift+${f})"`, `Turn ${FACE_NAMES[f]} face counter-clockwise`, '&#8634;')}</div>`).join('')}</div>
<div class="ccap-foot"><span class="ccap-count" role="timer"></span><span class="ccap-help"><button type="button" class="ccap-link" aria-haspopup="true">Controls</button><span class="ccap-pop" role="tooltip"><ul></ul><button type="button" class="ccap-link" data-action="mode"></button></span></span></div>`;
    this.canvas = el.querySelector('canvas');
    this.countEl = el.querySelector('.ccap-count');
    this.modeBtn = el.querySelector('[data-action=mode]');
    this.helpList = el.querySelector('.ccap-pop ul');
    this.setControls(this.controls);
    (this.opts.inline ? this.root : document.body).appendChild(el);
  }

  _moveView(axis, angle) {
    const from = this.view;
    const to = qnorm(qmul(from, qaxis(axis, angle)));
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
      const { move, action } = b.dataset;
      if (move) this.turn(move);
      else if (action === 'retry') {
        if (this.opts.challengeUrl) this._fetchChallenge();
        else this._retry();
        el.focus({ preventScroll: true });
      } else if (action === 'mode') {
        this.setControls(this.controls === 'buttons' ? 'keyboard' : 'buttons', true);
        if (this.controls === 'keyboard') el.focus({ preventScroll: true });
      }
    };

    const arrows = { ArrowLeft: views.left, ArrowRight: views.right, ArrowUp: views.up, ArrowDown: views.down };
    const onKey = (e) => {
      if (!this.opts.keyboard || e.metaKey || e.altKey || e.repeat) return;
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
