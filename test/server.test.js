import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCaptcha, createChallenge, verifySolution } from '../src/server.js';
import { invertMove } from '../src/core.js';

const secret = 'test-secret-0123456789';
const solve = (s) => [...s].reverse().map(invertMove);

test('round trip verifies', async () => {
  const c = createChallenge({ secret });
  assert.equal(c.scramble.length, 25);
  const r = await verifySolution({ secret, token: c.token, moves: solve(c.scramble) });
  assert.equal(r.ok, true);
  assert.equal(r.nonce, c.nonce);
});

test('wrong moves, wrong secret, tampering and expiry fail', async () => {
  const c = createChallenge({ secret, scrambleLength: 4 });
  assert.equal((await verifySolution({ secret, token: c.token, moves: ['R'] })).reason, 'not-solved');
  assert.equal((await verifySolution({ secret: 'other-secret-0123456789', token: c.token, moves: solve(c.scramble) })).reason, 'bad-signature');

  // Swap in an easier scramble but keep the old signature.
  const [, mac] = c.token.split('.');
  const forged = Buffer.from(JSON.stringify({ s: ['R'], n: 'x', e: Date.now() + 1e6 })).toString('base64url');
  assert.equal((await verifySolution({ secret, token: `${forged}.${mac}`, moves: ["R'"] })).reason, 'bad-signature');

  const old = createChallenge({ secret, ttlSeconds: -1 });
  assert.equal((await verifySolution({ secret, token: old.token, moves: solve(old.scramble) })).reason, 'expired');
  assert.equal((await verifySolution({ secret, token: 'nope', moves: [] })).reason, 'malformed-token');
});

test('replay hook rejects reused nonces', async () => {
  const used = new Set();
  const isNonceUsed = (n) => used.has(n) || (used.add(n), false);
  const c = createChallenge({ secret });
  const moves = solve(c.scramble);
  assert.equal((await verifySolution({ secret, token: c.token, moves, isNonceUsed })).ok, true);
  assert.equal((await verifySolution({ secret, token: c.token, moves, isNonceUsed })).reason, 'replayed');
});

test('short secrets are refused', () => {
  assert.throws(() => createChallenge({ secret: 'short' }));
});

test('createCaptcha: zero-config round trip, string or object, one use each', async () => {
  const captcha = createCaptcha();
  const c = captcha.challenge();
  const field = JSON.stringify({ token: c.token, moves: solve(c.scramble) });
  assert.equal((await captcha.verify(field)).ok, true);
  assert.equal((await captcha.verify(field)).reason, 'replayed');
  const d = captcha.challenge();
  assert.equal((await captcha.verify({ token: d.token, moves: ['R'] })).reason, 'not-solved');
  assert.equal((await captcha.verify({ token: d.token, moves: solve(d.scramble) })).ok, true);
  assert.equal((await captcha.verify('not json')).reason, 'malformed-token');
  assert.equal((await captcha.verify(undefined)).reason, 'missing-token');
  // A different instance has a different random secret.
  assert.equal((await createCaptcha().verify(field)).reason, 'bad-signature');
});
