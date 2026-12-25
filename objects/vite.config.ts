import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs keep the page working under any subpath, such as GitHub Pages.
  base: './',
  build: { chunkSizeWarningLimit: 1500 },
  server: { host: '127.0.0.1' },
});
