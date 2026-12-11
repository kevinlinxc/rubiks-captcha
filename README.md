# cube-captcha

A captcha widget that shows a scrambled 3D cube puzzle (a 3x3 twisty cube). It looks like an ordinary "I'm not a robot" checkbox until the user clicks it. Then a cube pops up, and they pass by solving it with the keyboard (the default) or with on-screen face buttons. Controls are view-relative, like speedcubing simulators: F turns whichever face is facing you, U the one on top, and so on, so `R U R' U'` works from any angle. X, Y and Z turn the whole cube, Cmd/Ctrl+Z undoes a move, and with `dragToTurn` on, dragging a sticker turns its layer the way the cursor moves. A small Controls hover lists the keys and has the switch to buttons. The box ticks once the cube is solved. Dragging orbits the view freely in any direction, so the cube can be flipped over, but it pulls gently toward the nearest level view (bottom face flat, the standard three-quarter angle) and snaps there when you let go. The arrow keys tip the cube a quarter turn from one level view to the next. Your server picks the scramble and replays the user's moves to verify. 12 kB gzipped, no dependencies.

## Install

```bash
npm install cube-captcha
```

## Usage

Two routes on your server and one line in the page.

### Server

```js
import { createCaptcha } from 'cube-captcha/server';

const captcha = createCaptcha();

// 1. Hand out a fresh scramble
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

Put `<div id="captcha"></div>` inside your form. Once the cube is solved, the widget fills a hidden field named `cube-captcha-response`, which the form submits with everything else. Without a bundler, load the standalone build:

```html
<script src="node_modules/cube-captcha/dist/cube-captcha.iife.js"></script>
<script>CubeCaptcha.renderCaptcha('#captcha', { challengeUrl: '/captcha' });</script>
```

### What the server does for you

- **Unpredictable scrambles.** Each challenge is drawn with Node's crypto RNG and signed (HMAC-SHA256) into a token, so the page can't swap in an easier one.
- **Real verification.** `verify` replays the submitted moves against the signed scramble. A fake "solved" flag doesn't pass.
- **One use per solve.** Every challenge has a random id (a nonce). `verify` remembers the ids it has accepted until they expire, so the same solved response can't be submitted twice, for example by a bot that solved one cube and replays it for thousands of sign-ups. This is kept in memory by default.
- **Expiry.** Tokens last 15 minutes (`ttlSeconds: 900`), longer than the 10 minute widget timer.

### Several servers

The defaults suit a single server process. The secret is random per process unless `CUBE_CAPTCHA_SECRET` is set, and used ids are kept in that process's memory. Behind a load balancer, or to keep tokens valid across restarts, share both:

```js
const captcha = createCaptcha({
  secret: process.env.CUBE_CAPTCHA_SECRET, // same 16+ character value on every server
  nonceStore: {
    // Return true if seen before; otherwise remember it until expiresAt.
    isUsed: async (nonce, expiresAt) =>
      (await redis.set(`cube-captcha:${nonce}`, 1, { NX: true, PXAT: expiresAt })) === null,
  },
});
```

`createCaptcha` also takes `scrambleLength` (default 25), `ttlSeconds` (900) and `maxMoves` (2000). `verify` resolves to `{ ok: true, nonce, expiresAt, moveCount }` or `{ ok: false, reason }`, where reason is `missing-token`, `malformed-token`, `bad-signature`, `expired`, `not-solved` or `replayed`.

The lower-level `createChallenge` and `verifySolution` are exported too, if you'd rather manage the secret and replay check yourself.

## Widget options

| option | default | |
|---|---|---|
| `challengeUrl` | | URL that returns `captcha.challenge()` as JSON. The widget loads a challenge from it, and a fresh one after a timeout. |
| `scramble` | random | Pass `scramble` and `token` yourself instead of `challengeUrl` |
| `token` | `null` | Echoed back in the response |
| `scrambleLength` | `25` | Used only when no `scramble` is given (client-only mode) |
| `inputName` | `cube-captcha-response` | Name of the hidden field |
| `theme` | `light` | `light` or `dark` |
| `size` | `260` | Size of the cube area, in CSS px |
| `defaultControls` | `keyboard` | Which controls show first: `keyboard` (a key guide) or `buttons` (12 face buttons). The user can switch with the button in the footer. Their switch is remembered in that browser and wins over this option. |
| `dragToTurn` | `false` | Dragging a sticker turns its layer the way the cursor moves, and dragging the middle row turns the whole cube. Dragging off the cube still orbits. When off, every drag orbits. |
| `orbitHint` | `true` | Show a small orbit icon in the corner of the cube area as a hint that the cube can be rotated. Dragging and the arrow keys orbit the view either way. |
| `inline` | `false` | Show the cube panel in the page under the box instead of as a floating popup |
| `className` | | Extra class(es) on both the box and the panel, for your own styling |
| `palette` | | Cube colours as `#rrggbb`: `body`, `white`, `yellow`, `red`, `orange`, `green`, `blue` |
| `timeLimit` | `600` | Seconds to solve, counted down in the footer from the first time the cube opens. `0` means no timer. When it runs out the cube locks and shows a Try again button, which restarts the same scramble with a full clock. |
| `scrambleAnimation` | `true` | Start from a solved cube and play the scramble as a 2 second animation when the cube first opens. The user gets control, and the clock starts, once it finishes. |
| `onTimeout()` | | Called when the countdown reaches zero. Call `setChallenge()` here if you want a fresh scramble and token. |
| `onSuccess(res)` | | `res = { token, scramble, moves }` |
| `onMove(info)` | | `info = { move, moves, solved }` |

Instance methods: `open()`, `close()`, `turn(move)` (fixed faces, as the server sees them), `turnRelative(move)` (the face in that spot on screen now), `rotate('x' | "y'" | ...)`, `align()` (snap to the nearest level view), `undo()`, `reset()`, `setChallenge({ scramble, token })` (also resets the clock), `setControls(mode, remember?)`, `getResponse()`, `destroy()`, and the `timeLeft` getter (seconds, or `null` before the clock starts). The widget has no Undo or Reset buttons; Cmd/Ctrl+Z calls `undo()`, and `reset()` stays available to code.

TypeScript types ship with the package for `cube-captcha`, `cube-captcha/core` and `cube-captcha/server`. `Move` is a literal union, so `turn('X')` is a type error.

The pure cube engine (`applyMoves`, `isSolved`, `checkSolution`, `generateScramble`, ...) is exported from `cube-captcha/core` and runs in Node.

## Caveats

- **Not bot-proof.** The scramble is sent to the page, so a program can play it backwards.
- **Hard for most people.** Many people can't solve a full scramble. Lower `scrambleLength` (for example to 5) for casual users.
- **Token lifetime.** `createChallenge` tokens last 900 seconds by default, longer than the default timer. Keep `ttlSeconds` above `timeLimit`, since Try again keeps the same token.
- **No screen-reader support.** Offer another way to pass. It also needs WebGL.

## Development

```bash
npm install
npm run dev       # demo at http://localhost:3006
npm test
npm run build     # dist/cube-captcha.js (ESM), dist/cube-captcha.iife.js
npm run example   # server example at http://localhost:8787
```
