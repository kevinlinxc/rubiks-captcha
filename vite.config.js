import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('./src/index.js', import.meta.url));

// `vite build`                    -> dist/rubiks-captcha.js (ESM)
// `vite build --mode standalone`  -> dist/rubiks-captcha.iife.js (global `RubiksCaptcha`)
// No runtime dependencies, so both are self-contained.
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    build: {
      emptyOutDir: !standalone,
      target: 'es2020',
      lib: {
        entry,
        name: 'RubiksCaptcha',
        formats: [standalone ? 'iife' : 'es'],
        fileName: (format) => (format === 'iife' ? 'rubiks-captcha.iife.js' : 'rubiks-captcha.js'),
      },
      minify: true,
      rollupOptions: { output: { minify: true } },
    },
  };
});
