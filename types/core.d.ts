export type Face = 'U' | 'D' | 'R' | 'L' | 'F' | 'B';
export type Move = Face | `${Face}'`;
export type StickerColor = 'white' | 'yellow' | 'red' | 'orange' | 'green' | 'blue';
export type Vec3 = [number, number, number];

export interface Cubie {
  id: number;
  pos: Vec3;
  rot: [Vec3, Vec3, Vec3];
  stickers: { face: Face; normal: Vec3; color: StickerColor }[];
}
export interface Cube {
  cubies: Cubie[];
}

export declare const FACES: Record<Face, { normal: Vec3; color: StickerColor }>;
export declare const MOVES: Move[];
export declare const DEFAULT_SCRAMBLE_LENGTH: number;

export declare function parseMove(move: string): { face: Face; normal: Vec3; sign: 1 | -1 };
export declare function invertMove(move: Move): Move;
export declare function rotate90(v: Vec3, n: Vec3, sign: 1 | -1): Vec3;
export declare function worldNormal(c: Cubie, n: Vec3): Vec3;
export declare function createSolvedCube(): Cube;
export declare function inLayer(c: Cubie, move: Move): boolean;
export declare function applyMove(cube: Cube, move: Move): Cube;
export declare function applyMoves(cube: Cube, moves: readonly Move[]): Cube;
export declare function isSolved(cube: Cube): boolean;
export declare function generateScramble(length?: number, random?: () => number): Move[];
/** True when moves made at `times` (ms) are too evenly spaced for a person. Always false under 11 moves. */
export declare function looksRobotic(times: readonly number[]): boolean;
export declare function checkSolution(scramble: readonly string[], solution: readonly string[], options?: { maxMoves?: number }): boolean;
