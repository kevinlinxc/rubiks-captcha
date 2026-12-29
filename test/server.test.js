import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCaptcha, createChallenge, verifySolution } from '../src/server.js';
import { generateScramble, invertMove } from '../src/core.js';

const secret = 'test-secret-0123456789';
// Undoes the scramble after a loop that changes nothing, so it's as long as a person's solve.
const undo = (s) => [...s].reverse().map(invertMove);
const loop = Array(6).fill(['R', 'U', "R'", "U'"]).flat();
const solve = (s) => [...loop, ...undo(s)];
// Challenges don't reveal the scramble, so pick one the test knows.
const known = (o = {}, scramble = generateScramble(o.scrambleLength)) => ({ ...createChallenge({ secret, ...o, scramble }), scramble });
// Uneven gaps, like a person's.
const human = (moves) => moves.map((_, i) => i * 400 + (i * i * 137) % 390);
// Solves can't take longer than the challenge has existed, so let time pass.
const later = (t, ms = 60_000) => t.mock.timers.tick(ms);
const clock = (t) => t.mock.timers.enable({ apis: ['Date'], now: Date.now() });

test('round trip verifies', async (t) => {
  clock(t);
  const c = known();
  later(t);
  const moves = solve(c.scramble);
  const r = await verifySolution({ secret, token: c.token, moves, times: human(moves) });
  assert.equal(r.ok, true);
  assert.equal(r.nonce, c.nonce);
});

test('wrong moves, wrong secret, tampering and expiry fail', async () => {
  const c = known({ scrambleLength: 4 });
  assert.equal((await verifySolution({ secret, token: c.token, moves: ['R'] })).reason, 'not-solved');
  assert.equal((await verifySolution({ secret: 'other-secret-0123456789', token: c.token, moves: solve(c.scramble) })).reason, 'bad-signature');

  // Swap in an easier scramble but keep the old signature.
  const [, mac] = c.token.split('.');
  const forged = Buffer.from(JSON.stringify({ s: ['R'], n: 'x', e: Date.now() + 1e6 })).toString('base64url');
  assert.equal((await verifySolution({ secret, token: `${forged}.${mac}`, moves: ["R'"] })).reason, 'bad-signature');

  const old = known({ ttlSeconds: -1 });
  assert.equal((await verifySolution({ secret, token: old.token, moves: solve(old.scramble) })).reason, 'expired');
  assert.equal((await verifySolution({ secret, token: 'nope', moves: [] })).reason, 'malformed-token');
});

test('replay hook rejects reused nonces', async (t) => {
  clock(t);
  const used = new Set();
  const isNonceUsed = (n) => used.has(n) || (used.add(n), false);
  const c = known();
  later(t);
  const moves = solve(c.scramble);
  assert.equal((await verifySolution({ secret, token: c.token, moves, times: human(moves), isNonceUsed })).ok, true);
  assert.equal((await verifySolution({ secret, token: c.token, moves, times: human(moves), isNonceUsed })).reason, 'replayed');
});

test('short secrets are refused', () => {
  assert.throws(() => createChallenge({ secret: 'short' }));
});

test('createCaptcha: round trip, string or object, one use each', async (t) => {
  clock(t);
  const captcha = createCaptcha({ secret });
  const answer = ({ token, scramble }) => ({ token, moves: solve(scramble), times: human(solve(scramble)) });
  const c = known(), d = known();
  later(t);
  const field = JSON.stringify(answer(c));
  assert.equal((await captcha.verify(field)).ok, true);
  assert.equal((await captcha.verify(field)).reason, 'replayed');
  assert.equal((await captcha.verify(answer(d))).ok, true);
  assert.equal((await captcha.verify('not json')).reason, 'malformed-token');
  assert.equal((await captcha.verify(undefined)).reason, 'missing-token');
  // A different instance has a different random secret.
  assert.equal((await createCaptcha().verify(field)).reason, 'bad-signature');
});

test('scripted solves are rejected', async (t) => {
  clock(t);
  const captcha = createCaptcha({ secret });
  const reason = async (timesFor, solver = solve) => {
    const c = known(), moves = solver(c.scramble);
    later(t);
    return (await captcha.verify({ token: c.token, moves, times: timesFor(moves) })).reason;
  };
  assert.equal(await reason((m) => m.map((_, i) => i * 200)), 'robotic');
  assert.equal(await reason((m) => m.map(() => 0)), 'robotic');
  assert.equal(await reason((m) => human(m).map((x) => x / 10)), 'robotic', 'too fast');
  assert.equal(await reason(() => undefined), 'missing-times');
  assert.equal(await reason(() => [0, 1]), 'missing-times');
  assert.equal(await reason((m) => m.map((_, i) => -i)), 'missing-times');
  assert.equal(await reason(human, undo), 'robotic', 'too few turns');
  assert.equal(await reason(human), undefined);

  const off = createCaptcha({ secret, checkTiming: false }), d = known();
  assert.equal((await off.verify({ token: d.token, moves: undo(d.scramble) })).ok, true);
});

test("a solve can't take longer than the challenge has existed", async (t) => {
  clock(t);
  const captcha = createCaptcha({ secret }), c = known(), d = known();
  const moves = solve(c.scramble), times = human(moves);
  later(t, times.at(-1) - 1500);
  assert.equal((await captcha.verify({ token: c.token, moves, times })).reason, 'robotic');
  later(t, 1500);
  const moves2 = solve(d.scramble);
  assert.equal((await captcha.verify({ token: d.token, moves: moves2, times: human(moves2) })).ok, true);
});

test('a failed attempt uses up the challenge', async (t) => {
  clock(t);
  const captcha = createCaptcha({ secret }), c = known(), moves = solve(c.scramble);
  later(t);
  assert.equal((await captcha.verify({ token: c.token, moves: ['R'] })).reason, 'not-solved');
  assert.equal((await captcha.verify({ token: c.token, moves, times: human(moves) })).reason, 'replayed');
});

test('challenges give the state but not the scramble, in the response and in the token', () => {
  const c = createCaptcha().challenge();
  assert.deepEqual(Object.keys(c).sort(), ['state', 'token']);
  const payload = JSON.parse(Buffer.from(c.token.split('.')[0], 'base64url'));
  assert.deepEqual(Object.keys(payload).sort(), ['c', 'e', 'full', 'i', 'n']);
  assert.equal(payload.c, c.state);
});
