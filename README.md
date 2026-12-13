# cube-captcha

A Rubik's cube captcha. Not really a good classifier of human/robot, but kinda funny at least?

<img src="https://raw.githubusercontent.com/kevinlinxc/rubiks-captcha/main/preview.png" alt="The cube captcha open on a sign-up form" width="420">

Demo: https://kevinlinxc.github.io/rubiks-captcha/

## Install

```bash
npm install cube-captcha
```

## Usage

### Server

```js
import { createCaptcha } from 'cube-captcha/server';

const captcha = createCaptcha();

// 1. Hand out a scramble
app.get('/captcha', (req, res) => res.json(captcha.challenge()));

// 2. Check it when the form is submitted
app.post('/signup', async (req, res) => {
  const { ok } = await captcha.verify(req.body['cube-captcha-response']);
  if (!ok) return res.status(400).send('Please solve the cube');
  // ...create the account
});
```

### Browser

```js
import { renderCaptcha } from 'cube-captcha';

renderCaptcha('#captcha', { challengeUrl: '/captcha' });
```

Put `<div id="captcha"></div>` inside your form. When the cube is solved, the widget fills a hidden field named `cube-captcha-response`, and the form submits it with everything else.

Without a bundler, use the standalone build:

```html
<script src="node_modules/cube-captcha/dist/cube-captcha.iife.js"></script>
<script>CubeCaptcha.renderCaptcha('#captcha', { challengeUrl: '/captcha' });</script>
```

## Controls

Clicking the checkbox opens the cube, which grows out of the checkbox and then scrambles. If the user has reduced motion turned on, these animations are skipped. There are two control modes, touch (the default) and keyboard. Users can switch from the Controls menu in the footer.

### Touch mode

| input | action |
|---|---|
| Drag on the cube | Turn the row or column under your finger, middle ones included |
| Drag outside the cube | Rotate the cube. On release it snaps to the nearest level view. |

Keys do nothing in this mode, except Escape.

### Keyboard mode

Face keys are relative to the current view: F turns the face pointing at you, U the face on top, R the face on the right. The letters on the cube show which key turns each face, and only appear in this mode.

| input | action |
|---|---|
| U D L R F B | Turn that face clockwise. Hold Shift for counter-clockwise. |
| X Y Z | Rotate the whole cube. Hold Shift to reverse. |
| Cmd+Z / Ctrl+Z | Undo the last move |
| Arrow keys | Rotate the cube a quarter turn |
| Drag anywhere | Rotate the cube. Horizontal drags turn it around U. Vertical drags turn it around R, or around F if the drag starts on the right face. On release it snaps to the nearest level view. |

Escape closes the panel in both modes, and progress is kept.

## Server

`createCaptcha()` signs each scramble (HMAC-SHA256) into a token. `verify` replays the submitted moves against it, rejects expired tokens, and accepts each token only once.

The secret is random per process unless `CUBE_CAPTCHA_SECRET` is set, and used tokens are tracked in memory. With more than one server, or to keep tokens valid across restarts, share both:

```js
const captcha = createCaptcha({
  secret: process.env.CUBE_CAPTCHA_SECRET, // 16+ characters, same on every server
  nonceStore: {
    // Return true if seen before; otherwise remember it until expiresAt.
    isUsed: async (nonce, expiresAt) =>
      (await redis.set(`cube-captcha:${nonce}`, 1, { NX: true, PXAT: expiresAt })) === null,
  },
});
```

Other options: `scrambleLength` (default 25), `ttlSeconds` (900), `maxMoves` (2000) and `checkTiming` (`true`).

`checkTiming` rejects solves made at a steady pace. The widget sends the time of each move, and a solve counts as robotic when at least 80% of the gaps between moves are within 10% (or 15 ms) of the median gap. Solves under 11 moves are never flagged. A response without move times is rejected too, so update the widget and the server together. The times come from the browser, so a bot that randomizes its pace gets through.

`verify` resolves to `{ ok: true, nonce, expiresAt, moveCount }` or `{ ok: false, reason }`. `reason` is one of `missing-token`, `malformed-token`, `bad-signature`, `expired`, `not-solved`, `missing-times`, `robotic` or `replayed`.

The lower-level `createChallenge` and `verifySolution` are also exported.

## Widget options

| option | default | |
|---|---|---|
| `challengeUrl` | | URL that returns `captcha.challenge()` as JSON. Try again fetches a new challenge. |
| `scramble`, `token` | | Pass a challenge directly instead of using `challengeUrl` |
| `scrambleLength` | `25` | Length of a random client-side scramble, used when no challenge is given |
| `inputName` | `cube-captcha-response` | Name of the hidden field |
| `theme` | `light` | `light` or `dark` |
| `size` | `260` | Cube area in CSS px. Shrinks if the window is too small. |
| `defaultControls` | `touch` | `touch` or `keyboard`. A user's own choice is saved in their browser and takes precedence. |
| `orbitHint` | `true` | Show a small rotate icon in the corner of the cube area |
| `inline` | `false` | Show the panel in the page instead of as a popup |
| `className` | | Extra classes for the checkbox and the panel |
| `palette` | | Colours as `#rrggbb`: `body`, `white`, `yellow`, `red`, `orange`, `green`, `blue` |
| `timeLimit` | `600` | Seconds to solve, counted from the first open. `0` disables the timer. When it runs out, the cube locks and offers Try again, with a new scramble if `challengeUrl` is set and the same one if not. |
| `scrambleAnimation` | `true` | Start solved and animate the scramble over 2 seconds on first open. The cube also sways during it, less for scrambles under 25 moves. |
| `checkTiming` | `true` | Flag solves made at a steady pace and offer Try again. Set it to the same value as the server's `checkTiming`. |
| `onTimeout()` | | Called when time runs out |
| `onFlagged()` | | Called when `checkTiming` flags a solve |
| `onSuccess(res)` | | `res = { token, scramble, moves, times }` |
| `onMove(info)` | | `info = { move, moves, solved }` |

Methods: `open()`, `close()`, `turn(move)`, `turnRelative(move)`, `rotate(r)`, `align()`, `undo()`, `reset()`, `setChallenge({ scramble, token })`, `setControls(mode, remember?)`, `getResponse()`, `destroy()`. Properties: `solved`, `scramble`, `moves`, `controls` (`touch` or `keyboard`) and `timeLeft`, the seconds remaining or `null` before the clock starts.

`turn` takes fixed face names, which don't change when the cube is rotated. Moves are recorded and verified this way. It also takes `M`, `E` and `S` for the middle layers, which turn the same way as L, D and F. `turnRelative` takes the same names relative to the current view.

The package includes TypeScript types. The cube engine (`applyMoves`, `isSolved`, `checkSolution`, `generateScramble`, ...) is exported from `cube-captcha/core` and runs in Node.

## Caveats

The scramble is sent to the frontend so bots could solve it, if they can figure out inputting moves. The library tries to detect bots by input speed and timing but it's just a heuristic. This library is just more for fun/absurdism.

## Development

```bash
npm install
npm run dev       # demo at http://localhost:3006
npm test
npm run build     # dist/cube-captcha.js (ESM), dist/cube-captcha.iife.js
npm run example   # server example at http://localhost:8787
```
