import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SCRAMBLE_LENGTH, MOVES, applyMove, applyMoves, checkSolution, createSolvedCube,
  generateScramble, invertMove, isSolved, worldNormal,
} from '../src/core.js';

const stickerAt = (cube, pos, normal) => {
  const c = cube.cubies.find((c) => c.pos.join() === pos.join());
  return c.stickers.find((s) => worldNormal(c, s.normal).join() === normal.join())?.color;
};
const det = ([a, b, c]) =>
  a[0] * (b[1] * c[2] - b[2] * c[1]) - b[0] * (a[1] * c[2] - a[2] * c[1]) + c[0] * (a[1] * b[2] - a[2] * b[1]);

// Every position used once, orientations are proper rotations, every sticker
// faces outward from its own position, and each face shows 9 stickers.
function assertValid(cube) {
  assert.equal(cube.cubies.length, 26);
  assert.equal(new Set(cube.cubies.map((c) => c.pos.join())).size, 26);
  const perFace = {};
  for (const c of cube.cubies) {
    assert.equal(det(c.rot), 1);
    for (const s of c.stickers) {
      const n = worldNormal(c, s.normal);
      const axis = n.findIndex((v) => v !== 0);
      assert.equal(n.reduce((a, v) => a + Math.abs(v), 0), 1);
      assert.equal(c.pos[axis], n[axis]);
      perFace[n.join()] = (perFace[n.join()] ?? 0) + 1;
    }
  }
  assert.deepEqual(Object.values(perFace), [9, 9, 9, 9, 9, 9]);
}

test('solved cube is solved and has 54 stickers', () => {
  const cube = createSolvedCube();
  assert.equal(cube.cubies.reduce((n, c) => n + c.stickers.length, 0), 54);
  assert.ok(isSolved(cube));
  assertValid(cube);
});

test('every move: unsolves, moves 9 cubies, x4 and inverse are identity', () => {
  for (const m of MOVES) {
    const before = JSON.stringify(createSolvedCube());
    const cube = applyMove(createSolvedCube(), m);
    assert.ok(!isSolved(cube), m);
    assertValid(cube);
    const moved = cube.cubies.filter((c, i) => JSON.stringify(c) !== JSON.stringify(JSON.parse(before).cubies[i]));
    assert.equal(moved.length, 9, `${m} turns 9 cubies`);
    assert.equal(JSON.stringify(applyMoves(cube, [m, m, m])), before, `${m} x4`);
    assert.equal(JSON.stringify(applyMoves(createSolvedCube(), [m, invertMove(m)])), before);
  }
});

test('R clockwise sends the front-right column up (standard notation)', () => {
  const cube = applyMove(createSolvedCube(), 'R');
  assert.equal(stickerAt(cube, [1, 1, 1], [0, 1, 0]), 'green');
  assert.equal(stickerAt(cube, [1, 1, 0], [0, 1, 0]), 'green');
  assert.equal(stickerAt(cube, [1, 0, 1], [0, 0, 1]), 'yellow');
});

test('U clockwise sends the front row to the left face', () => {
  const cube = applyMove(createSolvedCube(), 'U');
  assert.equal(stickerAt(cube, [-1, 1, 0], [-1, 0, 0]), 'green');
  assert.equal(stickerAt(cube, [0, 1, 1], [0, 0, 1]), 'red');
});

test('F clockwise sends the top row of the front ring to the right', () => {
  assert.equal(stickerAt(applyMove(createSolvedCube(), 'F'), [1, 0, 1], [1, 0, 0]), 'white');
});

test("sexy move (R U R' U') has order 6", () => {
  const cube = createSolvedCube();
  for (let i = 1; i <= 6; i++) assert.equal(isSolved(applyMoves(cube, ['R', 'U', "R'", "U'"])), i === 6, `after ${i}`);
});

