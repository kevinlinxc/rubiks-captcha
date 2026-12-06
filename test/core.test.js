import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MOVES, applyMove, applyMoves, checkSolution, createSolvedCube, generateScramble, invertMove, isSolved,
} from '../src/core.js';

const stickerAt = (cube, pos, normal) => {
  const c = cube.cubies.find((c) => c.pos.join() === pos.join());
  return c.stickers.find((s) => s.normal.join() === normal.join())?.color;
};

test('solved cube is solved and has 54 stickers', () => {
  const cube = createSolvedCube();
  assert.equal(cube.cubies.length, 26);
  assert.equal(cube.cubies.reduce((n, c) => n + c.stickers.length, 0), 54);
  assert.ok(isSolved(cube));
});

test('every single move unsolves, and four of them solve again', () => {
  for (const m of MOVES) {
    const cube = createSolvedCube();
    applyMove(cube, m);
    assert.ok(!isSolved(cube), m);
    applyMoves(cube, [m, m, m]);
    assert.ok(isSolved(cube), `${m} x4`);
  }
});

test('move followed by its inverse is identity', () => {
  for (const m of MOVES) assert.ok(isSolved(applyMoves(createSolvedCube(), [m, invertMove(m)])), m);
});

test('R clockwise sends the front-right column up (standard notation)', () => {
  const cube = applyMove(createSolvedCube(), 'R');
  // Up face, right column now shows the front colour (green).
  assert.equal(stickerAt(cube, [1, 1, 1], [0, 1, 0]), 'green');
  assert.equal(stickerAt(cube, [1, 1, 0], [0, 1, 0]), 'green');
  // Front face, right column now shows the bottom colour (yellow).
  assert.equal(stickerAt(cube, [1, 0, 1], [0, 0, 1]), 'yellow');
});

test('U clockwise sends the front row to the left face', () => {
  const cube = applyMove(createSolvedCube(), 'U');
  assert.equal(stickerAt(cube, [-1, 1, 0], [-1, 0, 0]), 'green');
  assert.equal(stickerAt(cube, [0, 1, 1], [0, 0, 1]), 'red');
});

test('F clockwise sends the top row of the front ring to the right', () => {
  const cube = applyMove(createSolvedCube(), 'F');
  assert.equal(stickerAt(cube, [1, 0, 1], [1, 0, 0]), 'white');
});

test('sexy move (R U R\' U\') has order 6', () => {
  const seq = ['R', 'U', "R'", "U'"];
  const cube = createSolvedCube();
  for (let i = 1; i <= 6; i++) {
    applyMoves(cube, seq);
    assert.equal(isSolved(cube), i === 6, `after ${i}`);
  }
});

test('scramble has requested length, no same-face repeats, never solved', () => {
  for (let i = 0; i < 200; i++) {
    const s = generateScramble(3);
    assert.equal(s.length, 3);
    for (let j = 1; j < s.length; j++) assert.notEqual(s[j][0], s[j - 1][0]);
    assert.ok(!isSolved(applyMoves(createSolvedCube(), s)));
  }
});

test('checkSolution accepts the inverse and rejects junk', () => {
  const s = generateScramble(4);
  const inverse = [...s].reverse().map(invertMove);
  assert.ok(checkSolution(s, inverse));
  assert.ok(!checkSolution(s, inverse.slice(1)));
  assert.ok(!checkSolution(s, ['X']));
  assert.ok(!checkSolution(s, 'R'));
  assert.ok(!checkSolution(s, inverse, { maxMoves: 2 }));
  // Any solution works, not just the literal inverse: add a no-op detour.
  assert.ok(checkSolution(s, ['F', "F'", ...inverse]));
});

test('default scramble is 5 moves and never shorter in disguise', async () => {
  const { DEFAULT_SCRAMBLE_LENGTH, solvableWithin } = await import('../src/core.js');
  assert.equal(DEFAULT_SCRAMBLE_LENGTH, 5);
  for (let i = 0; i < 30; i++) {
    const s = generateScramble();
    assert.equal(s.length, 5);
    assert.ok(!solvableWithin(s, 5), `${s.join(' ')} has a shorter solution`);
    assert.ok(solvableWithin(s, 6));
    // No X Y X with X/Y opposite faces.
    const opp = { U: 'D', D: 'U', L: 'R', R: 'L', F: 'B', B: 'F' };
    for (let j = 2; j < s.length; j++) assert.ok(!(s[j][0] === s[j - 2][0] && opp[s[j - 1][0]] === s[j][0]), s.join(' '));
  }
});

test('solvableWithin spots redundant sequences', async () => {
  const { solvableWithin } = await import('../src/core.js');
  assert.ok(solvableWithin(['L', 'R', "L'"], 2)); // really just R
  assert.ok(solvableWithin(['R', 'U', "U'", 'F'], 3)); // U U' cancels
  assert.ok(!solvableWithin(['R', 'U'], 2));
  assert.ok(solvableWithin(['R', 'R'], 3)); // R2 is 2 quarter turns
  assert.ok(!solvableWithin(['R', 'R'], 2));
  assert.ok(!solvableWithin(['R', 'U', "R'", "U'"], 4));
});
