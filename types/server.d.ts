import type { Move } from './core.js';
export { checkSolution, generateScramble } from './core.js';

export interface Challenge {
  /** The scrambled cube, from encodeState. The moves behind it are not included. */
  state: string;
  token: string;
  nonce: string;
  expiresAt: number;
}

export declare function createChallenge(options: {
  /** At least 16 characters. */
  secret: string;
  scrambleLength?: number;
  ttlSeconds?: number;
  /** Use this scramble instead of a random one, for tests that need to know the answer. */
  scramble?: readonly Move[];
}): Challenge;

export type VerifyResult =
  | { ok: true; nonce: string; expiresAt: number; moveCount: number }
  | { ok: false; reason: 'missing-token' | 'malformed-token' | 'bad-signature' | 'expired' | 'not-solved' | 'missing-times' | 'robotic' | 'replayed' };

export declare function verifySolution(options: {
  secret: string;
  token: unknown;
  moves: unknown;
  /** When each move was made, in ms. Required unless `checkTiming` is false. */
  times?: unknown;
  maxMoves?: number;
  /** Reject solves that look scripted, by their timing or their moves. Default true. */
  checkTiming?: boolean;
  /** Return true if this nonce was already used; store it otherwise. Called for failed solves too. */
  isNonceUsed?: (nonce: string, expiresAt: number) => boolean | Promise<boolean>;
}): Promise<VerifyResult>;

export interface NonceStore {
  /**
   * Return true if this challenge was already used; otherwise remember it
   * (until `expiresAt`, a ms timestamp) and return false.
   */
  isUsed(nonce: string, expiresAt: number): boolean | Promise<boolean>;
}

export interface Captcha {
  /** A fresh challenge to pass to the widget: `renderCaptcha(el, captcha.challenge())`. */
  challenge(): { state: string; token: string };
  /** Check the hidden field's value (JSON string) or the parsed `{ token, moves, times }`. Each challenge can be checked once, pass or fail. */
  verify(response: unknown): Promise<VerifyResult>;
}

/**
 * The simple server API. Everything is optional on a single server.
 * - `secret`: defaults to `process.env.CUBE_CAPTCHA_SECRET`, else random per process.
 *   Set it when you run several servers or need tokens to survive a restart.
 * - `nonceStore`: defaults to an in-memory store. Use a shared one with several servers.
 */
export declare function createCaptcha(options?: {
  secret?: string;
  scrambleLength?: number;
  ttlSeconds?: number;
  maxMoves?: number;
  /** Reject solves that look scripted, by their timing or their moves. Default true. */
  checkTiming?: boolean;
  nonceStore?: NonceStore;
}): Captcha;

/** The default in-memory `NonceStore`. */
export declare function memoryNonceStore(): NonceStore;