test('opposite faces commute', () => {
  for (const [a, b] of [['U', 'D'], ['L', "R'"], ["F", 'B']]) {
    assert.equal(JSON.stringify(applyMoves(createSolvedCube(), [a, b])), JSON.stringify(applyMoves(createSolvedCube(), [b, a])));
  }
});

test('solved check ignores twisted centres', () => {
  const twist = "U R L U U R' L' U R L U U R' L'".split(' ');
  const cube = applyMoves(createSolvedCube(), twist);
  const centre = cube.cubies.find((c) => c.pos.join() === '0,1,0');
  assert.notDeepEqual(centre.rot, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  assert.ok(isSolved(cube));
});

test('10,000 random moves stay valid and their inverse restores the cube', () => {
  const seq = Array.from({ length: 10000 }, () => MOVES[Math.floor(Math.random() * 12)]);
  const cube = applyMoves(createSolvedCube(), seq);
  assertValid(cube);
  applyMoves(cube, [...seq].reverse().map(invertMove));
  assert.equal(JSON.stringify(cube), JSON.stringify(createSolvedCube()));
});

test('default scramble is a full 25-move scramble with no cancelling turns', () => {
  assert.equal(DEFAULT_SCRAMBLE_LENGTH, 25);
  const opp = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };
  for (let i = 0; i < 200; i++) {
    const s = generateScramble();
    assert.equal(s.length, 25);
    for (let j = 1; j < s.length; j++) assert.notEqual(s[j][0], s[j - 1][0]);
    for (let j = 2; j < s.length; j++) assert.ok(!(s[j][0] === s[j - 2][0] && opp[s[j - 1][0]] === s[j][0]), s.join(' '));
  }
  // Mixed well: most stickers are off their home face.
  const cube = applyMoves(createSolvedCube(), generateScramble());
  const home = cube.cubies.flatMap((c) => c.stickers.filter((s) => worldNormal(c, s.normal).join() === s.normal.join()));
  assert.ok(home.length < 30, `${home.length} stickers still home`);
});

test('checkSolution accepts any solution and rejects junk', () => {
  const s = generateScramble();
  const inverse = [...s].reverse().map(invertMove);
  assert.ok(checkSolution(s, inverse));
  assert.ok(checkSolution(s, ['F', "F'", ...inverse]));
  assert.ok(!checkSolution(s, inverse.slice(1)));
  assert.ok(!checkSolution(s, ['X']));
  assert.ok(!checkSolution(s, 'R'));
  assert.ok(!checkSolution(s, inverse, { maxMoves: 10 }));
});

test('slices: M follows L, E follows D, S follows F, and they undo', () => {
  // The sticker in the middle of the front, top and front faces moves down, right, right.
  const cases = { M: [[0, 0, 1], [0, -1, 0]], E: [[0, 0, 1], [1, 0, 0]], S: [[0, 1, 0], [1, 0, 0]] };
  for (const [m, [from, to]] of Object.entries(cases)) {
    const before = stickerAt(createSolvedCube(), from, from);
    const cube = applyMove(createSolvedCube(), m);
    assert.equal(stickerAt(cube, to, to), before, m);
    assertValid(cube);
    assert.ok(!isSolved(cube));
    assert.ok(isSolved(applyMove(cube, invertMove(m))));
    assert.ok(isSolved(applyMoves(createSolvedCube(), [m, m, m, m])));
  }
});

test('turning every layer the same way is a whole-cube turn, which is still solved', () => {
  for (const moves of [["R", "M'", "L'"], ["U", "E'", "D'"], ["F", "S", "B'"]]) {
    assert.ok(isSolved(applyMoves(createSolvedCube(), moves)), moves.join(' '));
  }
  assert.ok(checkSolution(['R'], ["M'", "L'"]));
});

test('scrambles never use slices', () => {
  assert.ok(MOVES.every((m) => !'MES'.includes(m[0])));
  assert.throws(() => applyMove(createSolvedCube(), 'x'));
});
