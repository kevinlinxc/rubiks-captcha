import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMoves, checkSolution, createSolvedCube, decodeState, encodeState, generateScramble, invertMove, isSolved, looksComputed, worldNormal } from '../src/core.js';

const undo = (s) => [...s].reverse().map(invertMove);
const looks = (cube) => cube.cubies.map((c) => c.stickers.map((s) => worldNormal(c, s.normal).join() + s.color).join() + c.pos.join()).join('|');

test('solutions under 30 turns are flagged, however they are padded', () => {
  for (let i = 0; i < 50; i++) {
    const u = undo(generateScramble(25));
    assert.ok(looksComputed(u));
    assert.ok(looksComputed([...Array(20).fill(['R', "R'"]).flat(), ...u]), 'cancelling pairs');
    assert.ok(looksComputed(['R', 'L', "R'", "L'", 'M', 'M', 'M', 'M', ...u]), 'same-axis padding');
    assert.ok(looksComputed(u.flatMap((m) => Array(3).fill(invertMove(m)))), 'three turns the other way');
    assert.equal(looksComputed(generateScramble(60)), false);
  }
});

test('a state looks the same as the scramble it came from and has the same solution', () => {
  for (let i = 0; i < 300; i++) {
    const s = [...generateScramble(25), 'M', "E'", 'S'].slice(i % 2 ? 0 : 3), cube = applyMoves(createSolvedCube(), s);
    const state = encodeState(cube), copy = decodeState(state);
    assert.equal(looks(copy), looks(cube));
    assert.equal(encodeState(copy), state);
    assert.ok(checkSolution(state, undo(s)));
    assert.equal(checkSolution(state, ['R']), false);
  }
  assert.ok(isSolved(decodeState(encodeState(createSolvedCube()))));
});

test('a state hides centre twists, and junk states are refused', () => {
  const loop = Array(105).fill(['R', 'U']).flat(); // solved again, with twisted centres
  assert.equal(encodeState(applyMoves(createSolvedCube(), loop)), encodeState(createSolvedCube()));
  for (const bad of ['', 'abc', 'z'.repeat(26), null, 5]) {
    assert.throws(() => decodeState(bad));
    assert.equal(checkSolution(bad, []), false);
  }
});
