import * as THREE from 'three';
import {
  DEFAULT_SCRAMBLE_LENGTH,
  FACES,
  applyMove,
  applyMoves,
  createSolvedCube,
  invertMove,
  isSolved,
  layerCubies,
  generateScramble,
  parseMove,
} from './core.js';
import { injectStyles } from './styles.js';

const STICKER_HEX = {
  white: 0xf4f4f4,
  yellow: 0xffd500,
  red: 0xc41e3a,
  orange: 0xff5800,
  green: 0x009e60,
  blue: 0x0051ba,
};

const FACE_NAMES = { U: 'top', D: 'bottom', L: 'left', R: 'right', F: 'front', B: 'back' };
const FACE_ORDER = ['U', 'F', 'R', 'D', 'B', 'L'];

const TURN_MS = 180;
const VIEW_MS = 260;
const DEFAULT_VIEW = { az: Math.PI / 5, el: Math.PI / 6 };

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;

function roundedRectShape(size, radius) {
  const h = size / 2;
  const s = new THREE.Shape();
  s.moveTo(-h + radius, -h);
  s.lineTo(h - radius, -h);
  s.quadraticCurveTo(h, -h, h, -h + radius);
  s.lineTo(h, h - radius);
  s.quadraticCurveTo(h, h, h - radius, h);
  s.lineTo(-h + radius, h);
  s.quadraticCurveTo(-h, h, -h, h - radius);
  s.lineTo(-h, -h + radius);
  s.quadraticCurveTo(-h, -h, -h + radius, -h);
  return s;
}

function stickerGeometry(size, radius) {
  const geo = new THREE.ShapeGeometry(roundedRectShape(size, radius), 4);
  // ShapeGeometry's UVs are raw x/y; remap to 0..1 so textures fill the sticker.
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, pos.getX(i) / size + 0.5, pos.getY(i) / size + 0.5);
  }
  return geo;
}

function letterTexture(letter, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = hex(STICKER_HEX[color]);
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = color === 'white' || color === 'yellow' ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.85)';
  g.font = 'bold 64px system-ui, -apple-system, Segoe UI, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(letter, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Orientation that turns a plane facing +z into one facing `normal`.
function stickerQuaternion(normal) {
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...normal));
}

function snapQuaternion(q) {
  const m = new THREE.Matrix4().makeRotationFromQuaternion(q);
  const e = m.elements;
  for (let i = 0; i < 16; i++) e[i] = Math.round(e[i]);
  return q.setFromRotationMatrix(m);
}

