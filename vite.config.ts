import { defineConfig } from 'vite';
import { pages } from './scripts/pages.mjs';

export default defineConfig({
  base: './',
  plugins: [pages()],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
