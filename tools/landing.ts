/**
 * Lands on a few planets, and fails if a picture on the way needs a program that nobody foresaw.
 *
 *   node tools/landing.ts [name of a planet]
 *
 * On a real graphics card, the page would stand still for each of them, on some for many seconds
 * (see `src/view/programs.ts`). It runs without a card, so it cannot say how long.
 */

import { chromium } from 'playwright';
import { createServer } from 'vite';
import { makeObjects } from './objects/make.ts';

const SIZE = { width: 320, height: 200 };
/** A dry world with craters, one with a sea, one with thick air, and a town above the clouds. */
const LANDINGS = [
  { planet: 'mars', years: 0 },
  { planet: 'mars', years: 40 },
  { planet: 'mars', years: 40, land: 'pages' },
  { planet: 'maren', years: 40 },
  { planet: 'titan', years: 20 },
  { planet: 'venus', years: 20 },
];
const STEPS = 12;

interface Lab {
  load(request: unknown): unknown;
  land(steps: number, shot: unknown): Promise<{ made: number; unforeseen: string[] }>;
}

const [wanted] = process.argv.slice(2);
const server = await createServer({
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
await makeObjects();
for (const landing of LANDINGS.filter(({ planet }) => !wanted || planet === wanted)) {
  const page = await browser.newPage({ viewport: SIZE });
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    process.exitCode = 1;
    console.log('[error]', message.text().slice(0, 3000));
  });
  page.on('pageerror', (error) => {
    process.exitCode = 1;
    console.log('[page error]', error.message);
  });
  await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
  await page.waitForFunction(() => 'lab' in window);
  const { made, unforeseen } = await page.evaluate(
    async ([request, steps]) => {
      const { lab } = window as never as { lab: Lab };
      lab.load(request);
      return lab.land(steps, { year: request.years, clock: 0.62 });
    },
    [{ ...landing, ...SIZE, quality: 'low', foresees: true }, STEPS] as const,
  );
  console.log(JSON.stringify(landing), `${made} programs, ${unforeseen.length} not foreseen`);
  for (const key of unforeseen) console.log(`  ${key}`);
  if (unforeseen.length > 0) process.exitCode = 1;
  await page.close();
}
await browser.close();
await server.close();
