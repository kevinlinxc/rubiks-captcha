import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewFaces } from '../src/widget.js';

const q = (axis, a) => [...axis.map((x) => x * Math.sin(a / 2)), Math.cos(a / 2)];

test('front view maps keys to the same faces', () => {
  assert.deepEqual(viewFaces([0, 0, 0, 1]), { U: 'U', F: 'F', R: 'R', D: 'D', B: 'B', L: 'L' });
});

test('orbiting a quarter turn to the right makes R the front', () => {
  // Camera swings round to look at the right side.
  assert.deepEqual(viewFaces(q([0, 1, 0], Math.PI / 2)), { U: 'U', F: 'R', R: 'B', D: 'D', B: 'L', L: 'F' });
});

test('looking from above makes the top the front', () => {
  const m = viewFaces(q([1, 0, 0], -Math.PI / 2));
  assert.equal(m.F, 'U');
  assert.equal(m.U, 'B');
});

test('every view maps to six distinct faces', () => {
  for (let i = 0; i < 500; i++) {
    const v = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5];
    const n = Math.hypot(...v);
    const m = viewFaces(v.map((x) => x / n));
    assert.equal(new Set(Object.values(m)).size, 6);
  }
});
