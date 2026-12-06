// Pure Rubik's cube model: no DOM, no three.js. Safe to use in Node for
// server-side verification.
//
// The cube is 26 cubies on integer coordinates in {-1, 0, 1}^3. Each cubie
// carries its stickers as { normal: [x, y, z], color }. A face turn rotates
// every cubie in a layer (positions and sticker normals) by 90 degrees.
// "Solved" means every sticker facing the same direction has the same color,
// which holds regardless of how the whole cube is oriented.

export const FACES = {
  U: { normal: [0, 1, 0], color: 'white' },
  D: { normal: [0, -1, 0], color: 'yellow' },
  R: { normal: [1, 0, 0], color: 'red' },
  L: { normal: [-1, 0, 0], color: 'orange' },
  F: { normal: [0, 0, 1], color: 'green' },
  B: { normal: [0, 0, -1], color: 'blue' },
};

export const MOVES = Object.keys(FACES).flatMap((f) => [f, `${f}'`]);

const MOVE_RE = /^([UDRLFB])('?)$/;

export function parseMove(move) {
  const m = MOVE_RE.exec(move);
  if (!m) throw new Error(`Invalid move: ${JSON.stringify(move)}`);
  // Clockwise when looking at the face = rotation of -90deg about its normal.
  return { face: m[1], normal: FACES[m[1]].normal, sign: m[2] ? 1 : -1 };
}

export function invertMove(move) {
  const { face, sign } = parseMove(move);
  return sign === -1 ? `${face}'` : face;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// Rotate integer vector v by sign*90deg about unit axis n (Rodrigues, cos=0).
export function rotate90(v, n, sign) {
  const c = cross(n, v);
  const d = dot(n, v);
  return [0, 1, 2].map((i) => sign * c[i] + n[i] * d + 0);
}

export function createSolvedCube() {
  const cubies = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (x === 0 && y === 0 && z === 0) continue;
        const pos = [x, y, z];
        const stickers = Object.values(FACES)
          .filter(({ normal }) => dot(normal, pos) === 1)
          .map(({ normal, color }) => ({ normal: [...normal], color }));
        cubies.push({ id: cubies.length, home: [...pos], pos, stickers });
      }
    }
  }
  return { cubies };
}

export function cloneCube(cube) {
  return {
    cubies: cube.cubies.map((c) => ({
      id: c.id,
      home: [...c.home],
      pos: [...c.pos],
      stickers: c.stickers.map((s) => ({ normal: [...s.normal], color: s.color })),
    })),
  };
}

// Cubies affected by a move (those in the turning layer).
export function layerCubies(cube, move) {
  const { normal } = parseMove(move);
  return cube.cubies.filter((c) => dot(c.pos, normal) === 1);
}

// Mutates and returns the cube.
export function applyMove(cube, move) {
  const { normal, sign } = parseMove(move);
  for (const c of cube.cubies) {
    if (dot(c.pos, normal) !== 1) continue;
    c.pos = rotate90(c.pos, normal, sign);
    for (const s of c.stickers) s.normal = rotate90(s.normal, normal, sign);
  }
  return cube;
}

export function applyMoves(cube, moves) {
  for (const m of moves) applyMove(cube, m);
  return cube;
}

export function isSolved(cube) {
  const seen = new Map();
  for (const c of cube.cubies) {
    for (const s of c.stickers) {
      const key = s.normal.join(',');
      const prev = seen.get(key);
      if (prev === undefined) seen.set(key, s.color);
      else if (prev !== s.color) return false;
    }
  }
  return true;
}

export const DEFAULT_SCRAMBLE_LENGTH = 5;

const OPPOSITE = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };
const FACE_RANK = { U: 0, D: 1, L: 2, R: 3, F: 4, B: 5 };

// ---- fast sticker-permutation model, used only for the distance search ----

