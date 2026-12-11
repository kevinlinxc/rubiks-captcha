import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { DEFAULT_SCRAMBLE_LENGTH, checkSolution, generateScramble } from './core.js';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(secret, payload) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('cube-captcha: secret must be a string of at least 16 characters');
  }
}

export function createChallenge({ secret, scrambleLength = DEFAULT_SCRAMBLE_LENGTH, ttlSeconds = 900 } = {}) {
  requireSecret(secret);
  const scramble = generateScramble(scrambleLength, () => randomInt(0, 2 ** 32) / 2 ** 32);
  const nonce = b64url(randomBytes(12));
  const expiresAt = Date.now() + ttlSeconds * 1000;
  const payload = b64url(JSON.stringify({ s: scramble, n: nonce, e: expiresAt }));
  return { scramble, token: `${payload}.${sign(secret, payload)}`, nonce, expiresAt };
}

export async function verifySolution({ secret, token, moves, maxMoves = 2000, isNonceUsed } = {}) {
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
  if (!checkSolution(data.s, moves, { maxMoves })) return { ok: false, reason: 'not-solved' };
  // Checked last so a failed attempt doesn't burn the challenge.
  if (isNonceUsed && (await isNonceUsed(data.n, data.e))) return { ok: false, reason: 'replayed' };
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
  nonceStore = memoryNonceStore(),
} = {}) {
  requireSecret(secret);
  return {
    /** `{ scramble, token }` to hand to the widget. */
    challenge() {
      const { scramble, token } = createChallenge({ secret, scrambleLength, ttlSeconds });
      return { scramble, token };
    },
    /**
     * Check the widget's response: the hidden field's value (a JSON string)
     * or the parsed `{ token, moves }`. Each solved challenge passes once.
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
      return verifySolution({ secret, token: data?.token, moves: data?.moves, maxMoves, isNonceUsed: nonceStore.isUsed });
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
