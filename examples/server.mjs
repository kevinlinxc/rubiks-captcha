// A complete sign-up page protected by cube-captcha, using only node:http.
// Run `npm run build` first, then `npm run example` and open http://localhost:8787.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createCaptcha } from '../src/server.js';

const PORT = Number(process.env.PORT ?? 8787);
const captcha = createCaptcha();

const page = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>cube-captcha example</title>
<style>body{font:15px system-ui;padding:40px}form{display:flex;flex-direction:column;gap:12px;width:max-content}</style></head>
<body><h1>Sign up</h1>
<form method="POST" action="/signup">
  <input name="email" type="email" placeholder="you@example.com" required>
  <div id="captcha"></div>
  <button>Submit</button>
</form>
<script src="/cube-captcha.iife.js"></script>
<script>CubeCaptcha.renderCaptcha('#captcha', { challengeUrl: '/captcha' });</script>
</body></html>`;

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    res.writeHead(200, { 'content-type': 'text/html' });
    return res.end(page);
  }
  if (req.method === 'GET' && req.url === '/captcha') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    return res.end(JSON.stringify(captcha.challenge()));
  }
  if (req.method === 'GET' && req.url === '/cube-captcha.iife.js') {
    res.writeHead(200, { 'content-type': 'text/javascript' });
    return res.end(await readFile(new URL('../dist/cube-captcha.iife.js', import.meta.url)));
  }
  if (req.method === 'POST' && req.url === '/signup') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const result = await captcha.verify(new URLSearchParams(body).get('cube-captcha-response'));
    res.writeHead(result.ok ? 200 : 400, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(result));
  }
  res.writeHead(404).end();
}).listen(PORT, () => console.log(`cube-captcha example on http://localhost:${PORT}`));
