import { defineConfig } from 'vite';
import { arrivalPlugin } from './tools/arrival/plugin.ts';
import { objectsPlugin } from './tools/objects/plugin.ts';

export default defineConfig({
  // Relative links let the build run from any folder of a static host.
  base: './',
  plugins: [objectsPlugin(), arrivalPlugin()],
  worker: { format: 'es' },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  // Whole colonies run inside some tests, which takes a while on a small machine.
  test: {
    include: ['test/**/*.test.ts', 'tools/**/*.test.ts'],
    testTimeout: 60_000,
    globalSetup: './tools/quiet-machine.ts',
  },
} as Parameters<typeof defineConfig>[0]);
