/**
 * Lands on a few planets, and fails if a picture on the way needs a program that nobody foresaw.
 *
 *   node tools/landing.ts [name of a planet]
 *
 * On a real graphics card, the page would stand still for each of them, on some for many seconds
 * (see `src/view/programs.ts`). It also fails if the last picture shows nothing. It runs without a card, so it cannot say how long.
 */

import { chromium } from 'playwright';
import { createServer } from 'vite';
import { makeObjects } from './objects/make.ts';
import { takeTurn } from './turns.ts';

await takeTurn();

const SIZE = { width: 320, height: 200 };
/** A dry world with craters, one with a sea, one with thick air, and a town above the clouds. */
const LANDINGS: { planet: string; years: number; land?: string; isSilent?: boolean }[] = [
  { planet: 'mars', years: 0 },
  // A card that never says that it is done must not keep the planet away.
  { planet: 'mars', years: 0, isSilent: true },
  { planet: 'mars', years: 40 },
  { planet: 'mars', years: 40, land: 'pages' },
  { planet: 'maren', years: 40 },
  { planet: 'titan', years: 20 },
  { planet: 'venus', years: 20 },
];
const STEPS = 12;

interface Lab {
  load(request: unknown): unknown;
  land(
    steps: number,
    shot: unknown,
  ): Promise<{ made: number; unforeseen: string[]; seconds: number; shades: number }>;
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
  // Without a card, a busy machine takes minutes for some steps.
  page.setDefaultTimeout(0);
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    process.exitCode = 1;
    console.log('[error]', message.text().slice(0, 3000));
  });
  page.on('pageerror', (error) => {
    process.exitCode = 1;
    console.log('[page error]', error.message);
  });
  if (landing.isSilent)
    await page.addInitScript(() => {
      const { prototype } = WebGL2RenderingContext;

      const ask = prototype.getProgramParameter;
      prototype.getProgramParameter = function (program, name): unknown {
        // COMPLETION_STATUS_KHR
        return name === 0x91b1 ? false : ask.call(this, program, name);
      };
    });
  await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
  await page.waitForFunction(() => 'lab' in window);
  const { made, unforeseen, seconds, shades } = await page.evaluate(
    async ([request, steps]) => {
      const { lab } = window as never as { lab: Lab };
      lab.load(request);
      return lab.land(steps, { year: request.years, clock: 0.62 });
    },
    [{ ...landing, ...SIZE, quality: 'low', foresees: true }, STEPS] as const,
  );
  console.log(
    JSON.stringify(landing),
    `first picture after ${seconds.toFixed(1)} s, ${shades} shades in the last one,`,
    `${made} programs, ${unforeseen.length} not foreseen`,
  );
  // An empty canvas has one.
  if (shades < 16) process.exitCode = 1;
  for (const key of unforeseen) console.log(`  ${key}`);
  if (unforeseen.length > 0) process.exitCode = 1;
  await page.close();
}
await browser.close();
await server.close();
