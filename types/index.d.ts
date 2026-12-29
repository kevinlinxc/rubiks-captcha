import type { Move } from './core.js';
export * from './core.js';

export interface CaptchaResponse {
  /** The token from createChallenge, or null in client-only mode. */
  token: string | null;
  /** Null when the challenge came as a state. */
  scramble: Move[] | null;
  moves: Move[];
  /** When each move was made, in ms since the first one. */
  times: number[];
}

export interface CaptchaOptions {
  /** Scrambled cube to show, from the server's captcha.challenge(). */
  state?: string;
  /** Moves to scramble with, for use without a server. Random if both this and `state` are omitted. */
  scramble?: readonly Move[];
  /** Token from createChallenge(); echoed back in the response. */
  token?: string;
  /** Quarter turns for a client-side scramble when `scramble` is omitted. Default 25. */
  scrambleLength?: number;
  /**
   * URL that returns `{ state, token }` as JSON (your server's `captcha.challenge()`).
   * The widget fetches a challenge on load and a fresh one on Try again, so you
   * don't need to pass `state` or `token` yourself.
   */
  challengeUrl?: string;
  /** Name of the hidden form field that receives the response. Default "cube-captcha-response". */
  inputName?: string;
  theme?: 'light' | 'dark';
  /** Size of the cube area in CSS px. Default 260. */
  size?: number;
  /**
   * Which controls to start with. 'keyboard': keys turn faces and dragging
   * anywhere rotates the cube. 'touch': dragging a face turns it, dragging
   * outside the cube rotates it, and keys do nothing. The user can switch; their
   * choice is remembered in this browser and wins over this option. Default 'touch'.
   */
  defaultControls?: 'touch' | 'keyboard';
  /**
   * Show a small orbit icon in the corner of the cube area, hinting that the
   * cube can be rotated. Default true.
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
  /**
   * Flag solves that look scripted, by their timing or their moves, and offer Try
   * again. Set it to match the server's `checkTiming`. Default true.
   */
  checkTiming?: boolean;
  /** Called when a solve is flagged by `checkTiming`. */
  onFlagged?: () => void;
  onSuccess?: (response: CaptchaResponse) => void;
  onMove?: (info: { move: Move; moves: Move[]; solved: boolean }) => void;
}

export declare class CubeCaptcha {
  constructor(root: Element, options?: CaptchaOptions);
  readonly solved: boolean;
  /** Null when the challenge came as a state. */
  readonly scramble: Move[] | null;
  readonly moves: Move[];
  /** Pop the cube up, as clicking the "I'm not a robot" box does. */
  open(): void;
  close(): void;
  /** Turn a fixed face or middle layer, as the server records it. Rotating the cube doesn't change the names. */
  turn(move: Move): void;
  /** Turn by view-relative notation: R turns whichever face is on the right of the screen now. */
  turnRelative(move: Move): void;
  /** Whole-cube rotation like a speedcuber's x, y, z. Moves the view only, not a recorded move. */
  rotate(rotation: 'x' | "x'" | 'y' | "y'" | 'z' | "z'"): void;
  /** Snap to the nearest level view (bottom face flat). Drags do this on release. */
  align(): void;
  undo(): void;
  /** Back to the scrambled start position. */
  reset(): void;
  setChallenge(challenge?: { state?: string; scramble?: readonly Move[]; token?: string }): void;
  /** The controls showing now: 'keyboard' or 'touch'. */
  readonly controls: 'keyboard' | 'touch';
  /** Switch controls; pass remember=true to save it as the user's preference. */
  setControls(mode: 'keyboard' | 'touch', remember?: boolean): void;
  getResponse(): CaptchaResponse | null;
  /** Seconds left on the countdown, or null before it starts or when there is no timer. */
  readonly timeLeft: number | null;
  destroy(): void;
}

export declare function renderCaptcha(target: Element | string, options?: CaptchaOptions): CubeCaptcha;
