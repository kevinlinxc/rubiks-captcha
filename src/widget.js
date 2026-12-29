import {
  DEFAULT_SCRAMBLE_LENGTH,
  FACES,
  applyMove,
  applyMoves,
  createSolvedCube,
  decodeState,
  generateScramble,
  inLayer,
  invertMove,
  isSolved,
  SLICES,
  looksRobotic,
  parseMove,
  worldNormal,
} from './core.js';
import { createRenderer, DEFAULT_PALETTE, labelUp } from './gl.js';
import { injectStyles } from './styles.js';

const FACE_ORDER = ['U', 'F', 'R', 'D', 'B', 'L'];
const TURN_MS = 170;
const FAST_TURN_MS = 80;
const OPEN_MS = 550;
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
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const faceOf = (n) => Object.keys(FACES).find((f) => dot3(FACES[f].normal, n) > 0.5);
const OPP = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };

// View-relative controls: which cube face sits in each screen spot (U = top
// of the screen, F = facing you, R = right) for camera orientation `view`.
// The stronger of front/up is snapped first, so the result is always a real
// cube orientation and never maps two keys to one face.
export function viewFaces(view) {
  const toward = qrot(view, [0, 0, 1]), up = qrot(view, [0, 1, 0]);
  const best = (dir, skip) => Object.keys(FACES)
    .filter((f) => !skip || Math.abs(dot3(FACES[f].normal, FACES[skip].normal)) < 0.5)
    .reduce((a, f) => (dot3(FACES[f].normal, dir) > dot3(FACES[a].normal, dir) ? f : a));
  const fFirst = Math.max(...toward.map(Math.abs)) >= Math.max(...up.map(Math.abs));
  let F, U;
  if (fFirst) (F = best(toward)), (U = best(up, F));
  else (U = best(up)), (F = best(toward, U));
  const R = faceOf(cross3(FACES[U].normal, FACES[F].normal));
  return { U, F, R, D: OPP[U], B: OPP[F], L: OPP[R] };
}

// Quaternion for the rotation whose columns are the unit vectors x, y, z.
function qfromBasis(x, y, z) {
  const [m00, m11, m22] = [x[0], y[1], z[2]], tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
  }
  return qnorm(q);
}

// The view orbits freely, but always settles on a "level" pose: one of the
// 24 ways to hold the cube, seen from the standard three-quarter angle above
// the front-right edge with the bottom face flat. While dragging, the view is
// pulled toward the nearest level pose; on release it snaps there.
const HOME = qmul(qaxis([0, 1, 0], Math.PI / 5), qaxis([1, 0, 0], -Math.PI / 6));
const LEVELS = (() => {
  const out = [];
  for (const u of Object.keys(FACES)) {
    for (const f of Object.keys(FACES)) {
      const U = FACES[u].normal, F = FACES[f].normal;
      if (dot3(U, F)) continue;
      out.push(qmul(qfromBasis(cross3(U, F), U, F), HOME));
    }
  }
  return out;
})();
const qangle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, x, i) => s + x * b[i], 0))));
const nearestLevel = (v) => LEVELS.reduce((best, l) => (qangle(v, l) < qangle(v, best) ? l : best));
const PULL = 0.45, PULL_RANGE = Math.PI / 4, SNAP_MS = 320;
// Rubber band: strong near a level pose, fading to nothing halfway to the
// next one, so the view never jumps when the nearest pose changes.
function pulled(raw) {
  const level = nearestLevel(raw), w = PULL * Math.max(0, 1 - qangle(raw, level) / PULL_RANGE) ** 2;
  return slerp(raw, level, w);
}

// The move that turns layer -1, 0 or 1 along axis `a` by sign*90deg about `a`.
function moveAbout(a, layer, sign) {
  let face = faceOf(layer < 0 ? a.map((x) => -x) : a);
  if (layer < 0) sign = -sign;
  if (!layer) {
    const slice = Object.keys(SLICES).find((s) => Math.abs(dot3(FACES[SLICES[s]].normal, a)) > 0.5);
    if (SLICES[slice] !== face) sign = -sign;
    face = slice;
  }
  return sign < 0 ? face : `${face}'`;
}

