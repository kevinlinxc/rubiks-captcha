import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const entry = fileURLToPath(new URL('./src/index.js', import.meta.url));

export default defineConfig(({ mode }) => {
  const standalone = mode === 'standalone';
  return {
    build: {
      emptyOutDir: !standalone,
      target: 'es2020',
      lib: {
        entry,
        name: 'CubeCaptcha',
        formats: [standalone ? 'iife' : 'es'],
        fileName: (format) => (format === 'iife' ? 'cube-captcha.iife.js' : 'cube-captcha.js'),
      },
      minify: true,
      rollupOptions: { output: { minify: true } },
    },
  };
});
