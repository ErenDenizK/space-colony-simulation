import { defineConfig } from 'vite';

export default defineConfig({
  // Relative URLs keep the page working under any subpath, such as GitHub Pages.
  base: './',
  build: { chunkSizeWarningLimit: 1500 },
  // The tests also use the page's own tools, which would bring a second copy.
  resolve: { dedupe: ['three'] },
  server: { host: '127.0.0.1' },
});
