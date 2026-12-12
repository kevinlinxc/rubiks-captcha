import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksRobotic } from '../src/core.js';

// Seeded, so the simulated people are the same on every run.
function rng(seed) {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}
const timesFrom = (gaps) => gaps.reduce((t, g) => [...t, t.at(-1) + g], [0]);

test('fixed pace, timer jitter, instant solves and one long pause are all robotic', () => {
  const r = rng(7);
  for (const pace of [0, 5, 50, 100, 250, 1000]) {
    assert.ok(looksRobotic(timesFrom(Array(24).fill(pace))), `${pace}`);
    assert.ok(looksRobotic(timesFrom(Array.from({ length: 24 }, () => pace + r() * 12))), `${pace} with jitter`);
  }
  assert.ok(looksRobotic(timesFrom([4000, ...Array(23).fill(100)])));
});

test('uneven solves pass, from slow beginners to fast speedcubers', () => {
  const r = rng(42), normal = () => Math.sqrt(-2 * Math.log(r())) * Math.cos(2 * Math.PI * r());
  let flagged = 0;
  // Log-normal gaps, median 120 ms to 1.5 s, with a spread of about 35%.
  for (const median of [120, 200, 500, 1500]) {
    for (let i = 0; i < 5000; i++) {
      const n = 15 + Math.floor(r() * 60);
      if (looksRobotic(timesFrom(Array.from({ length: n }, () => median * Math.exp(0.35 * normal()))))) flagged++;
    }
  }
  assert.equal(flagged, 0);
});

test('short solves are never flagged', () => {
  assert.equal(looksRobotic(timesFrom(Array(9).fill(100))), false);
  assert.equal(looksRobotic([]), false);
});
