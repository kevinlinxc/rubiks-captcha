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

// Random scramble of `length` quarter turns that never undoes the previous
// move or turns the same face twice in a row, and is never already solved.
// `random` can be swapped for a CSPRNG (the server helper does this).
export function generateScramble(length = 3, random = Math.random) {
  if (!Number.isInteger(length) || length < 1) {
    throw new Error('Scramble length must be a positive integer');
  }
  for (;;) {
    const moves = [];
    while (moves.length < length) {
      const m = MOVES[Math.floor(random() * MOVES.length)];
      const prev = moves[moves.length - 1];
      if (prev && prev[0] === m[0]) continue;
      moves.push(m);
    }
    if (!isSolved(applyMoves(createSolvedCube(), moves))) return moves;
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
