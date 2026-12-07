import type { Move } from './core.js';
export { checkSolution, generateScramble } from './core.js';

export interface Challenge {
  scramble: Move[];
  token: string;
  nonce: string;
  expiresAt: number;
}

export declare function createChallenge(options: {
  /** At least 16 characters. */
  secret: string;
  scrambleLength?: number;
  ttlSeconds?: number;
}): Challenge;

export type VerifyResult =
  | { ok: true; nonce: string; expiresAt: number; moveCount: number }
  | { ok: false; reason: 'missing-token' | 'malformed-token' | 'bad-signature' | 'expired' | 'not-solved' | 'replayed' };

export declare function verifySolution(options: {
  secret: string;
  token: unknown;
  moves: unknown;
  maxMoves?: number;
  /** Return true if this nonce was already used; store it otherwise. */
  isNonceUsed?: (nonce: string, expiresAt: number) => boolean | Promise<boolean>;
}): Promise<VerifyResult>;
