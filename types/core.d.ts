export type Face = 'U' | 'D' | 'R' | 'L' | 'F' | 'B';
/** Middle layers. M turns the same way as L, E as D, S as F. */
export type Slice = 'M' | 'E' | 'S';
export type Move = Face | `${Face}'` | Slice | `${Slice}'`;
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
/** The 12 face turns, which scrambles are made of. */
export declare const MOVES: Move[];
export declare const SLICES: Record<Slice, Face>;
export declare const DEFAULT_SCRAMBLE_LENGTH: number;

export declare function parseMove(move: string): { face: Face | Slice; normal: Vec3; layer: 0 | 1; sign: 1 | -1 };
export declare function invertMove(move: Move): Move;
export declare function rotate90(v: Vec3, n: Vec3, sign: 1 | -1): Vec3;
export declare function worldNormal(c: Cubie, n: Vec3): Vec3;
export declare function createSolvedCube(): Cube;
export declare function inLayer(c: Cubie, move: Move): boolean;
export declare function applyMove(cube: Cube, move: Move): Cube;
export declare function applyMoves(cube: Cube, moves: readonly Move[]): Cube;
export declare function isSolved(cube: Cube): boolean;
export declare function generateScramble(length?: number, random?: () => number): Move[];
/** True when moves made at `times` (ms) are too evenly spaced or too fast for a person. Always false under 11 moves. */
export declare function looksRobotic(times: readonly number[]): boolean;
/** True when a solution takes under 30 quarter turns, not counting turns that cancel out. */
export declare function looksComputed(solution: readonly Move[]): boolean;
/** The cube as a 26-letter string. It says how the cube looks, not which moves got it there. */
export declare function encodeState(cube: Cube): string;
export declare function decodeState(state: string): Cube;
/** `start` is a scramble or a state from encodeState. */
export declare function checkSolution(start: string | readonly string[], solution: readonly string[], options?: { maxMoves?: number }): boolean;
