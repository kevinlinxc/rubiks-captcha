import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('./src/index.js', import.meta.url));

// `vite build`                    -> dist/rubiks-captcha.js (ESM, three is a peer dependency)
// `vite build --mode standalone`  -> dist/rubiks-captcha.iife.js (three bundled, global `RubiksCaptcha`)
export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    build: {
      emptyOutDir: !standalone,
      lib: {
        entry,
        name: 'RubiksCaptcha',
        formats: [standalone ? 'iife' : 'es'],
        fileName: (format) => (format === 'iife' ? 'rubiks-captcha.iife.js' : 'rubiks-captcha.js'),
      },
      rollupOptions: { external: standalone ? [] : ['three'] },
      minify: standalone,
      chunkSizeWarningLimit: 800,
    },
  };
});
