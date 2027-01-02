/**
 * Draws the people outside alone, in some seconds, while somebody works on their look.
 *
 *   node tools/objects/people.ts <folder> <today | weight | drawn | seen> [day,night,near,far]
 *
 * A row of eight stands on bare ground: one who listens, one who walks, one from behind, a couple, an
 * old person, a child of ten, and one of five. This is not the light of the picture. Judge a look only
 * by what `tools/shoot.ts` draws with `people` in its call to load.
 */

import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import type { Wish } from './wish.ts';

const SHOTS: Record<string, Wish> = {
  day: { distance: 9, night: false, x: 0, y: 0.95, fov: 22 },
  night: { distance: 9, night: true, x: 0, y: 0.95, fov: 22 },
  near: { distance: 4, night: false, x: -0.1, y: 1.0, fov: 30 },
  far: { distance: 15, night: false, x: 0, y: 1.2, fov: 36 },
  faces: { distance: 2.2, night: false, x: 0, y: 1.45, fov: 24 },
};

const [folder, look = 'today', wanted = 'day,near'] = process.argv.slice(2);
if (!folder) throw new Error('Usage: node tools/objects/people.ts <folder> <look> [shots]');
mkdirSync(folder, { recursive: true });
const from = look === 'today' ? 'person/index.ts' : `person-looks/${look}.ts`;
const page = `<!doctype html><style>body{margin:0}</style><script type="module">
import { open } from '/tools/objects/thread/people-page.ts';
window.ready = open(() => import('/objects/src/objects/${from}'));
</script>`;
const server = await createServer({
  configFile: false,
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
  plugins: [
    {
      name: 'people',
      configureServer: ({ middlewares }) => {
        middlewares.use('/people.html', (_, answer) => {
          answer.setHeader('content-type', 'text/html');
          answer.end(page);
        });
      },
    },
  ],
});
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const tab = await browser.newPage({ viewport: { width: 1400, height: 560 } });
tab.on('pageerror', (error) => {
  console.log(error.message);
  process.exitCode = 1;
});
await tab.goto(`http://127.0.0.1:${address.port}/people.html`);
type Ready = { ready: Promise<(wish: Wish) => void> };
for (const name of wanted.split(',')) {
  const wish = SHOTS[name];
  if (!wish) throw new Error(`There is no shot "${name}". Known: ${Object.keys(SHOTS).join(', ')}`);
  await tab.evaluate(async (one) => (await (window as unknown as Ready).ready)(one), wish);
  const path = `${folder}/${look}-${name}.jpg`;
  await tab.screenshot({ path, type: 'jpeg', quality: 88 });
  console.log(path);
}
await browser.close();
await server.close();