function savedMode() {
  try {
    const saved = localStorage.getItem(MODE_KEY);
    if (saved === 'keyboard' || saved === 'touch') return saved;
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
      defaultControls: 'touch',
      orbitHint: true,
      inline: false,
      className: '',
      timeLimit: 600,
      scrambleAnimation: true,
      checkTiming: true,
      ...options,
    };
    this.palette = { ...DEFAULT_PALETTE, ...(this.opts.theme === 'dark' && { body: '#0b1020' }), ...this.opts.palette };
    // The user's own switch (saved per browser) wins over the default.
    this.controls = savedMode() ?? (this.opts.defaultControls === 'keyboard' ? 'keyboard' : 'touch');
    this.root = root;
    this.view = HOME;
    this._tasks = new Set();
    this._raf = 0;
    this._reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)');
    injectStyles();
    this._buildBox();
    this._start(this.opts);
    if (this.opts.challengeUrl && !this.opts.scramble && !this.opts.state) this._loading = this._fetchChallenge();
  }

  // Get { state, token } from your server (captcha.challenge() on the server side).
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
      this._emerge(() => {
        if (this._needsScramble) this._playScramble();
        else if (!this.deadline) this._startTimer();
      });
      if (!this.opts.inline) {
        this.el.focus({ preventScroll: true });
        for (const [t, ev, fn] of this._docListeners) t.addEventListener(ev, fn, true);
        if (typeof ResizeObserver === 'function') {
          this._ro ??= new ResizeObserver(() => this._follow());
          for (const t of [document.documentElement, document.body, this.root]) this._ro.observe(t);
        }
      }
      this._requestFrame();
    }, this._reduced?.matches ? 0 : 450);
  }

  close() {
    if (!this.el || this.el.hidden) return;
    this._growing?.end();
    this.el.hidden = true;
    for (const [t, ev, fn] of this._docListeners) t.removeEventListener(ev, fn, true);
    this._ro?.disconnect();
    cancelAnimationFrame(this._followRaf);
    this._followRaf = 0;
    if (!this.solved) this.check.focus({ preventScroll: true });
  }

  reset() {
    if (this._locked) return;
    this._needsScramble = false;
    this._cancelTurns();
    this.moves = [];
    this._times = [];
    this.cube = this._scrambled();
    if (this.el) this._changed();
  }

  setChallenge({ state, scramble, token } = {}) {
    this._start({ state, scramble });
    this.opts.token = token;
  }

  _scrambled() {
    return this.state ? decodeState(this.state) : applyMoves(createSolvedCube(), this.scramble);
  }

  turn(move) {
    parseMove(move);
    if (this._locked) return;
    this.queue.push({ move, at: performance.now() });
    this._pump();
  }

  /** Turn by view-relative notation: `R` turns whichever face is on the right of the screen now. */
  turnRelative(move) {
    parseMove(move);
    const slice = SLICES[move[0]], { sign } = parseMove(move);
    const { normal } = FACES[this._faces()[slice ?? move[0]]];
    this.turn(moveAbout(normal, slice ? 0 : 1, sign));
  }

  /** Whole-cube rotation x, y or z (add ' for the other way). Moves the view only. */
  rotate(r) {
    const k = { x: 'R', y: 'U', z: 'F' }[r?.[0]];
    if (!k) throw new Error(`Invalid rotation: ${JSON.stringify(r)}`);
    if (!this.el || this._locked) return;
    // Turning the cube like R is the same as moving the camera the other way about R.
    this._turnCube(FACES[this._faces()[k]].normal, (r[1] ? -1 : 1) * Math.PI / 2);
  }

  /** Snap to the nearest level view. Drags do this when you let go. */
  align() {
    if (!this.el || this._scrambling) return;
    this._setView(nearestLevel(this._aim || this.view), SNAP_MS);
  }

  _faces() {
    return viewFaces(this._aim || this.view);
  }

  undo() {
    if (this._locked) return;
    this.queue.push({ move: null });
    this._pump();
  }

  /**
   * "keyboard": keys turn faces, and a drag anywhere rotates the cube.
   * "touch": dragging a face turns it, a drag outside the cube rotates it, and
   * keys do nothing. `remember` saves it as this browser's preference.
   */
  setControls(mode, remember = false) {
    const touch = mode !== 'keyboard';
    this.controls = touch ? 'touch' : 'keyboard';
    this.helpList.innerHTML = (touch
      ? ['Drag a row or column on the cube to turn it', 'Drag outside the cube to rotate it']
      : ['U, D, L, R, F, B turn the face in that spot: F faces you, U is on top', 'Hold Shift to turn it the other way', 'X, Y, Z turn the whole cube', `${/Mac|iP/.test(navigator.platform) ? '⌘' : 'Ctrl+'}Z undoes a move`, 'Drag or use the arrow keys to look around']
    ).map((t) => `<li>${t}</li>`).join('');
    this.modeBtn.textContent = touch ? 'Switch to keyboard controls' : 'Switch to touch controls';
    this._requestFrame(); // the centre letters only show in keyboard mode
    if (remember) {
      try {
        localStorage.setItem(MODE_KEY, this.controls);
      } catch {}
    }
  }

  getResponse() {
    if (!this.solved) return null;
    return { token: this.opts.token ?? null, scramble: this.scramble, moves: [...this.moves], times: this._times.map((t) => Math.round(t - this._times[0])) };
  }

  /** Seconds left on the countdown, or null when there is no timer running. */
  get timeLeft() {
    return this.deadline ? Math.max(0, Math.ceil((this.deadline - Date.now()) / 1000)) : null;
  }

  get _locked() {
    return this.solved || this.expired || this._scrambling || this._needsScramble;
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
      [document, 'keydown', (e) => e.key === 'Escape' && this.close()],
      [window, 'resize', () => this._place()],
      [window, 'scroll', () => this._place()],
      // Page layout moving under the box (a sidebar sliding, say): follow it
      // frame by frame until it stops.
      ...['transitionrun', 'transitionend', 'animationstart', 'animationend'].map((ev) => [document, ev, (e) => !this.el.contains(e.target) && this._follow()]),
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
  // When neither fits, shrink the cube area to fit the window and keep the
  // whole panel on screen, even if it has to cover the box.
  _place() {
    if (!this.el || this.el.hidden || this.opts.inline) return;
    const m = 8, size = +this.opts.size;
    // Offset sizes, because client rects shrink with the opening animation.
    const measure = () => ({ width: this.el.offsetWidth, height: this.el.offsetHeight });
    let p = measure();
    const cur = parseFloat(this.el.style.getPropertyValue('--ccap-size')) || size;
    const fit = Math.max(120, Math.min(size, cur + innerHeight - 2 * m - p.height, cur + innerWidth - 2 * m - p.width));
    if (Math.abs(fit - cur) > 0.5) {
      this.el.style.setProperty('--ccap-size', `${fit}px`);
      p = measure();
    }
    const b = this.box.getBoundingClientRect();
    let top = b.bottom + m;
    if (top + p.height > innerHeight - m) top = b.top - m - p.height >= m ? b.top - m - p.height : innerHeight - m - p.height;
    this.el.style.top = `${Math.max(m, top)}px`;
    this.el.style.left = `${Math.max(m, Math.min(b.left, innerWidth - p.width - m))}px`;
  }

  // Grow the panel out of the checkbox tile, then call `done`. It starts as a
  // copy of the tile, and the cover fades to show the cube once the panel is
  // big enough to read as one. Only transform and opacity change, so phones can
  // run it without repainting.
  _emerge(done) {
    const { el, check } = this;
    if (this._reduced?.matches || this.opts.inline || !el.animate) return done();
    const a = check.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    const dx = a.left + a.width / 2 - (parseFloat(el.style.left) + w / 2), dy = a.top + a.height / 2 - (parseFloat(el.style.top) + h / 2);
    const cover = document.createElement('div');
    cover.className = 'ccap-cover';
    cover.style.backgroundColor = getComputedStyle(check).backgroundColor;
    el.append(cover);
    const timing = { duration: OPEN_MS, fill: 'both' };
    const grow = el.animate(
      [{ transform: `translate(${dx}px,${dy}px) scale(${a.width / w},${a.height / h})` }, { transform: 'none' }],
      { ...timing, easing: 'cubic-bezier(.45,.05,.2,1.08)' },
    );
    const fade = cover.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0, offset: 0.8 }, { opacity: 0 }], timing);
    const end = () => {
      grow.cancel();
      cover.remove();
      this._growing = null;
    };
    this._growing = { end };
    grow.onfinish = () => {
      end();
      done();
    };
    // Setting up WebGL can stall a phone for a moment. Hold the first frame
    // until the cube has been drawn, or the stall eats the animation.
    grow.pause();
    fade.pause();
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (this._growing?.end !== end) return;
      grow.play();
      fade.play();
    }));
  }

  // Re-place every frame while the box keeps moving; stop once it has sat
  // still for a few frames.
  _follow() {
    if (this._followRaf || !this.el || this.el.hidden || this.opts.inline) return;
    let last = '', still = 0;
    const step = () => {
      const r = this.box.getBoundingClientRect(), key = `${r.left},${r.top},${r.bottom}`;
      still = key === last ? still + 1 : 0;
      last = key;
      this._place();
      this._followRaf = still < 10 && !this.el.hidden ? requestAnimationFrame(step) : 0;
    };
    step();
  }

  _setChecked(on) {
    this.check.setAttribute('aria-checked', String(on));
    this.box.classList.toggle('ccap-box--checked', on);
  }

  _start({ state, scramble }) {
    if (state) decodeState(state); // throws if it's malformed
    this.state = state ?? null;
    // With a state from the server, the moves behind it are unknown.
    this.scramble = state ? null : scramble ? [...scramble] : generateScramble(this.opts.scrambleLength);
    this.scramble?.forEach(parseMove);
    this.solved = false;
    this._scrambling = false;
    this._needsScramble = false;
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

  // Play the whole scramble on a solved cube over SCRAMBLE_MS, however long it is.
  // The user gets control (and the clock starts) after.
  // Given only a state, play random turns instead: the first half from a solved
  // cube, the second half ending on the state. The cube switches between the two
  // midway, where the turns are fastest and it doesn't show.
  _playScramble() {
    this._needsScramble = false;
    this._scrambling = true;
    this.el.classList.add('ccap--scrambling');
    const moves = this.scramble ?? generateScramble(), n = moves.length, half = this.state ? n >> 1 : -1, base = this.view, sway = Math.min(1, n / DEFAULT_SCRAMBLE_LENGTH);
    let applied = 0;
    const next = () => {
      if (applied === half) this.cube = applyMoves(this._scrambled(), moves.slice(half).reverse().map(invertMove));
      applyMove(this.cube, moves[applied++]);
    };
    const anim = { normal: [0, 0, 1], angle: 0, test: () => false };
    const finish = () => {
      while (applied < n) next();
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
        // Turns run back to back inside one ease-in-out over the whole
        // scramble, and each turn eases in and out on its own too.
        const p = n * (0.5 - Math.cos(Math.PI * t) / 2);
        while (applied < Math.min(n, Math.floor(p))) next();
        if (applied < n) {
          const move = moves[applied], { normal, sign } = parseMove(move);
          Object.assign(anim, { normal, angle: (sign * Math.PI * ease(p - applied)) / 2, test: (c) => inLayer(c, move) });
        }
        // A gentle sway of the whole cube that ends back on the resting view.
        // Shorter scrambles sway less, in proportion to their length.
        const e = ease(t), yaw = 0.5 * sway * Math.sin(Math.PI * e), pitch = 0.18 * sway * Math.sin(2 * Math.PI * e);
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
    if (Date.now() >= this.deadline) return this._stop('time');
    if (this.el) this._changed();
  }

  // Lock the cube and offer Try again: out of time, or flagged as a robot.
  _stop(why) {
    clearInterval(this._timer);
    this.expired = why;
    this._cancelTurns();
    if (this.el) {
      this.el.querySelector('.ccap-out span').textContent = why === 'time' ? "Time's up" : 'You solve like a robot';
      this.el.classList.add('ccap--expired');
      this._changed();
    }
    if (why === 'time') this.opts.onTimeout?.();
    else this.opts.onFlagged?.();
  }

  _cancelTurns() {
    this.queue = [];
    if (this.active) this._tasks.delete(this.active.task);
    this.active = null;
  }

  _pump() {
    if (this.active || this._locked) return;
    while (this.queue.length) {
      // `at` is when the move was asked for: the animation would even out the gaps.
      const { move: next, at } = this.queue.shift();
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
          if (undo) {
            this.moves.pop();
            this._times.pop();
          } else {
            this.moves.push(move);
            this._times.push(at);
          }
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
    if (this.opts.checkTiming && looksRobotic(this._times)) return this._stop('robot');
    this.solved = true;
    clearInterval(this._timer);
    this.queue = [];
    this.el.classList.add('ccap--solved');
    const res = this.getResponse();
    this.input.value = JSON.stringify(res.token ? { token: res.token, moves: res.moves, times: res.times } : res);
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
    else if (this.expired) text = this.expired === 'time' ? '0:00' : '';
    else if (this.deadline) text = clock(left);
    else if (limit > 0) text = clock(limit * 1000);
    if (this.countEl.textContent !== text) this.countEl.textContent = text;
    this.countEl.classList.toggle('ccap-count--low', !this.solved && this.deadline > 0 && left <= 30000);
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
    el.innerHTML = `
<div class="ccap-title">Solve the cube</div>
<div class="ccap-stage"><canvas class="ccap-canvas" aria-hidden="true"></canvas>
${this.opts.orbitHint ? '<svg class="ccap-orbit" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5.5l4.5 2.4v5.2L12 15.5l-4.5-2.4V7.9zM7.5 7.9l4.5 2.4 4.5-2.4M12 10.3v5.2M5.2 10.6C2.9 11.5 1.8 12.5 1.8 13.6c0 2.6 4.6 4.6 10.2 4.6s10.2-2 10.2-4.6c0-1.1-1.1-2.1-3-2.9M17.6 18.9l2.6-1.3-1.2-2.6"/></svg>' : ''}
<div class="ccap-done" aria-hidden="true"><svg viewBox="0 0 24 24" width="40" height="40"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Verified</div>
<div class="ccap-out"><span>Time's up</span><button type="button" data-action="retry">Try again</button></div></div>
<div class="ccap-foot"><span class="ccap-count" role="timer"></span><span class="ccap-help"><button type="button" class="ccap-link" aria-haspopup="true">Controls</button><span class="ccap-pop" role="tooltip"><ul></ul><button type="button" class="ccap-link" data-action="mode"></button></span></span></div>`;
    this.canvas = el.querySelector('canvas');
    this.countEl = el.querySelector('.ccap-count');
    this.modeBtn = el.querySelector('[data-action=mode]');
    this.helpList = el.querySelector('.ccap-pop ul');
    this.setControls(this.controls);
    (this.opts.inline ? this.root : document.body).appendChild(el);
  }

  // Turning the whole cube by `angle` about a world axis is the same as
  // turning the camera the other way. Chains off the last target, which is
  // always level, so quick presses still land square.
  _turnCube(axis, angle) {
    this._setView(qnorm(qmul(qaxis(axis, angle), nearestLevel(this._aim || this.view))));
  }

  _setView(to, ms = VIEW_MS) {
    const from = this.view;
    this._aim = to;
    if (this._viewTask) this._tasks.delete(this._viewTask);
    this._viewTask = this._animate(this._reduced?.matches ? 0 : ms, (t) => (this.view = slerp(from, to, ease(t))), () => {
      this._aim = this._viewTask = null;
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
    const cam = { eye: qrot(this.view, [0, 0, CAM_DIST]), up: qrot(this.view, [0, 1, 0]) };
    this._paintLabels();
    this.gl.draw(this.cube, cam, this.active?.anim);
    if (this._tasks.size) this._requestFrame();
  }

  // Centre letters follow the view-relative mapping: each centre shows the
  // key that turns it, upright for the current view. Touch mode has no keys,
  // so it has no letters.
  _paintLabels() {
    if (this.controls === 'touch') {
      if (this._painted !== 'none') this.gl.setLabels(Array(6).fill(['', 0]));
      this._painted = 'none';
      return;
    }
    // Face turns spin the centre pieces in place, which spins their letters
    // too, and slices move them to other faces, so work from where each
    // centre is and where its letter points now.
    const centres = Object.fromEntries(this.cube.cubies.filter((c) => c.stickers.length === 1).map((c) => {
      const n = c.stickers[0].normal, up = labelUp(n);
      return [c.stickers[0].face, { at: faceOf(worldNormal(c, n)), up: worldNormal(c, up), right: worldNormal(c, cross3(up, n)) }];
    }));
    const faces = viewFaces(this.view);
    const key = FACE_ORDER.map((f) => faces[f]).join('') + Object.values(centres).map((c) => c.at + c.up).join();
    if (key === this._painted) return;
    this._painted = key;
    const rel = Object.fromEntries(Object.entries(faces).map(([k, f]) => [f, k]));
    const N = (k) => FACES[faces[k]].normal;
    this.gl.setLabels([...'UDRLFB'].map((f) => {
      const { at, up, right } = centres[f];
      // Upright on screen: towards the top for side faces; for the top face
      // "up" points away from you, for the bottom face towards you.
      const k = rel[at], want = k === 'U' ? N('B') : k === 'D' ? N('F') : N('U');
      return [k, Math.round(Math.atan2(dot3(want, right), dot3(want, up)) / (Math.PI / 2))];
    }));
  }

  // Which sticker face is under the pointer: { n, p } in cube space, or null.
  _pick(e) {
    const r = this.canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = 1 - ((e.clientY - r.top) / r.height) * 2;
    const t = Math.tan(0.28), X = qrot(this.view, [1, 0, 0]), Y = qrot(this.view, [0, 1, 0]), Z = qrot(this.view, [0, 0, 1]);
    const o = Z.map((z) => z * CAM_DIST), d = [0, 1, 2].map((i) => -Z[i] + X[i] * nx * t + Y[i] * ny * t);
    let near = -Infinity, far = Infinity, axis = -1;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-9) {
        if (Math.abs(o[i]) > 1.5) return null;
        continue;
      }
      let a = (-1.5 - o[i]) / d[i], b = (1.5 - o[i]) / d[i];
      if (a > b) [a, b] = [b, a];
      if (a > near) (near = a), (axis = i);
      far = Math.min(far, b);
    }
    if (near > far || near < 0 || axis < 0) return null;
    const p = o.map((x, i) => x + d[i] * near), n = [0, 0, 0];
    n[axis] = Math.sign(p[axis]);
    return { n, p, X, Y };
  }

  // A drag on a sticker: turn the layer that moves along with the cursor.
  _dragTurn({ n, p, X, Y }, dx, dy) {
    const s = [dx, -dy];
    let bestT = null, bestDot = 0;
    for (const t of [[1, 0, 0], [0, 1, 0], [0, 0, 1]]) {
      if (dot3(t, n)) continue;
      const v = [dot3(t, X), dot3(t, Y)], len = Math.hypot(...v) || 1;
      const k = (v[0] * s[0] + v[1] * s[1]) / len;
      if (Math.abs(k) > Math.abs(bestDot)) (bestDot = k), (bestT = t);
    }
    if (!bestT) return;
    const a = cross3(n, bestT), dir = Math.sign(bestDot), v = dot3(p, a), layer = v > 0.5 ? 1 : v < -0.5 ? -1 : 0;
    // Rotating +dir about a moves the grabbed sticker along dir*t.
    this.turn(moveAbout(a, layer, dir));
  }

  _bindEvents() {
    const { el, canvas } = this;

    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const { action } = b.dataset;
      if (action === 'retry') {
        if (this.opts.challengeUrl) this._fetchChallenge();
        else this._retry();
        el.focus({ preventScroll: true });
      } else if (action === 'mode') {
        this.setControls(this.controls === 'touch' ? 'keyboard' : 'touch', true);
        el.focus({ preventScroll: true });
      }
    };

    // Arrows tip the whole cube a quarter turn, from one level view to the next.
    const q = Math.PI / 2, arrows = { ArrowLeft: ['U', -q], ArrowRight: ['U', q], ArrowUp: ['R', q], ArrowDown: ['R', -q] };
    const onKey = (e) => {
      if (this.controls === 'touch') return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        this.undo();
        return;
      }
      if (e.metaKey || e.altKey || e.repeat) return;
      if (e.ctrlKey) return;
      const k = e.key.toUpperCase();
      if (FACES[k]) {
        e.preventDefault();
        this.turnRelative(e.shiftKey ? `${k}'` : k);
      } else if (k.length === 1 && 'XYZ'.includes(k)) {
        e.preventDefault();
        this.rotate(e.shiftKey ? `${k.toLowerCase()}'` : k.toLowerCase());
      } else if (arrows[e.key]) {
        e.preventDefault();
        const [face, angle] = arrows[e.key];
        if (!this._scrambling) this._turnCube(FACES[this._faces()[face]].normal, angle);
      }
    };

    let drag = null;
    const onDown = (e) => {
      // One finger at a time: a second must not hijack the drag.
      if (drag && !e.isPrimary) return;
      const pick = this._pick(e), touch = this.controls === 'touch', r = canvas.getBoundingClientRect();
      drag = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        x0: e.clientX,
        y0: e.clientY,
        hit: touch && pick, // turns a face; otherwise the drag rotates the cube
        // Started on the right face, or in touch mode beside it.
        right: pick ? (f) => dot3(pick.n, f) > 0.5 : () => touch && e.clientX - r.left > r.width * 0.75,
      };
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {}
      el.focus({ preventScroll: true });
    };
    const onMove = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      // Released somewhere we never heard about (outside the window, say).
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return onUp(e);
      if (drag.hit) {
        const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
        if (Math.hypot(dx, dy) < 10) return;
        if (!this._locked) this._dragTurn(drag.hit, dx, dy);
        drag = null;
        return;
      }
      const k = Math.PI / this.opts.size, dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (!drag.raw) {
        if (this._viewTask) this._tasks.delete(this._viewTask);
        this._aim = this._viewTask = null;
        drag.raw = this.view;
        // Horizontal drags spin the cube about its U axis (F slides to R),
        // vertical ones tip it about R, fixed for the whole drag.
        const f = this._faces();
        drag.U = FACES[f.U].normal;
        // Vertical drags on the right roll the cube about F (R slides up
        // to U, like z'); anywhere else they tip it about R (F goes up, like x).
        const onRight = drag.right(FACES[f.R].normal);
        drag.V = onRight ? FACES[f.F].normal : FACES[f.R].normal;
        drag.vs = onRight ? 1 : -1;
      }
      // Shown through the pull toward level. Turning the cube one way = the camera the other.
      drag.raw = qnorm(qmul(qmul(qaxis(drag.V, drag.vs * dy * k), qaxis(drag.U, -dx * k)), drag.raw));
      this.view = pulled(drag.raw);
      this._requestFrame();
    };
    const onUp = (e) => {
      if (drag && e.pointerId !== undefined && e.pointerId !== drag.id) return;
      const orbited = drag?.raw;
      drag = null;
      if (orbited && !this._scrambling) this.align();
    };

    const listeners = [
      [el, 'click', onClick],
      [el, 'keydown', onKey],
      [canvas, 'pointerdown', onDown],
      [canvas, 'pointermove', onMove],
      [canvas, 'pointerup', onUp],
      [canvas, 'pointercancel', onUp],
      [canvas, 'lostpointercapture', onUp],
      [window, 'pointerup', onUp],
      [window, 'blur', onUp],
    ];
    for (const [t, ev, fn] of listeners) t.addEventListener(ev, fn);
    this._unbind = () => listeners.forEach(([t, ev, fn]) => t.removeEventListener(ev, fn));
  }
}
