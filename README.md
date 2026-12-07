# rubiks-captcha

A tiny captcha widget that shows a fully scrambled 3D Rubik's cube. The user passes by solving it with the on-screen face buttons (or the keyboard). Your server picks the scramble and replays the user's moves, so a passing response can't be faked by editing the page.

- **Size:** 7.2 kB gzipped (16.6 kB minified), with no dependencies. It uses a purpose-built WebGL renderer rather than three.js.
- **Performance:** it renders only when something changes (a turn, a drag or a view change) and is idle otherwise. A frame is one draw call per cubie (26), using a single shader and a single vertex buffer. Cube state is kept in exact integers, so there's no drift after thousands of moves.
- **Scrambles:** the default is a full 25-move random-move scramble, the length the WCA used for 3x3. No two moves cancel or merge.
- **Solved check:** solved means each side is one colour. Any solution counts, and twisted centres are ignored.
- **Controls:** the 12 face-turn buttons are colour-coded, and the centre stickers carry the face letter. You can drag the cube or use the arrow pad to see the hidden sides.
- **Turn speed:** turns queue in order. Several queued turns play faster, key auto-repeat is ignored, and `prefers-reduced-motion` turns animation off.
- **Also:** Undo, Reset, and light and dark themes.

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
  ttlSeconds: 300,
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
  // Optional, recommended: reject tokens that were already used.
  isNonceUsed: async (nonce, expiresAt) => { /* check-and-store in Redis/DB */ },
});
// result: { ok: true, nonce, expiresAt, moveCount } or { ok: false, reason }
// reason: missing-token | malformed-token | bad-signature | expired | not-solved | replayed
```

Tokens are stateless: an HMAC-signed scramble plus a nonce and an expiry. Without `isNonceUsed`, one solved token could be replayed until it expires.

## Widget options

| option | default | |
|---|---|---|
| `scramble` | random | Moves to scramble with, e.g. `["R", "U'", "F"]` |
| `token` | `null` | Echoed back in the response |
| `scrambleLength` | `25` | Used only when no `scramble` is given (client-only mode) |
| `inputName` | `rubiks-captcha-response` | Name of the hidden field |
| `theme` | `light` | `light` or `dark` |
| `size` | `260` | Size of the cube area, in CSS px |
| `keyboard` | `true` | While the widget has focus: U/D/L/R/F/B turn faces, Shift turns them the other way, Backspace or Ctrl+Z undoes, and the arrow keys rotate the view |
| `onSuccess(res)` | | `res = { token, scramble, moves }` |
| `onMove(info)` | | `info = { move, moves, solved }` |

Instance methods: `reset()`, `undo()`, `turn(move)`, `setChallenge({ scramble, token })`, `getResponse()`, `destroy()`.

The pure cube engine (`applyMoves`, `isSolved`, `checkSolution`, `generateScramble`, ...) is exported from `rubiks-captcha/core` and runs in Node.

## Caveats

- **Not bot-proof.** The scramble is sent to the page, so a program can just play it backwards. What a passing response does prove is that whoever sent it returned this challenge's cube to solved, at a human-ish pace if you also check timing yourself.
- **Hard for most people.** A full scramble takes most people minutes, and many can't solve it at all. Lower `scrambleLength` (for example to 5) for something a casual user can do.
- **Random-move, not random-state.** Scrambles are made of random moves rather than picked uniformly from all cube states. A random-state scramble would need a two-phase solver with large lookup tables, which goes against keeping the package small. At 25 moves there's no practical difference for a human.
- **No screen-reader support.** The cube can't be used with a screen reader, so offer another way to pass. It also needs WebGL. Without it, the widget shows a message instead.

## Development

```bash
npm install
npm run dev       # demo page at http://rubiks-captcha.localhost (or http://localhost:3006)
npm test          # engine + server tests (node --test)
npm run build     # dist/rubiks-captcha.js (ESM) and dist/rubiks-captcha.iife.js (standalone)
npm run example   # end-to-end server example at http://localhost:8787
```
