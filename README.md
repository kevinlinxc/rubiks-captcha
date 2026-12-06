# rubiks-captcha

A captcha widget that shows a scrambled 3D Rubik's cube. The user passes by solving it with the on-screen face buttons (or the keyboard). Your server picks the scramble and replays the user's moves, so a passing response can't be faked by editing the page.

- Scrambles are 5 quarter turns by default, and none of them is wasted: the generator rejects any scramble that could be solved in fewer turns than its length, so moves never cancel or merge (checked exactly up to 6 turns; longer scrambles only get the no-cancelling rules). As a rough guide, 3 is easy, 5 takes some thought, and 6 or 7 is for people who know the cube.
- Solved means each side is one colour. Any solution counts, not just the reverse of the scramble.
- The 12 face-turn buttons are colour-coded to the face they turn, and the centre stickers carry the face letter.
- You can drag the cube or use the arrow pad to look at the hidden sides.
- Undo and Reset are built in, plus light and dark themes.
- The widget is about 8 kB gzipped and uses three.js as a peer dependency. A standalone `<script>` build is also available.

## Install

```bash
npm install rubiks-captcha three
```

## Usage

### 1. Server: issue a challenge

```js
import { createChallenge } from 'rubiks-captcha/server';

const { scramble, token } = createChallenge({
  secret: process.env.CAPTCHA_SECRET, // at least 16 chars
  scrambleLength: 5,                  // quarter turns, default 5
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

To use it without a bundler, load the standalone build, which includes three.js:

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
| `scrambleLength` | `5` | Used only when no `scramble` is given (client-only mode) |
| `inputName` | `rubiks-captcha-response` | Name of the hidden field |
| `theme` | `light` | `light` or `dark` |
| `size` | `260` | Size of the cube area, in CSS px |
| `keyboard` | `true` | While the widget has focus: U/D/L/R/F/B turn faces, Shift turns them the other way, Backspace or Ctrl+Z undoes, and the arrow keys rotate the view |
| `onSuccess(res)` | | `res = { token, scramble, moves }` |
| `onMove(info)` | | `info = { move, moves, solved }` |

Instance methods: `reset()`, `undo()`, `turn(move)`, `setChallenge({ scramble, token })`, `getResponse()`, `destroy()`.

The pure cube engine (`applyMoves`, `isSolved`, `checkSolution`, `generateScramble`, …) is exported from `rubiks-captcha/core` and has no DOM or three.js dependency.

## Caveats

- This is a fun or low-stakes captcha, not bot-proof. Solving a short scramble is trivial for a program that reads the scramble, and the scramble is sent to the page. What it does guarantee is that the response comes from someone who actually returned this challenge's cube to solved.
- It isn't accessible to screen-reader users. Offer another way to pass.

## Development

```bash
npm install
npm run dev       # demo page at http://localhost:5173
npm test          # engine + server tests (node --test)
npm run build     # dist/rubiks-captcha.js (ESM) and dist/rubiks-captcha.iife.js (standalone)
npm run example   # end-to-end server example at http://localhost:8787
```