/**
 * Mount a Rubik's cube captcha in `target` (an element or a selector).
 *
 * Options:
 *   scramble        moves to scramble with, e.g. ["R", "U'", "F"] (from createChallenge)
 *   token           opaque challenge token from createChallenge, echoed back in the response
 *   scrambleLength  quarter turns for a client-side scramble when no `scramble` is given (default 5)
 *   inputName       name of the hidden form field that receives the response (default "rubiks-captcha-response")
 *   theme           "light" | "dark" (default "light")
 *   size            canvas size in CSS px (default 260)
 *   keyboard        enable U/D/L/R/F/B (+Shift for prime) when the widget has focus (default true)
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
    this.scramble = this.opts.scramble ? [...this.opts.scramble] : generateScramble(this.opts.scrambleLength);
    this.scramble.forEach(parseMove); // validate early
    this.moves = [];
    this.queue = [];
    this.solved = false;
    this.view = { ...DEFAULT_VIEW };
    this._raf = 0;
    this._tasks = new Set();

    injectStyles();
    this._buildDom();
    this._buildScene();
    this._resetCube();
    this._bindEvents();
    this._requestFrame();
  }

  // ---------- public API ----------

  /** Back to the scrambled start position (same scramble). */
  reset() {
    if (this.solved) return;
    this.queue.length = 0;
    this._cancelTasks();
    this.moves = [];
    this._resetCube();
    this._updateUi();
  }

  /** Replace the challenge, e.g. with a fresh one from the server. */
  setChallenge({ scramble, token } = {}) {
    this.opts.token = token;
    this.scramble = scramble ? [...scramble] : generateScramble(this.opts.scrambleLength);
    this.scramble.forEach(parseMove);
    this.solved = false;
    this.el.classList.remove('rcap--solved');
    this.input.value = '';
    this.reset();
  }

  turn(move) {
    parseMove(move);
    if (this.solved) return;
    this.queue.push({ move, undo: false });
    this._pump();
  }

  undo() {
    if (this.solved) return;
    this.queue.push({ undo: true });
    this._pump();
  }

  getResponse() {
    if (!this.solved) return null;
    return { token: this.opts.token ?? null, scramble: this.scramble, moves: [...this.moves] };
  }

  destroy() {
    cancelAnimationFrame(this._raf);
    this._cancelTasks();
    this._unbind?.();
    this.renderer.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      [].concat(o.material ?? []).forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
    });
    this.el.remove();
  }

  // ---------- DOM ----------

  _buildDom() {
    const el = document.createElement('div');
    el.className = `rcap rcap--${this.opts.theme}`;
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', "Rubik's cube verification");
    el.innerHTML = `
      <div class="rcap-head">
        <div class="rcap-title">Solve the cube</div>
        <div class="rcap-sub">Turn the faces until each side is one colour.</div>
      </div>
      <div class="rcap-stage">
        <canvas class="rcap-canvas" aria-hidden="true"></canvas>
        <div class="rcap-view">
          <button type="button" data-view="up" aria-label="Tilt view up">▲</button>
          <button type="button" data-view="left" aria-label="Rotate view left">◀</button>
          <button type="button" data-view="home" aria-label="Reset view">●</button>
          <button type="button" data-view="right" aria-label="Rotate view right">▶</button>
          <button type="button" data-view="down" aria-label="Tilt view down">▼</button>
        </div>
        <div class="rcap-done" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>Verified</span>
        </div>
      </div>
      <div class="rcap-moves">
        ${FACE_ORDER.map((f) => this._faceButtons(f)).join('')}
      </div>
      <div class="rcap-foot">
        <span class="rcap-count" aria-live="polite"></span>
        <span class="rcap-actions">
          <button type="button" data-action="undo">Undo</button>
          <button type="button" data-action="reset">Reset</button>
        </span>
      </div>
      <input type="hidden" />
    `;
    this.el = el;
    this.canvas = el.querySelector('canvas');
    this.countEl = el.querySelector('.rcap-count');
    this.input = el.querySelector('input[type=hidden]');
    this.input.name = this.opts.inputName;
    el.style.setProperty('--rcap-size', `${this.opts.size}px`);
    this.root.appendChild(el);
  }

  _faceButtons(face) {
    const color = hex(STICKER_HEX[FACES[face].color]);
    const name = FACE_NAMES[face];
    return `
      <div class="rcap-face" style="--face:${color}">
        <span class="rcap-face-label"><i></i>${face}</span>
        <button type="button" data-move="${face}" aria-label="Turn ${name} face clockwise" title="${face}  (key ${face})">↻</button>
        <button type="button" data-move="${face}'" aria-label="Turn ${name} face counter-clockwise" title="${face}'  (Shift+${face})">↺</button>
      </div>`;
  }

  _updateUi() {
    const n = this.moves.length;
    this.countEl.textContent = this.solved ? `Solved in ${n} move${n === 1 ? '' : 's'}` : `${n} move${n === 1 ? '' : 's'}`;
    this.el.querySelectorAll('.rcap-moves button, .rcap-actions button').forEach((b) => {
      b.disabled = this.solved;
    });
  }

  // ---------- three.js ----------

  _buildScene() {
    const size = this.opts.size;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(size, size, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(3, 5, 4);
    this.camera.add(key);
    this.scene.add(this.camera);

    this.cubeGroup = new THREE.Group();
    this.scene.add(this.cubeGroup);

    this._bodyGeo = new THREE.BoxGeometry(0.96, 0.96, 0.96);
    this._bodyMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.55 });
    this._stickerGeo = stickerGeometry(0.84, 0.12);
    this._stickerMats = {};
    for (const [color, h] of Object.entries(STICKER_HEX)) {
      this._stickerMats[color] = new THREE.MeshStandardMaterial({ color: h, roughness: 0.35 });
    }
    this._centerMats = {};
    for (const [face, { color }] of Object.entries(FACES)) {
      this._centerMats[face] = new THREE.MeshStandardMaterial({ map: letterTexture(face, color), roughness: 0.35 });
    }
    this._applyView();
  }

  _resetCube() {
    for (const m of this.meshes ?? []) {
      this.cubeGroup.remove(m);
    }
    this.cube = applyMoves(createSolvedCube(), this.scramble);
    // Build meshes from the *solved* layout, then place them where the
    // scramble left each cubie, so stickers stay attached to their cubie.
    const solved = createSolvedCube();
    this.meshes = solved.cubies.map((c) => {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(this._bodyGeo, this._bodyMat));
      const isCenter = c.stickers.length === 1;
      for (const s of c.stickers) {
        const face = Object.keys(FACES).find((f) => FACES[f].color === s.color);
        const st = new THREE.Mesh(this._stickerGeo, isCenter ? this._centerMats[face] : this._stickerMats[s.color]);
        st.quaternion.copy(stickerQuaternion(s.normal));
        st.position.set(...s.normal.map((v) => v * 0.481));
        mesh.add(st);
      }
      mesh.position.set(...c.pos);
      this.cubeGroup.add(mesh);
      return mesh;
    });
    // Replay the scramble on the meshes instantly.
    const replay = createSolvedCube();
    for (const move of this.scramble) {
      const ids = layerCubies(replay, move).map((c) => c.id);
      this._rotateMeshes(ids, move, 1);
      this._bakeMeshes(ids);
      applyMove(replay, move);
    }
    this._requestFrame();
  }

  _pivotQuaternion(move, t) {
    const { normal, sign } = parseMove(move);
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...normal), (sign * Math.PI * t) / 2);
  }

  _rotateMeshes(ids, move, t) {
    const pivot = this._pivot ?? (this._pivot = new THREE.Group());
    if (!pivot.parent) {
      pivot.quaternion.identity();
      this.cubeGroup.add(pivot);
      ids.forEach((id) => pivot.attach(this.meshes[id]));
    }
    pivot.quaternion.copy(this._pivotQuaternion(move, t));
  }

  _bakeMeshes(ids) {
    const pivot = this._pivot;
    pivot.updateMatrixWorld(true);
    ids.forEach((id) => {
      const m = this.meshes[id];
      this.cubeGroup.attach(m);
      m.position.set(Math.round(m.position.x), Math.round(m.position.y), Math.round(m.position.z));
      snapQuaternion(m.quaternion);
    });
    this.cubeGroup.remove(pivot);
  }

  _pump() {
    if (this._busy || this.solved) return;
    const next = this.queue.shift();
    if (!next) return;
    let move = next.move;
    if (next.undo) {
      if (!this.moves.length) return this._pump();
      move = invertMove(this.moves[this.moves.length - 1]);
    }
    this._busy = true;
    const ids = layerCubies(this.cube, move).map((c) => c.id);
    this._animate(TURN_MS, (t) => this._rotateMeshes(ids, move, ease(t)), () => {
      this._bakeMeshes(ids);
      applyMove(this.cube, move);
      if (next.undo) this.moves.pop();
      else this.moves.push(move);
      this._busy = false;
      const solved = isSolved(this.cube);
      this.opts.onMove?.({ move, moves: [...this.moves], solved });
      if (solved) this._onSolved();
      this._updateUi();
      this._pump();
    });
  }

  _onSolved() {
    this.solved = true;
    this.queue.length = 0;
    this.el.classList.add('rcap--solved');
    const res = this.getResponse();
    this.input.value = JSON.stringify(res.token ? { token: res.token, moves: res.moves } : res);
    this.input.dispatchEvent(new Event('change', { bubbles: true }));
    this.opts.onSuccess?.(res);
  }

  _applyView() {
    const { az, el } = this.view;
    const r = 11;
    this.camera.position.set(r * Math.cos(el) * Math.sin(az), r * Math.sin(el), r * Math.cos(el) * Math.cos(az));
    this.camera.up.set(0, Math.cos(el) >= 0 ? 1 : -1, 0);
    this.camera.lookAt(0, 0, 0);
    this._requestFrame();
  }

  _moveView(dAz, dEl, absolute) {
    const from = { ...this.view };
    const limit = Math.PI / 2 - 0.05;
    const to = absolute ?? {
      az: from.az + dAz,
      el: Math.max(-limit, Math.min(limit, from.el + dEl)),
    };
    this._animate(VIEW_MS, (t) => {
      const k = ease(t);
      this.view.az = from.az + (to.az - from.az) * k;
      this.view.el = from.el + (to.el - from.el) * k;
      this._applyView();
    });
  }

  // ---------- loop ----------

  _animate(ms, step, done) {
    const task = { start: performance.now(), ms, step, done };
    this._tasks.add(task);
    this._requestFrame();
    return task;
  }

  _cancelTasks() {
    this._tasks.clear();
    if (this._pivot?.parent) this._bakeMeshes(this._pivot.children.map((m) => this.meshes.indexOf(m)));
    this._busy = false;
  }

  _requestFrame() {
    if (!this._raf) this._raf = requestAnimationFrame((now) => this._frame(now));
  }

  _frame(now) {
    this._raf = 0;
    for (const task of [...this._tasks]) {
      const t = Math.min(1, (now - task.start) / task.ms);
      task.step(t);
      if (t >= 1) {
        this._tasks.delete(task);
        task.done?.();
      }
    }
    this.renderer.render(this.scene, this.camera);
    if (this._tasks.size) this._requestFrame();
  }

  // ---------- input ----------

  _bindEvents() {
    const el = this.el;
    const onClick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.move) this.turn(b.dataset.move);
      else if (b.dataset.action === 'undo') this.undo();
      else if (b.dataset.action === 'reset') this.reset();
      else if (b.dataset.view) {
        const q = Math.PI / 2;
        if (b.dataset.view === 'left') this._moveView(-q, 0);
        if (b.dataset.view === 'right') this._moveView(q, 0);
        if (b.dataset.view === 'up') this._moveView(0, -Math.PI / 3);
        if (b.dataset.view === 'down') this._moveView(0, Math.PI / 3);
        if (b.dataset.view === 'home') {
          const turns = Math.round((this.view.az - DEFAULT_VIEW.az) / (2 * Math.PI));
          this._moveView(0, 0, { az: DEFAULT_VIEW.az + turns * 2 * Math.PI, el: DEFAULT_VIEW.el });
        }
      }
    };

    const onKey = (e) => {
      if (!this.opts.keyboard || e.metaKey || e.altKey) return;
      if ((e.ctrlKey && e.key.toLowerCase() === 'z') || e.key === 'Backspace') {
        e.preventDefault();
        return this.undo();
      }
      if (e.ctrlKey) return;
      const k = e.key.toUpperCase();
      if (FACES[k]) {
        e.preventDefault();
        this.turn(e.shiftKey ? `${k}'` : k);
      }
      const arrows = { ArrowLeft: [-Math.PI / 2, 0], ArrowRight: [Math.PI / 2, 0], ArrowUp: [0, -Math.PI / 3], ArrowDown: [0, Math.PI / 3] };
      if (arrows[e.key]) {
        e.preventDefault();
        this._moveView(...arrows[e.key]);
      }
    };

    // Drag on the canvas to orbit the view.
    let drag = null;
    const onDown = (e) => {
      drag = { x: e.clientX, y: e.clientY, view: { ...this.view } };
      this.canvas.setPointerCapture(e.pointerId);
    };
    const onMoveP = (e) => {
      if (!drag) return;
      const k = Math.PI / this.opts.size;
      const limit = Math.PI / 2 - 0.05;
      this.view.az = drag.view.az - (e.clientX - drag.x) * k;
      this.view.el = Math.max(-limit, Math.min(limit, drag.view.el + (e.clientY - drag.y) * k));
      this._applyView();
    };
    const onUp = () => {
      drag = null;
    };

    el.addEventListener('click', onClick);
    el.addEventListener('keydown', onKey);
    this.canvas.addEventListener('pointerdown', onDown);
    this.canvas.addEventListener('pointermove', onMoveP);
    this.canvas.addEventListener('pointerup', onUp);
    this.canvas.addEventListener('pointercancel', onUp);
    this._unbind = () => {
      el.removeEventListener('click', onClick);
      el.removeEventListener('keydown', onKey);
    };
    this._updateUi();
  }
}
