// Tiny purpose-built WebGL renderer for the cube: one shader, one vertex
// buffer, 26 draw calls, no dependencies. Renders only when asked.

const STICKER_RGB = {
  white: [0.96, 0.96, 0.95],
  yellow: [1, 0.84, 0],
  red: [0.79, 0.1, 0.2],
  orange: [1, 0.4, 0.05],
  green: [0, 0.64, 0.4],
  blue: [0.05, 0.36, 0.78],
};
export const STICKER_HEX = Object.fromEntries(
  Object.entries(STICKER_RGB).map(([k, v]) => [k, `#${v.map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`]),
);
const BODY_RGB = [0.07, 0.07, 0.08];
const LABELS = 'UDRLFB';

const VS = `attribute vec3 p,n,c,t;uniform mat4 M,V;varying vec3 vn,vc,vt;
void main(){vn=(M*vec4(n,0.)).xyz;vc=c;vt=t;gl_Position=V*M*vec4(p,1.);}`;
const FS = `precision mediump float;uniform vec3 L;uniform sampler2D T;varying vec3 vn,vc,vt;
void main(){vec3 c=vc;if(vt.z>0.){float a=texture2D(T,vt.xy).a*.7;
c=mix(c,dot(c,vec3(.3,.59,.11))>.6?c*.35:vec3(1.),a);}
gl_FragColor=vec4(c*(.62+.5*max(dot(normalize(vn),L),0.)),1.);}`;

// ---- minimal column-major mat4 helpers ----
const mul = (a, b) => {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++)
      o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
  return o;
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (v) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l);
};
function viewProj(eye, up, fovY, aspect) {
  const z = norm(eye), x = norm(cross(up, z)), y = cross(z, x);
  const view = [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]), -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]), -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1];
  const f = 1 / Math.tan(fovY / 2), near = 4, far = 20;
  const proj = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0];
  return mul(proj, view);
}
// Rotation by `angle` about unit axis n, as a mat4.
function axisAngle(n, angle) {
  const [x, y, z] = n, c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
  return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0,
    t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1];
}

// ---- geometry ----
function quadVerts(out, n, up, half, offset, rgb, label) {
  // Rounded rectangle facing n, `up` is the reading direction for labels.
  const right = cross(up, n), r = half * 0.16, pts = [];
  for (const [cx, cy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let k = 0; k <= 4; k++) {
      const a = ((a0 + k / 4) * Math.PI) / 2;
      pts.push([cx * (half - r) + r * Math.cos(a), cy * (half - r) + r * Math.sin(a)]);
    }
  }
  const at = ([u, v]) => [0, 1, 2].map((i) => n[i] * offset + right[i] * u + up[i] * v);
  const uv = ([u, v]) => (label < 0 ? [0, 0, 0] : [(label + 0.5 + u / half / 2) / 6, 0.5 - v / half / 2, 1]);
  for (let i = 0; i < pts.length; i++) {
    for (const p of [[0, 0], pts[i], pts[(i + 1) % pts.length]]) out.push(...at(p), ...n, ...rgb, ...uv(p));
  }
}

function boxVerts(out) {
  for (let a = 0; a < 3; a++) {
    for (const s of [1, -1]) {
      const n = [0, 0, 0], u = [0, 0, 0], v = [0, 0, 0];
      n[a] = s; u[(a + 1) % 3] = 1; v[(a + 2) % 3] = s;
      const c = (i, j) => [0, 1, 2].map((k) => (n[k] + u[k] * i + v[k] * j) * 0.48);
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) out.push(...c(i, j), ...n, ...BODY_RGB, 0, 0, 0);
    }
  }
}

function labelAtlas() {
  const cv = document.createElement('canvas');
  cv.width = 384; cv.height = 64;
  const g = cv.getContext('2d');
  g.font = 'bold 40px system-ui,-apple-system,Segoe UI,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  [...LABELS].forEach((l, i) => g.fillText(l, i * 64 + 32, 35));
  return cv;
}

/**
 * @param canvas HTMLCanvasElement
 * @param cubies the solved cube's cubies (from createSolvedCube), for geometry
 * @returns {{ draw(cube, view, anim), resize(px), lost: boolean, dispose() } | null}
 */
export function createRenderer(canvas, cubies) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true }) || canvas.getContext('webgl', { antialias: true, alpha: true });
  if (!gl) return null;

  const data = [], ranges = [];
  for (const c of cubies) {
    const start = data.length / 12;
    boxVerts(data);
    for (const s of c.stickers) {
      const up = s.normal[1] ? [0, 0, -s.normal[1]] : [0, 1, 0];
      quadVerts(data, s.normal, up, 0.42, 0.482, STICKER_RGB[s.color], c.stickers.length === 1 ? LABELS.indexOf(s.face) : -1);
    }
    ranges.push([start, data.length / 12 - start]);
  }
  const verts = new Float32Array(data);
  const atlas = labelAtlas();

  let prog, U;
  const init = () => {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      return s;
    };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    'pnct'.split('').forEach((name, i) => {
      const loc = gl.getAttribLocation(prog, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 48, i * 12);
    });
    U = { M: gl.getUniformLocation(prog, 'M'), V: gl.getUniformLocation(prog, 'V'), L: gl.getUniformLocation(prog, 'L') };
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 0);
  };
  init();

  const r = {
    lost: false,
    resize(px) {
      canvas.width = canvas.height = px;
    },
    /**
     * cube: current logical cube. view: { az, el }.
     * anim: { normal, angle, test(cubie) } for the layer mid-turn, or null.
     */
    draw(cube, view, anim) {
      if (r.lost) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const d = 11, { az, el } = view;
      const eye = [d * Math.cos(el) * Math.sin(az), d * Math.sin(el), d * Math.cos(el) * Math.cos(az)];
      gl.uniformMatrix4fv(U.V, false, viewProj(eye, [0, Math.cos(el) >= 0 ? 1 : -1, 0], 0.56, 1));
      // Key light from above-left of the camera.
      const fwd = norm(eye), side = norm(cross([0, 1, 0], fwd));
      gl.uniform3fv(U.L, norm([0, 1, 2].map((i) => fwd[i] * 0.8 - side[i] * 0.4 + (i === 1 ? 0.7 : 0))));
      const turn = anim && axisAngle(anim.normal, anim.angle);
      for (const c of cube.cubies) {
        const [a, b, e] = c.rot, p = c.pos;
        let m = [...a, 0, ...b, 0, ...e, 0, ...p, 1];
        if (turn && anim.test(c)) m = mul(turn, m);
        gl.uniformMatrix4fv(U.M, false, m);
        gl.drawArrays(gl.TRIANGLES, ...ranges[c.id]);
      }
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
  const onLost = (e) => {
    e.preventDefault();
    r.lost = true;
  };
  const onRestored = () => {
    r.lost = false;
    init();
    r.onRestore?.();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  return r;
}
