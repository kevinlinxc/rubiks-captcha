import type { Move } from './core.js';
export * from './core.js';

export interface CaptchaResponse {
  /** The token from createChallenge, or null in client-only mode. */
  token: string | null;
  scramble: Move[];
  moves: Move[];
}

export interface CaptchaOptions {
  /** Scramble to show, usually from createChallenge(). Random if omitted. */
  scramble?: readonly Move[];
  /** Token from createChallenge(); echoed back in the response. */
  token?: string;
  /** Quarter turns for a client-side scramble when `scramble` is omitted. Default 25. */
  scrambleLength?: number;
  /**
   * URL that returns `{ scramble, token }` as JSON (your server's `captcha.challenge()`).
   * The widget fetches a challenge on load and a fresh one after a timeout, so you
   * don't need to pass `scramble` or `token` yourself.
   */
  challengeUrl?: string;
  /** Name of the hidden form field that receives the response. Default "cube-captcha-response". */
  inputName?: string;
  theme?: 'light' | 'dark';
  /** Size of the cube area in CSS px. Default 260. */
  size?: number;
  /**
   * Which controls to show first: a keyboard guide, or on-screen face buttons.
   * The user can switch; a switch is remembered in this browser and wins over
   * this option next time. Default "keyboard".
   */
  /** Dragging a sticker turns its layer (the middle row turns the whole cube); dragging off the cube still orbits. Default false: every drag orbits. */
  dragToTurn?: boolean;
  defaultControls?: 'keyboard' | 'buttons';
  /**
   * Show a small orbit icon in the corner of the cube area, hinting that the
   * cube can be rotated. Dragging and the arrow keys always orbit. Default true.
   */
  orbitHint?: boolean;
  /** Render the cube panel in the page under the box instead of as a floating popup. Default false. */
  inline?: boolean;
  /** Extra class(es) added to both the box and the cube panel, for your own styling. */
  className?: string;
  /** Cube colours as #rrggbb. Anything left out uses the default. */
  palette?: Partial<Record<'body' | 'white' | 'yellow' | 'red' | 'orange' | 'green' | 'blue', string>>;
  /** Seconds to solve, counted from the first open. 0 turns the timer off. Default 600. */
  timeLimit?: number;
  /** Start from a solved cube and animate the scramble (over 2 s) when the cube first opens. The clock starts after. Default true. */
  scrambleAnimation?: boolean;
  /** Called when the countdown reaches zero. The cube locks and offers Try again. */
  onTimeout?: () => void;
  onSuccess?: (response: CaptchaResponse) => void;
  onMove?: (info: { move: Move; moves: Move[]; solved: boolean }) => void;
}

export declare class CubeCaptcha {
  constructor(root: Element, options?: CaptchaOptions);
  readonly solved: boolean;
  readonly scramble: Move[];
  readonly moves: Move[];
  /** Pop the cube up, as clicking the "I'm not a robot" box does. */
  open(): void;
  close(): void;
  /** Turn a fixed face (U is always the white-centre face), as the server records it. */
  turn(move: Move): void;
  /** Turn by view-relative notation: R turns whichever face is on the right of the screen now. */
  turnRelative(move: Move): void;
  /** Whole-cube rotation like a speedcuber's x, y, z. Moves the view only, not a recorded move. */
  rotate(rotation: 'x' | "x'" | 'y' | "y'" | 'z' | "z'"): void;
  /** Snap to the standard view with the bottom face level, keeping which face is in front (Space). */
  align(): void;
  /** Flip the cube upside down, over the top (1) or the bottom (-1). Moves the view only. */
  flip(dir?: 1 | -1): void;
  undo(): void;
  /** Back to the scrambled start position. */
  reset(): void;
  setChallenge(challenge?: { scramble?: readonly Move[]; token?: string }): void;
  /** The controls showing now: 'keyboard' or 'buttons'. */
  readonly controls: 'keyboard' | 'buttons';
  /** Switch controls; pass remember=true to save it as the user's preference. */
  setControls(mode: 'keyboard' | 'buttons', remember?: boolean): void;
  getResponse(): CaptchaResponse | null;
  /** Seconds left on the countdown, or null before it starts or when there is no timer. */
  readonly timeLeft: number | null;
  destroy(): void;
}

export declare function renderCaptcha(target: Element | string, options?: CaptchaOptions): CubeCaptcha;
