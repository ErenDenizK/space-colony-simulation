/**
 * Visits the running page and takes pictures of it, on a machine without a graphics card.
 *
 *   node src/app/studio/shoot.ts <folder> [part of a name, or several with commas] [--real]
 *
 * The scenes stand in `scenes.ts`. A frame of the picture takes seconds here, so two things help:
 *
 * - The clock of the page is moved by hand. Only the last step of a wait is drawn.
 * - Without `--real`, the picture is not drawn at all. A photograph of the same place lies behind
 *   the page, taken with `--backdrops`. Everything else is the running page. This is for work on
 *   the interface. Whatever is shown to somebody else is taken with `--real`.
 *
 * `--port 5173` uses a server that runs already. Ends with an error if the page complains.
 */

import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import { SCENES, SIZES, type Scene, type Step } from './scenes.ts';

const BACKDROPS = path.resolve('output/backdrops');
/** Milliseconds of one step of the clock. */
const STEP = 50;

const words = process.argv.slice(2);
const has = (name: string): boolean => words.includes(name);
const valueOf = (name: string): string | undefined => words[words.indexOf(name) + 1];
const port = has('--port') ? Number(valueOf('--port')) : null;
const [folder, wanted = ''] = words.filter(
  (word, i) => !word.startsWith('--') && words[i - 1] !== '--port',
);
if (!folder) throw new Error('Usage: node src/app/studio/shoot.ts <folder> [names] [--real]');
const takesBackdrops = has('--backdrops');
const isReal = has('--real') || takesBackdrops;
const chosen = SCENES.filter(({ name }) => wanted.split(',').some((part) => name.includes(part)));
if (chosen.length === 0) throw new Error(`No scene is called ${wanted}.`);
mkdirSync(takesBackdrops ? BACKDROPS : folder, { recursive: true });

/** Runs in the page before anything else does. */
function takeClock(isDrawn: boolean): void {
  let now = 1000;
  let waiting: [number, FrameRequestCallback][] = [];
  let next = 1;
  performance.now = () => now;
  window.requestAnimationFrame = (callback) => {
    waiting.push([next, callback]);
    return next++;
  };
  window.cancelAnimationFrame = (id) => {
    waiting = waiting.filter(([one]) => one !== id);
  };
  const scope = window as never as {
    page?: { view: { render?: unknown } };
    tick: (milliseconds: number, step: number) => void;
  };
  scope.tick = (milliseconds, step) => {
    const count = Math.max(1, Math.round(milliseconds / step));
    for (let i = 0; i < count; i += 1) {
      const view = scope.page?.view;
      if (view && !(isDrawn && i === count - 1)) view.render = () => undefined;
      now += step;
      const callbacks = waiting;
      waiting = [];
      for (const [, callback] of callbacks) callback(now);
      if (view) delete view.render;
    }
  };
}

async function tick(page: Page, milliseconds: number): Promise<void> {
  await page.evaluate(
    ([time, step]) => (window as never as { tick(a: number, b: number): void }).tick(time!, step!),
    [milliseconds, STEP],
  );
}

async function waitUntilReady(page: Page): Promise<void> {
  for (let i = 0; i < 600; i += 1) {
    const isReady = await page.evaluate(() => {
      const scope = window as never as {
        page?: { ready(): boolean };
        tick?: (a: number, b: number) => void;
      };
      if (!scope.page) return false;
      scope.tick?.(50, 50);
      return scope.page.ready();
    });
    if (isReady) return;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('The page was not ready within two minutes.');
}

async function take(page: Page, step: Step): Promise<void> {
  if ('wait' in step) await tick(page, step.wait);
  else if ('click' in step) {
    await page.locator(step.click).first().click();
    await tick(page, 100);
    await waitUntilReady(page);
  } else if ('press' in step) await page.keyboard.press(step.press);
  else if ('hover' in step) await page.mouse.move(...step.hover);
  else if ('point' in step) {
    await page.mouse.click(...step.point);
    await tick(page, 100);
  } else if ('stand' in step) {
    await page.evaluate((place) => {
      const { view } = (window as never as { page: { view: Record<string, unknown> } }).page;
      const restOn = (view['restOn'] as (aspect: number) => number).call(
        view,
        innerWidth / innerHeight,
      );
      view['position'] = place === 'rest' ? restOn : place;
      view['resting'] = place === 'rest';
      view['furnished'] = place === 1;
    }, step.stand);
    await tick(page, 100);
  } else
    await page.evaluate((year) => {
      (window as never as { page: { moveTo(day: number): void } }).page.moveTo(year * 365);
    }, step.year);
}

async function shoot(browser: Browser, address: string, scene: Scene): Promise<void> {
  const size = SIZES[scene.size];
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: isReal && !takesBackdrops ? 2 : 1,
    hasTouch: size.touch,
    isMobile: size.touch,
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => {
    process.exitCode = 1;
    console.log(`[${scene.name}] page error: ${error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() !== 'error' || message.text().includes('GPU stall')) return;
    process.exitCode = 1;
    console.log(`[${scene.name}] ${message.text().slice(0, 800)}`);
  });
  await page.addInitScript(takeClock, isReal);
  await page.goto(`${address}/?ui=lights&quality=medium&${scene.query}`, { timeout: 120_000 });
  await waitUntilReady(page);
  const backdrop = path.join(BACKDROPS, `${scene.backdrop ?? scene.name}.png`);
  if (!isReal && existsSync(backdrop)) {
    const { readFileSync } = await import('node:fs');
    const picture = `data:image/png;base64,${readFileSync(backdrop).toString('base64')}`;
    await page.addStyleTag({
      content: `#view { background: url(${picture}) center / cover; }`,
    });
  }
  for (const step of scene.steps) await take(page, step);
  if (takesBackdrops)
    await page.addStyleTag({ content: 'body > :not(#view) { visibility: hidden !important; }' });
  // Fades that run on the real clock have to be over, as they would be for somebody who looks.
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 900));
  await settle();
  if (takesBackdrops) await page.screenshot({ path: backdrop, timeout: 120_000 });
  else if (scene.film) {
    for (let i = 0; i < scene.film.frames; i += 1) {
      const name = `${scene.name}-${String(i).padStart(2, '0')}.png`;
      await page.screenshot({ path: path.join(folder!, name), timeout: 120_000 });
      await tick(page, scene.film.every);
      await new Promise((resolve) => setTimeout(resolve, scene.film!.every));
    }
  } else await page.screenshot({ path: path.join(folder!, `${scene.name}.png`), timeout: 120_000 });
  console.log(scene.name);
  await context.close();
}

const server =
  port === null
    ? await createServer({
        // An edit made meanwhile must not reload the page. A worktree links its packages from
        // elsewhere, and several of them must not share what the server prepares.
        server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } },
        cacheDir: path.resolve('output/studio-server'),
        logLevel: 'error',
      })
    : null;
await server?.listen();
const own = server?.httpServer?.address();
const address = `http://127.0.0.1:${typeof own === 'object' && own ? own.port : port}`;
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const queue = takesBackdrops ? chosen.filter(({ backdrop }) => !backdrop) : [...chosen];
// Drawing needs all cores for one picture. Pages without it can share them.
const hands = isReal ? 2 : 3;
await Promise.all(
  Array.from({ length: hands }, async () => {
    for (let scene = queue.shift(); scene; scene = queue.shift())
      try {
        await shoot(browser, address, scene);
      } catch (error) {
        process.exitCode = 1;
        console.log(`[${scene.name}]`, error);
      }
  }),
);
await browser.close();
await server?.close();
