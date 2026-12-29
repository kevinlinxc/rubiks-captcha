# Using cube-captcha (notes for coding agents)

cube-captcha adds a cube puzzle to an HTML form. The user solves it in the browser, and your server checks the solution before it accepts the form. The full docs are in README.md. Typings are in `types/`.

## Integration checklist

1. Install: `npm install cube-captcha`. It has no runtime dependencies. Server code needs Node 18 or later.
2. Server: create one captcha instance per process and add a route that returns a challenge.
3. Client: render the widget inside the form and give it the challenge route's URL.
4. Server: verify the hidden field `cube-captcha-response` in the form handler, and reject the request when `ok` is false.

All four steps are required. A widget with no server check gives no protection.

## Server

```js
import { createCaptcha } from 'cube-captcha/server';

const captcha = createCaptcha(); // once, at module level, not per request

app.get('/captcha', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(captcha.challenge()); // { state, token }
});

app.post('/signup', async (req, res) => {
  const result = await captcha.verify(req.body['cube-captcha-response']);
  if (!result.ok) return res.status(400).json({ error: 'captcha', reason: result.reason });
  // ...handle the form
});
```

- `verify` accepts the raw field value (a JSON string) or the parsed object. It returns `{ ok: true, ... }` or `{ ok: false, reason }`. It doesn't throw on bad input.
- The body parser must read form fields, for example `express.urlencoded()` for normal form posts or `express.json()` for fetch posts.
- Solves that look scripted fail with `reason: 'robotic'`: a steady or very fast pace, move times longer than the challenge has existed, or, for scrambles of 20+ moves, solving in under 30 quarter turns. `times` (when each move was made) must be sent along with `moves`, so pass the field value through unchanged. For automated end-to-end tests that solve the cube, set `checkTiming: false` on both the widget and `createCaptcha`, and make a challenge with a known answer: `createChallenge({ secret, scramble })`, with the same `secret` as `createCaptcha`. The browser never gets the scramble, so a test can't read it from the challenge.
- A response without `times` fails with `reason: 'missing-times'`. Versions before 0.2.0 didn't send it, so keep the widget and server on the same version.
- Each challenge can be verified once, pass or fail. A second `verify` with the same token returns `reason: 'replayed'`. Verify once per submission, and don't verify again on a retry of the same request.
- Without options, the secret is random per process and used tokens are kept in memory. That breaks with several instances, serverless functions or restarts. In those setups, set `CUBE_CAPTCHA_SECRET` (16+ characters, the same on every instance) and pass a shared `nonceStore` (see the README's Redis example).
- `cube-captcha/server` uses `node:crypto`. Don't import it in browser code.

## Client

Bundler (Vite, webpack, Next.js client component):

```js
import { renderCaptcha } from 'cube-captcha';

const widget = renderCaptcha('#captcha', { challengeUrl: '/captcha' });
```

```html
<form method="post" action="/signup">
  <!-- other fields -->
  <div id="captcha"></div>
  <button>Sign up</button>
</form>
```

No bundler:

```html
<script src="/path/to/cube-captcha.iife.js"></script>
<script>CubeCaptcha.renderCaptcha('#captcha', { challengeUrl: '/captcha' });</script>
```

The file is `node_modules/cube-captcha/dist/cube-captcha.iife.js`. Serve it as a static asset.

- The target must be inside the `<form>`. The widget adds a hidden input there, and the input is empty until the cube is solved.
- For fetch or JSON submissions, read `widget.getResponse()`, which returns null until solved, or the hidden input's value. Send it in a field named `cube-captcha-response`, or adjust the server.
- You can disable the submit button until solved with `onSuccess`. The server check is still required.
- The widget uses `document` and WebGL. In SSR frameworks, call `renderCaptcha` only in the browser, for example in `useEffect` or `onMounted`. Call `widget.destroy()` on unmount.
- Don't render twice into the same element. Destroy the old instance first.

## Options worth knowing

- `scrambleLength` is set on the server (`createCaptcha({ scrambleLength })`) when you use `challengeUrl`. The default is 25, a full scramble that many people can't solve. Use around 5 for a general audience.
- `defaultControls`: `'touch'` (default, on every device) or `'keyboard'`. In touch mode, dragging a row or column turns it, dragging outside the cube rotates the cube, and the face keys do nothing. In keyboard mode, keys turn faces and any drag rotates the cube. Users can switch, and their choice is saved in their browser. The `dragToTurn` option and the `'buttons'` mode from 0.1 are gone.
- `timeLimit` (seconds, default 600, 0 disables it). Keep the server's `ttlSeconds` (default 900) above it.
- `theme: 'dark'`, `size` (px, default 260), `inline: true` to show the cube in the page instead of a popup, `className` for styling hooks.
- `widget.turn(move)` takes `U D L R F B` and the middle layers `M E S`, each with an optional `'`. Call `widget.open()` first. Moves are ignored until the scramble animation has finished, so in tests wait for it or set `scrambleAnimation: false`.
- Try again (after a timeout or a flagged solve) fetches a new challenge from `challengeUrl`. Without `challengeUrl` it restarts the same scramble.
- Callbacks: `onSuccess({ token, scramble, moves, times })` (`scramble` is null with a server challenge), `onMove`, `onTimeout`, `onFlagged`.

## Don't

- Don't trust a client-side "solved" flag. Only `captcha.verify` on the server counts.
- Don't cache `/captcha` responses. Every page load needs a fresh challenge.
- Don't present this as the only way through for users who can't do the puzzle. It doesn't work with screen readers and needs WebGL, so offer an alternative such as email verification.
- It isn't bot-proof. A program can read the cube's state, solve it and imitate a person's pace. Treat it as a speed bump, and rate limit the challenge and form routes.
