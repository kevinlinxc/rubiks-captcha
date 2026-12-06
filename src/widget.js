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
const FAST_TURN_MS = 80; // when several turns are queued
const VIEW_MS = 260;
const DEFAULT_VIEW = { az: Math.PI / 5, el: Math.PI / 6 };
const EL_LIMIT = Math.PI / 2 - 0.05;

const ease = (t) => t * t * (3 - 2 * t);
const clampEl = (el) => Math.max(-EL_LIMIT, Math.min(EL_LIMIT, el));
const plural = (n) => `${n} move${n === 1 ? '' : 's'}`;

/**
 * Mount a Rubik's cube captcha in `target` (an element or a selector).
 *
 * Options:
 *   scramble        moves to scramble with, e.g. ["R", "U'", ...] (from createChallenge)
 *   token           opaque challenge token from createChallenge, echoed back in the response
 *   scrambleLength  quarter turns for a client-side scramble when no `scramble` is given (default 25)
 *   inputName       name of the hidden form field that receives the response (default "rubiks-captcha-response")
 *   theme           "light" | "dark" (default "light")
 *   size            cube area size in CSS px (default 260)
 *   keyboard        U/D/L/R/F/B (+Shift for prime) when the widget has focus (default true)
 *   onSuccess(res)  called once solved; res = { token, scramble, moves }
 *   onMove(info)    called after each turn; info = { move, moves, solved }
 */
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
      ...options,
    };
    this.root = root;
    this.view = { ...DEFAULT_VIEW };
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

  // ---------- public API ----------

  /** Back to the scrambled start position (same scramble). */
  reset() {
    if (this.solved) return;
    this._cancelTurns();
    this.moves = [];
    this.cube = applyMoves(createSolvedCube(), this.scramble);
    this._changed();
  }

  /** Replace the challenge, e.g. with a fresh one from the server. */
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

  // ---------- state ----------

  _start(scramble) {
    this.scramble = scramble ? [...scramble] : generateScramble(this.opts.scrambleLength);
    this.scramble.forEach(parseMove); // validate early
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

  // ---------- DOM ----------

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
<div class="rcap-sub">Turn the faces until each side is one colour.</div>
<div class="rcap-stage"><canvas class="rcap-canvas" aria-hidden="true"></canvas>
<div class="rcap-view">${[['up', 'Tilt view up', '&#9650;'], ['left', 'Rotate view left', '&#9664;'], ['home', 'Reset view', '&#9679;'], ['right', 'Rotate view right', '&#9654;'], ['down', 'Tilt view down', '&#9660;']]
      .map(([v, l, t]) => btn(`data-view="${v}"`, l, t)).join('')}</div>
<div class="rcap-done" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</div></div>
<div class="rcap-moves">${FACE_ORDER.map((f) => `<div class="rcap-face" style="--face:${STICKER_HEX[FACES[f].color]}"><span><i></i>${f}</span>${btn(`data-move="${f}" title="${f} (key ${f})"`, `Turn ${FACE_NAMES[f]} face clockwise`, '&#8635;')}${btn(`data-move="${f}'" title="${f}' (Shift+${f})"`, `Turn ${FACE_NAMES[f]} face counter-clockwise`, '&#8634;')}</div>`).join('')}</div>
<div class="rcap-foot"><span class="rcap-count" aria-live="polite"></span><span class="rcap-actions">${btn('data-action="undo"', 'Undo', 'Undo')}${btn('data-action="reset"', 'Reset', 'Reset')}</span></div>
<input type="hidden">`;
    this.canvas = el.querySelector('canvas');
    this.countEl = el.querySelector('.rcap-count');
    this.input = el.querySelector('input');
    this.input.name = this.opts.inputName;
    this.root.appendChild(el);
  }

  // ---------- view + loop ----------

  _moveView(dAz, dEl, to) {
    const from = { ...this.view };
    to ??= { az: from.az + dAz, el: clampEl(from.el + dEl) };
    this._animate(this._reduced?.matches ? 0 : VIEW_MS, (t) => {
      const k = ease(t);
      this.view = { az: from.az + (to.az - from.az) * k, el: from.el + (to.el - from.el) * k };
    });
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
    this.gl.draw(this.cube, this.view, this.active?.anim);
    if (this._tasks.size) this._requestFrame();
  }

  // ---------- input ----------

  _bindEvents() {
    const { el, canvas } = this;
    const q = Math.PI / 2, tilt = Math.PI / 3;
    const views = { left: [-q, 0], right: [q, 0], up: [0, -tilt], down: [0, tilt] };

    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const { move, action, view } = b.dataset;
      if (move) this.turn(move);
      else if (action === 'undo') this.undo();
      else if (action === 'reset') this.reset();
      else if (view === 'home') {
        const turns = Math.round((this.view.az - DEFAULT_VIEW.az) / (2 * Math.PI));
        this._moveView(0, 0, { az: DEFAULT_VIEW.az + turns * 2 * Math.PI, el: DEFAULT_VIEW.el });
      } else if (views[view]) this._moveView(...views[view]);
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

    // Drag on the canvas to orbit the view.
    let drag = null;
    const onDown = (e) => {
      drag = { x: e.clientX, y: e.clientY, view: { ...this.view } };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e) => {
      if (!drag) return;
      const k = Math.PI / this.opts.size;
      this.view = { az: drag.view.az - (e.clientX - drag.x) * k, el: clampEl(drag.view.el + (e.clientY - drag.y) * k) };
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
