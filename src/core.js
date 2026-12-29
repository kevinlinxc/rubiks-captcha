// R = +x, U = +y, F = +z. `rot` holds where each cubie's local axes point;
// stickers are stored in the cubie's home frame.

export const FACES = {
  U: { normal: [0, 1, 0], color: 'white' },
  D: { normal: [0, -1, 0], color: 'yellow' },
  R: { normal: [1, 0, 0], color: 'red' },
  L: { normal: [-1, 0, 0], color: 'orange' },
  F: { normal: [0, 0, 1], color: 'green' },
  B: { normal: [0, 0, -1], color: 'blue' },
};

// Middle layers, each turning the same way as the face it is named after:
// M follows L, E follows D, S follows F.
export const SLICES = { M: 'L', E: 'D', S: 'F' };

// Face turns only: scrambles don't use slices.
export const MOVES = Object.keys(FACES).flatMap((f) => [f, `${f}'`]);

export const DEFAULT_SCRAMBLE_LENGTH = 25;

const OPPOSITE = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };

export function parseMove(move) {
  if (typeof move !== 'string' || !/^[UDRLFBMES]'?$/.test(move)) {
    throw new Error(`Invalid move: ${JSON.stringify(move)}`);
  }
  // Clockwise when looking at the face = rotation of -90deg about its normal.
  const slice = SLICES[move[0]];
  return { face: move[0], normal: FACES[slice ?? move[0]].normal, layer: slice ? 0 : 1, sign: move[1] ? 1 : -1 };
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

export const inLayer = (c, move) => {
  const { normal, layer } = parseMove(move);
  return dot(c.pos, normal) === layer;
};

export function applyMove(cube, move) {
  const { normal, layer, sign } = parseMove(move);
  for (const c of cube.cubies) {
    if (dot(c.pos, normal) !== layer) continue;
    c.pos = rotate90(c.pos, normal, sign);
    c.rot = c.rot.map((v) => rotate90(v, normal, sign));
  }
  return cube;
}

export function applyMoves(cube, moves) {
  for (const m of moves) applyMove(cube, m);
  return cube;
}

// Each side one colour, whichever side that is: slices and whole-cube turns
// move the centres. Ignores centre orientation.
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

// Skips X X and X Y X (Y opposite X) so no turns cancel or merge.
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

/**
 * Basic bot check. `times` is when each move was made, in ms. People speed up
 * and pause, so their gaps vary a lot. Scripts tend to play moves at a fixed
 * pace, or all at once. True when at least 80% of the gaps sit within 10%
 * (or 15 ms) of the median gap. Needs 11 moves, since a short solve can be
 * steady by chance. Also true when the moves average under 60 ms apart, which
 * is faster than anyone keeps up for a whole solve.
 */
export function looksRobotic(times) {
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  if (gaps.length < 10) return false;
  if (times.at(-1) - times[0] < gaps.length * 60) return true;
  const median = gaps[gaps.length >> 1], tolerance = Math.max(15, median * 0.1);
  return gaps.filter((g) => Math.abs(g - median) <= tolerance).length >= gaps.length * 0.8;
}

// Quarter turns left once turns that cancel out are dropped (R R' or R L R').
function countTurns(moves) {
  const stack = []; // runs of turns about one axis, as an amount per layer
  for (const move of moves) {
    const { normal, layer, sign } = parseMove(move);
    const axis = normal.findIndex(Boolean), side = normal[axis];
    let top = stack.at(-1);
    if (top?.axis !== axis) stack.push((top = { axis, turns: [0, 0, 0] }));
    const i = 1 + layer * side;
    top.turns[i] = (top.turns[i] + sign * side + 4) % 4;
    if (!top.turns.some(Boolean)) stack.pop();
  }
  return stack.flatMap((r) => r.turns).reduce((n, t) => n + (t === 3 ? 1 : t), 0);
}

/**
 * True when a solution takes under 30 quarter turns, not counting turns that
 * cancel out. Solver programs do that on a full scramble. People need far more.
 */
export const looksComputed = (solution) => countTurns(solution) < 30;

// The 24 ways a cubie can be turned.
const ROTATIONS = [];
for (const x of Object.values(FACES)) {
  for (const y of Object.values(FACES)) {
    if (dot(x.normal, y.normal) === 0) ROTATIONS.push([x.normal, y.normal, rotate90(y.normal, x.normal, 1)]);
  }
}

/**
 * The cube as a 26-letter string, one letter per cubie for how it is turned.
 * It says how the cube looks, not which moves got it there. Centre twists are
 * dropped, since they can't be seen and hint at the moves.
 */
export function encodeState(cube) {
  return createSolvedCube().cubies.map((home, i) => {
    const c = cube.cubies[i], centre = home.stickers.length === 1;
    const index = ROTATIONS.findIndex((rot) =>
      centre ? worldNormal({ rot }, home.pos).join() === c.pos.join() : rot.join() === c.rot.map((v) => v.map((n) => n + 0)).join());
    return String.fromCharCode(97 + index);
  }).join('');
}

export function decodeState(state) {
  if (typeof state !== 'string' || !/^[a-x]{26}$/.test(state)) throw new Error('Invalid cube state');
  const cube = createSolvedCube();
  cube.cubies.forEach((c, i) => {
    c.rot = ROTATIONS[state.charCodeAt(i) - 97].map((v) => [...v]);
    c.pos = worldNormal(c, c.pos);
  });
  return cube;
}

/** Whether `solution` solves the cube. `start` is a scramble (a list of moves) or a state from encodeState. */
export function checkSolution(start, solution, { maxMoves = 2000 } = {}) {
  if (!Array.isArray(solution)) return false;
  if (solution.length > maxMoves) return false;
  try {
    const cube = Array.isArray(start) ? applyMoves(createSolvedCube(), start) : decodeState(start);
    return isSolved(applyMoves(cube, solution));
  } catch {
    return false;
  }
}
