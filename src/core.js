// Pure Rubik's cube model: no DOM, no WebGL. Safe to use in Node for
// server-side verification.
//
// Right-handed world: R = +x, U = +y, F = +z. The cube is 26 cubies on
// integer coordinates in {-1, 0, 1}^3. Each cubie has a position and an
// orientation `rot` (three integer column vectors: where its local x, y and z
// axes point). Stickers are stored in the cubie's home frame and never change.
// A turn rotates every cubie in a layer by 90 degrees, all in exact integers,
// so there is no floating-point drift no matter how many moves are made.

export const FACES = {
  U: { normal: [0, 1, 0], color: 'white' },
  D: { normal: [0, -1, 0], color: 'yellow' },
  R: { normal: [1, 0, 0], color: 'red' },
  L: { normal: [-1, 0, 0], color: 'orange' },
  F: { normal: [0, 0, 1], color: 'green' },
  B: { normal: [0, 0, -1], color: 'blue' },
};

export const MOVES = Object.keys(FACES).flatMap((f) => [f, `${f}'`]);

// WCA random-move scrambles for 3x3 were 25 moves; at that length the cube is
// as mixed as a random-state scramble for any human purpose.
export const DEFAULT_SCRAMBLE_LENGTH = 25;

const OPPOSITE = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };

export function parseMove(move) {
  if (typeof move !== 'string' || !/^[UDRLFB]'?$/.test(move)) {
    throw new Error(`Invalid move: ${JSON.stringify(move)}`);
  }
  // Clockwise when looking at the face = rotation of -90deg about its normal.
  return { face: move[0], normal: FACES[move[0]].normal, sign: move[1] ? 1 : -1 };
}

export const invertMove = (move) => (parseMove(move).sign === -1 ? `${move}'` : move[0]);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Rotate integer vector v by sign*90deg about unit axis n (Rodrigues, cos=0).
export function rotate90(v, n, sign) {
  const d = dot(n, v);
  return [
    sign * (n[1] * v[2] - n[2] * v[1]) + n[0] * d + 0,
    sign * (n[2] * v[0] - n[0] * v[2]) + n[1] * d + 0,
    sign * (n[0] * v[1] - n[1] * v[0]) + n[2] * d + 0,
  ];
}

/** Where a home-frame direction `n` points now, for cubie `c`. */
export function worldNormal(c, n) {
  const r = c.rot;
  return [0, 1, 2].map((i) => n[0] * r[0][i] + n[1] * r[1][i] + n[2] * r[2][i] + 0);
}

export function createSolvedCube() {
  const cubies = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        if (!x && !y && !z) continue;
        const pos = [x, y, z];
        cubies.push({
          id: cubies.length,
          pos,
          rot: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
          stickers: Object.entries(FACES)
            .filter(([, f]) => dot(f.normal, pos) === 1)
            .map(([face, f]) => ({ face, normal: f.normal, color: f.color })),
        });
      }
    }
  }
  return { cubies };
}

export const inLayer = (c, move) => dot(c.pos, parseMove(move).normal) === 1;

// Mutates and returns the cube.
export function applyMove(cube, move) {
  const { normal, sign } = parseMove(move);
  for (const c of cube.cubies) {
    if (dot(c.pos, normal) !== 1) continue;
    c.pos = rotate90(c.pos, normal, sign);
    c.rot = c.rot.map((v) => rotate90(v, normal, sign));
  }
  return cube;
}

export function applyMoves(cube, moves) {
  for (const m of moves) applyMove(cube, m);
  return cube;
}

// Solved = all stickers facing the same way share a colour. This ignores
// centre orientation, which a plain 3x3 can't show.
export function isSolved(cube) {
  const seen = {};
  for (const c of cube.cubies) {
    for (const s of c.stickers) {
      const key = worldNormal(c, s.normal).join();
      if ((seen[key] ??= s.color) !== s.color) return false;
    }
  }
  return true;
}

// Random-move scramble of `length` quarter turns. No face twice in a row, and
// no X Y X where Y is X's opposite face (that collapses to X2 Y), so no turns
// cancel or merge. `random` can be swapped for a CSPRNG (the server does).
export function generateScramble(length = DEFAULT_SCRAMBLE_LENGTH, random = Math.random) {
  if (!Number.isInteger(length) || length < 1) {
    throw new Error('Scramble length must be a positive integer');
  }
  for (;;) {
    const moves = [];
    while (moves.length < length) {
      const m = MOVES[Math.floor(random() * MOVES.length)];
      const [p1, p2] = [moves.at(-1)?.[0], moves.at(-2)?.[0]];
      if (p1 === m[0] || (p2 === m[0] && OPPOSITE[p1] === m[0])) continue;
      moves.push(m);
    }
    if (!isSolved(applyMoves(createSolvedCube(), moves))) return moves;
  }
}

// Replays scramble + solution from a solved cube and reports whether it ends
// solved. Rejects anything that isn't a list of valid moves. A full scramble
// takes a beginner a few hundred quarter turns, so the cap is generous.
export function checkSolution(scramble, solution, { maxMoves = 2000 } = {}) {
  if (!Array.isArray(scramble) || !Array.isArray(solution)) return false;
  if (solution.length > maxMoves) return false;
  try {
    return isSolved(applyMoves(applyMoves(createSolvedCube(), scramble), solution));
  } catch {
    return false;
  }
}
