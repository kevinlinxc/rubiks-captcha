// End-to-end example with no framework: `npm run example`, then open
// http://localhost:8787. The server picks the scramble, the widget posts the
// moves in a hidden field, and the server replays them before accepting.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createChallenge, verifySolution } from '../src/server.js';

const SECRET = process.env.CAPTCHA_SECRET ?? 'dev-only-secret-change-me';
const PORT = Number(process.env.PORT ?? 8787);
const usedNonces = new Map(); // nonce -> expiresAt. Use Redis or a DB table in production.
const isNonceUsed = (nonce, expiresAt) => {
  for (const [n, e] of usedNonces) if (e < Date.now()) usedNonces.delete(n);
  if (usedNonces.has(nonce)) return true;
  usedNonces.set(nonce, expiresAt);
  return false;
};

const page = ({ scramble, token }) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>rubiks-captcha example</title>
<style>body{font:15px system-ui;padding:40px}form{display:flex;flex-direction:column;gap:12px;width:max-content}</style></head>
<body><h1>Sign up</h1>
<form method="POST" action="/signup">
  <input name="email" type="email" placeholder="you@example.com" required>
  <div id="captcha"></div>
  <button>Submit</button>
</form>
<script src="/rubiks-captcha.iife.js"></script>
<script>RubiksCaptcha.renderCaptcha('#captcha', ${JSON.stringify({ scramble, token })});</script>
</body></html>`;

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(page(createChallenge({ secret: SECRET, scrambleLength: 3 })));
  }
  if (req.method === 'GET' && req.url === '/rubiks-captcha.iife.js') {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(await readFile(new URL('../dist/rubiks-captcha.iife.js', import.meta.url)));
  }
  if (req.method === 'POST' && req.url === '/signup') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const form = new URLSearchParams(body);
    let response = {};
    try { response = JSON.parse(form.get('rubiks-captcha-response') || '{}'); } catch {}
    const result = await verifySolution({ secret: SECRET, token: response.token, moves: response.moves, isNonceUsed });
    res.writeHead(result.ok ? 200 : 400, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(result));
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log(`rubiks-captcha example on http://localhost:${PORT}`));
