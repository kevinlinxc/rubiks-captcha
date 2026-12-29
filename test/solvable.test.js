import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMoves, checkSolution, createSolvedCube, decodeState, encodeState, generateScramble, invertMove, isSolved, worldNormal } from '../src/core.js';
import { createCaptcha } from '../src/server.js';
import { CubeCaptcha } from '../src/widget.js';

const isOdd = (perm) => {
  let swaps = 0;
  const p = [...perm];
  for (let i = 0; i < p.length; i++) while (p[i] !== i) [p[p[i]], p[i], swaps] = [p[i], p[p[i]], swaps + 1];
  return swaps % 2 === 1;
};

// The standard test for whether a cube can be solved, from its looks alone:
// corner twists add up to a whole turn, edge flips come in pairs, and the
// corners and edges are both an odd or both an even shuffle.
function solvable(cube) {
  const home = createSolvedCube().cubies, homeKeys = home.map((c) => c.pos.join());
  const of = (n) => home.filter((c) => c.stickers.length === n).map((c) => c.id);
  const corners = of(3), edges = of(2);
  const shuffle = (ids) => ids.map((id) => ids.indexOf(homeKeys.indexOf(cube.cubies[id].pos.join())));
  if (shuffle(corners).includes(-1) || shuffle(edges).includes(-1)) return false;
  const twist = corners.reduce((sum, id) => {
    const c = cube.cubies[id], axis = worldNormal(c, [0, home[id].pos[1], 0]).findIndex(Boolean);
    return sum + (c.pos[0] * c.pos[1] * c.pos[2] > 0 ? [1, 0, 2] : [2, 0, 1])[axis];
  }, 0);
  // Edge stickers move two at a time, so an odd shuffle of them means an odd number of flips.
  const spots = edges.flatMap((id) => home[id].stickers.map((s) => home[id].pos.join() + s.normal.join()));
  const flips = edges.flatMap((id) => home[id].stickers.map((s) => spots.indexOf(cube.cubies[id].pos.join() + worldNormal(cube.cubies[id], s.normal).join())));
  if (flips.includes(-1)) return false; // a sticker facing nowhere
  return twist % 3 === 0 && !isOdd(flips) && isOdd(shuffle(corners)) === isOdd(shuffle(edges));
}

test('the solvable check catches a twisted corner, a flipped edge and two swapped edges', () => {
  assert.ok(solvable(createSolvedCube()));
  const broken = (change) => {
    const cube = createSolvedCube();
    change(cube.cubies);
    return solvable(applyMoves(cube, generateScramble(25)));
  };
  const corner = (cs) => cs.find((c) => c.stickers.length === 3), edges = (cs) => cs.filter((c) => c.stickers.length === 2);
  // A third of a turn about the corner's own diagonal.
  assert.equal(broken((cs) => { const c = corner(cs), [x, y, z] = c.pos; c.rot = c.rot.map(([a, b, d]) => [d * x * z, a * x * y, b * y * z]); }), false);
  // Half a turn about the line through the edge's middle.
  assert.equal(broken((cs) => { const c = edges(cs)[0], p = c.pos; c.rot = c.rot.map((v) => { const d = v[0] * p[0] + v[1] * p[1] + v[2] * p[2]; return v.map((n, i) => d * p[i] - n); }); }), false);
  assert.equal(broken((cs) => {
    // Swap the top front and top back edges by turning just those two half way round.
    for (const c of edges(cs).filter((c) => c.pos[0] === 0 && c.pos[1] === 1)) {
      c.pos = [-c.pos[0], c.pos[1], -c.pos[2]];
      c.rot = c.rot.map(([x, y, z]) => [-x, y, -z]);
    }
  }), false);
});

test('every challenge the server makes can be solved', () => {
  for (const scrambleLength of [1, 2, 5, 20, 25, 100]) {
    const captcha = createCaptcha({ scrambleLength });
    for (let i = 0; i < 300; i++) {
      const cube = decodeState(captcha.challenge().state);
      assert.ok(solvable(cube));
      assert.equal(isSolved(cube), false);
    }
  }
});

test('the opening animation ends on exactly the cube the server sent, at any frame rate', () => {
  for (const frames of [0, 1, 3, 30, 120, 240]) {
    for (let i = 0; i < 40; i++) {
      const scramble = generateScramble(i % 2 ? 25 : 5), state = encodeState(applyMoves(createSolvedCube(), scramble));
      const w = Object.assign(Object.create(CubeCaptcha.prototype), {
        state,
        scramble: null,
        cube: createSolvedCube(),
        view: [0, 0, 0, 1],
        opts: { timeLimit: 0 },
        el: { classList: { add() {}, remove() {} } },
        _changed() {},
        _animate(ms, step, done) {
          for (let f = 1; f <= frames; f++) step(f / frames);
          done();
        },
      });
      w._playScramble();
      assert.equal(encodeState(w.cube), state);
      assert.equal(w._scrambling, false);
      assert.ok(checkSolution(encodeState(w.cube), [...scramble].reverse().map(invertMove)));
    }
  }
});
