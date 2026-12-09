# rubiks-captcha

A captcha widget that shows a scrambled 3D Rubik's cube. It looks like an ordinary "I'm not a robot" checkbox until the user clicks it. Then a cube pops up, and they pass by solving it with the keyboard (the default) or with on-screen face buttons. A small Controls hover lists the keys and has the switch to buttons. The box ticks once the cube is solved. They can orbit the cube freely in any direction to check F2L slots and the bottom layer. Your server picks the scramble and replays the user's moves to verify. 9.7 kB gzipped, no dependencies.

## Install

```bash
npm install rubiks-captcha
```

## Usage

### 1. Server: issue a challenge

```js
import { createChallenge } from 'rubiks-captcha/server';

const { scramble, token } = createChallenge({
  secret: process.env.CAPTCHA_SECRET, // at least 16 chars
  scrambleLength: 25,                 // quarter turns, default 25
  ttlSeconds: 600,
});
// send { scramble, token } to the page
```

### 2. Browser: render the widget inside your form

```js
import { renderCaptcha } from 'rubiks-captcha';

renderCaptcha('#captcha', {
  scramble, token,
  onSuccess: ({ moves }) => submitButton.disabled = false,
});
```

Once the cube is solved, the widget fills a hidden field named `rubiks-captcha-response` with `{"token": "...", "moves": [...]}`.

To use it without a bundler, load the standalone build:

```html
<script src="node_modules/rubiks-captcha/dist/rubiks-captcha.iife.js"></script>
<script>RubiksCaptcha.renderCaptcha('#captcha', { scramble, token });</script>
```

### 3. Server: verify

```js
import { verifySolution } from 'rubiks-captcha/server';

const { token, moves } = JSON.parse(req.body['rubiks-captcha-response']);
const result = await verifySolution({
  secret: process.env.CAPTCHA_SECRET,
  token, moves,
  // Optional: reject tokens that were already used.
  isNonceUsed: async (nonce, expiresAt) => { /* check-and-store in Redis/DB */ },
});
// result: { ok: true, nonce, expiresAt, moveCount } or { ok: false, reason }
// reason: missing-token | malformed-token | bad-signature | expired | not-solved | replayed
```

Without `isNonceUsed`, a solved token can be replayed until it expires.

## Widget options

| option | default | |
|---|---|---|
| `scramble` | random | Moves to scramble with, e.g. `["R", "U'", "F"]` |
| `token` | `null` | Echoed back in the response |
| `scrambleLength` | `25` | Used only when no `scramble` is given (client-only mode) |
| `inputName` | `rubiks-captcha-response` | Name of the hidden field |
| `theme` | `light` | `light` or `dark` |
| `size` | `260` | Size of the cube area, in CSS px |
| `keyboard` | `true` | While the widget has focus: U/D/L/R/F/B turn faces, Shift turns them the other way, and the arrow keys orbit the view |
| `controls` | `keyboard` | Which controls show first: `keyboard` (a key guide) or `buttons` (12 face buttons). The user can switch with the button in the footer. Their switch is remembered in that browser and wins over this option. |
| `orbitHint` | `true` | Show a small orbit icon in the corner of the cube area as a hint that the cube can be rotated. Dragging and the arrow keys orbit the view either way. |
| `inline` | `false` | Show the cube panel in the page under the box instead of as a floating popup |
| `className` | | Extra class(es) on both the box and the panel, for your own styling |
| `palette` | | Cube colours as `#rrggbb`: `body`, `white`, `yellow`, `red`, `orange`, `green`, `blue` |
| `timeLimit` | `300` | Seconds to solve, counted down in the footer from the first time the cube opens. `0` means no timer. When it runs out the cube locks and shows a Try again button, which restarts the same scramble with a full clock. |
| `showScramble` | `true` | Start from a solved cube and play the scramble as a quick animation (half a second at most) when the cube first opens. The user gets control, and the clock starts, once it finishes. |
| `onTimeout()` | | Called when the countdown reaches zero. Call `setChallenge()` here if you want a fresh scramble and token. |
| `onSuccess(res)` | | `res = { token, scramble, moves }` |
| `onMove(info)` | | `info = { move, moves, solved }` |

Instance methods: `open()`, `close()`, `turn(move)`, `undo()`, `reset()`, `setChallenge({ scramble, token })` (also resets the clock), `setControls(mode, remember?)`, `getResponse()`, `destroy()`, and the `timeLeft` getter (seconds, or `null` before the clock starts). The widget has no Undo or Reset buttons, but `undo()` and `reset()` stay available to code.

TypeScript types ship with the package for `rubiks-captcha`, `rubiks-captcha/core` and `rubiks-captcha/server`. `Move` is a literal union, so `turn('X')` is a type error.

The pure cube engine (`applyMoves`, `isSolved`, `checkSolution`, `generateScramble`, ...) is exported from `rubiks-captcha/core` and runs in Node.

## Caveats

- **Not bot-proof.** The scramble is sent to the page, so a program can play it backwards.
- **Hard for most people.** Many people can't solve a full scramble. Lower `scrambleLength` (for example to 5) for casual users.
- **Token lifetime.** `createChallenge` tokens last 600 seconds by default, longer than the default timer. Keep `ttlSeconds` above `timeLimit`, since Try again keeps the same token.
- **No screen-reader support.** Offer another way to pass. It also needs WebGL.

## Development

```bash
npm install
npm run dev       # demo at http://localhost:3006
npm test
npm run build     # dist/rubiks-captcha.js (ESM), dist/rubiks-captcha.iife.js
npm run example   # server example at http://localhost:8787
```
