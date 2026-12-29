import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { DEFAULT_SCRAMBLE_LENGTH, applyMoves, checkSolution, createSolvedCube, encodeState, generateScramble, looksComputed, looksRobotic } from './core.js';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(secret, payload) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('cube-captcha: secret must be a string of at least 16 characters');
  }
}

// The browser only gets the scrambled state. The scramble backwards is a solution, so it stays here.
export function createChallenge({ secret, scrambleLength = DEFAULT_SCRAMBLE_LENGTH, ttlSeconds = 900, scramble } = {}) {
  requireSecret(secret);
  scramble ??= generateScramble(scrambleLength, () => randomInt(0, 2 ** 32) / 2 ** 32);
  const state = encodeState(applyMoves(createSolvedCube(), scramble));
  const nonce = b64url(randomBytes(12));
  const issuedAt = Date.now(), expiresAt = issuedAt + ttlSeconds * 1000;
  const payload = b64url(JSON.stringify({ c: state, full: scramble.length >= 20, n: nonce, i: issuedAt, e: expiresAt }));
  return { state, token: `${payload}.${sign(secret, payload)}`, nonce, expiresAt };
}

const validTimes = (times, moves) =>
  Array.isArray(times) && times.length === moves.length && times.every((t, i) => Number.isFinite(t) && (i === 0 || t >= times[i - 1]));

export async function verifySolution({ secret, token, moves, times, maxMoves = 2000, checkTiming = true, isNonceUsed } = {}) {
  requireSecret(secret);
  if (typeof token !== 'string') return { ok: false, reason: 'missing-token' };
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return { ok: false, reason: 'malformed-token' };

  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: 'bad-signature' };
  }

  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed-token' };
  }
  if (Date.now() > data.e) return { ok: false, reason: 'expired' };
  // Checked before the solution, so a bot can't keep adjusting one challenge until it passes.
  if (isNonceUsed && (await isNonceUsed(data.n, data.e))) return { ok: false, reason: 'replayed' };
  if (!checkSolution(data.c, moves, { maxMoves })) return { ok: false, reason: 'not-solved' };
  if (checkTiming) {
    if (!validTimes(times, moves)) return { ok: false, reason: 'missing-times' };
    // The solve can't have taken longer than the challenge has existed (plus 1 s of clock slack).
    const tooLong = times.at(-1) - times[0] > Date.now() - data.i + 1000;
    if (tooLong || looksRobotic(times) || (data.full && looksComputed(moves))) return { ok: false, reason: 'robotic' };
  }
  return { ok: true, nonce: data.n, expiresAt: data.e, moveCount: moves.length };
}

/**
 * The easy way: one object that issues challenges and checks responses.
 * The secret defaults to a random one per process and used challenges are
 * remembered in memory. That's all a single server needs. With several servers,
 * share a `secret` and pass a `nonceStore` backed by Redis or your database.
 */
export function createCaptcha({
  secret = process.env.CUBE_CAPTCHA_SECRET || b64url(randomBytes(32)),
  scrambleLength = DEFAULT_SCRAMBLE_LENGTH,
  ttlSeconds = 900,
  maxMoves = 2000,
  checkTiming = true,
  nonceStore = memoryNonceStore(),
} = {}) {
  requireSecret(secret);
  return {
    /** `{ state, token }` to hand to the widget. */
    challenge() {
      const { state, token } = createChallenge({ secret, scrambleLength, ttlSeconds });
      return { state, token };
    },
    /**
     * Check the widget's response: the hidden field's value (a JSON string)
     * or the parsed `{ token, moves, times }`. Each challenge can be checked once, pass or fail.
     */
    async verify(response) {
      let data = response;
      if (typeof response === 'string') {
        try {
          data = JSON.parse(response);
        } catch {
          return { ok: false, reason: 'malformed-token' };
        }
      }
      return verifySolution({ secret, token: data?.token, moves: data?.moves, times: data?.times, maxMoves, checkTiming, isNonceUsed: nonceStore.isUsed });
    },
  };
}

/** Remembers used challenges in this process until they expire. */
export function memoryNonceStore() {
  const used = new Map();
  return {
    isUsed(nonce, expiresAt) {
      const now = Date.now();
      for (const [n, e] of used) if (e < now) used.delete(n);
      if (used.has(nonce)) return true;
      used.set(nonce, expiresAt);
      return false;
    },
  };
}

export { checkSolution, generateScramble } from './core.js';
