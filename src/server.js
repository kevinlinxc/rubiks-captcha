// Server-side helpers (Node only). The browser widget can check itself, but a
// captcha only means something when the server picks the scramble and replays
// the user's moves. Flow:
//
//   1. Server: const { scramble, token } = createChallenge({ secret })
//   2. Client: renderCaptcha(el, { scramble, token, onSuccess })
//      -> the widget posts { token, moves } in a hidden form field
//   3. Server: verifySolution({ secret, token, moves }) -> { ok, reason }
//
// The token is stateless (HMAC-signed, with an expiry). To stop a solved
// token being reused, store the returned `nonce` until `expiresAt` and reject
// repeats; verifySolution accepts an `isNonceUsed` callback for that.

import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { DEFAULT_SCRAMBLE_LENGTH, checkSolution, generateScramble } from './core.js';

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function sign(secret, payload) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function requireSecret(secret) {
  if (typeof secret !== 'string' || secret.length < 16) {
    throw new Error('rubiks-captcha: secret must be a string of at least 16 characters');
  }
}

export function createChallenge({ secret, scrambleLength = DEFAULT_SCRAMBLE_LENGTH, ttlSeconds = 300 } = {}) {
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

export { checkSolution, generateScramble } from './core.js';