let PERM = null; // move -> Int8Array, sticker slot i moves to slot PERM[i]
function permutations() {
  if (PERM) return PERM;
  const slots = [];
  for (const c of createSolvedCube().cubies) {
    for (const s of c.stickers) slots.push(`${c.pos}|${s.normal}`);
  }
  const index = new Map(slots.map((k, i) => [k, i]));
  PERM = {};
  for (const m of MOVES) {
    const { normal, sign } = parseMove(m);
    PERM[m] = Int8Array.from(slots, (k) => {
      const [pos, n] = k.split('|').map((v) => v.split(',').map(Number));
      if (dot(pos, normal) !== 1) return index.get(k);
      return index.get(`${rotate90(pos, normal, sign)}|${rotate90(n, normal, sign)}`);
    });
  }
  return PERM;
}

function facelets(moves) {
  const P = permutations();
  let state = Int8Array.from({ length: 54 }, (_, i) => i); // slot -> original sticker
  for (const m of moves) {
    const next = new Int8Array(54);
    for (let i = 0; i < 54; i++) next[P[m][i]] = state[i];
    state = next;
  }
  return state;
}

/**
 * True if the cube left by `moves` can be solved in fewer than `depth`
 * quarter turns. Depth-first search with the usual pruning (never undo the
 * last move, never turn a face three times in a row, put commuting opposite
 * faces in a fixed order). Fine up to depth ~6 (tens of ms).
 */
export function solvableWithin(moves, depth) {
  const P = permutations();
  // Solved = every sticker sits on the face it started on. Centres never move,
  // so compare each slot's sticker colour against the slot's home colour.
  const home = createSolvedCube().cubies.flatMap((c) => c.stickers.map((s) => s.color));
  const solved = (st) => st.every((orig, slot) => home[orig] === home[slot]);
  const apply = (st, m) => {
    const next = new Int8Array(54);
    for (let i = 0; i < 54; i++) next[P[m][i]] = st[i];
    return next;
  };
  const dfs = (st, left, prev, prev2) => {
    if (solved(st)) return true;
    if (left === 0) return false;
    for (const m of MOVES) {
      if (prev) {
        if (prev[0] === m[0] && prev !== m) continue; // undoes prev
        if (prev === m && prev2 === m) continue; // X X X = X'
        if (OPPOSITE[prev[0]] === m[0] && FACE_RANK[m[0]] < FACE_RANK[prev[0]]) continue;
      }
      if (dfs(apply(st, m), left - 1, m, prev)) return true;
    }
    return false;
  };
  for (let d = 0; d < depth; d++) if (dfs(facelets(moves), d, null, null)) return true;
  return false;
}

// Random scramble of `length` quarter turns where no move is wasted: the
// result can't be solved in fewer than `length` turns (checked exactly up to
// 6 moves; longer scrambles only get the move-sequence rules). The rules: no
// face twice in a row, and no X Y X with X and Y opposite faces (which would
// collapse to X2 Y). `random` can be swapped for a CSPRNG (the server does).
export function generateScramble(length = DEFAULT_SCRAMBLE_LENGTH, random = Math.random) {
  if (!Number.isInteger(length) || length < 1) {
    throw new Error('Scramble length must be a positive integer');
  }
  for (;;) {
    const moves = [];
    while (moves.length < length) {
      const m = MOVES[Math.floor(random() * MOVES.length)];
      const prev = moves[moves.length - 1];
      const prev2 = moves[moves.length - 2];
      if (prev && prev[0] === m[0]) continue;
      if (prev2 && prev2[0] === m[0] && OPPOSITE[prev[0]] === m[0]) continue;
      moves.push(m);
    }
    if (length <= 6 ? !solvableWithin(moves, length) : !isSolved(applyMoves(createSolvedCube(), moves))) {
      return moves;
    }
  }
}

// Replays scramble + solution from a solved cube and reports whether it ends
// solved. Rejects anything that isn't a list of valid moves.
export function checkSolution(scramble, solution, { maxMoves = 200 } = {}) {
  if (!Array.isArray(scramble) || !Array.isArray(solution)) return false;
  if (solution.length > maxMoves) return false;
  try {
    const cube = applyMoves(createSolvedCube(), scramble);
    applyMoves(cube, solution);
    return isSolved(cube);
  } catch {
    return false;
  }
}
