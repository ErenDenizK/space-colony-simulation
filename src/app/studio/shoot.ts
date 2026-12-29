/**
 * Visits the running page and takes pictures of it, on a machine without a graphics card.
 *
 *   node src/app/studio/shoot.ts <folder> [part of a name, or several with commas] --ui <face> [--real]
 *
 * The scenes stand in `scenes.ts`. A frame of the picture takes seconds here, so two things help:
 *
 * - The clock of the page is moved by hand. Only the last step of a wait is drawn.
 * - Without `--real`, everything runs but the drawing itself. A photograph of the same place lies
 *   behind the page, taken with `--backdrops`. The camera and all things are where they would be,
 *   so a click finds them. This is for work on the interface. Whatever is shown to somebody else
 *   is taken with `--real`.
 *
 * - With `--sharp`, a photograph lies behind a page that is drawn as on a fine screen, with two
 *   pixels for one, so that its small parts can be judged.
 *
 * `--port 5173` uses a server that runs already. Ends with an error if the page complains.
 */

import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer } from 'vite';
import type {} from '../main.ts';
import { SCENES, SIZES, type Scene, type Step } from './scenes.ts';

const BACKDROPS = path.resolve('output/backdrops');
/** Milliseconds of one step of the clock. */
const STEP = 1000 / 60;

const words = process.argv.slice(2);
const has = (name: string): boolean => words.includes(name);
const valueOf = (name: string): string | undefined => words[words.indexOf(name) + 1];
const port = has('--port') ? Number(valueOf('--port')) : null;
const ui = has('--ui') ? valueOf('--ui')! : 'bare';
const [folder, wanted = ''] = words.filter(
  (word, i) => !word.startsWith('--') && words[i - 1] !== '--port' && words[i - 1] !== '--ui',
);
if (!folder)
  throw new Error('Usage: node src/app/studio/shoot.ts <folder> [names] [--real] [--sharp]');
const takesBackdrops = has('--backdrops');
const isReal = has('--real') || takesBackdrops;
const isSharp = (isReal && !takesBackdrops) || has('--sharp');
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
    page?: { view: { render?: unknown; stage: { renderer: { render: unknown } } } };
    tick: (milliseconds: number, step: number) => void;
  };
  scope.tick = (milliseconds, step) => {
    const count = Math.max(1, Math.round(milliseconds / step));
    for (let i = 0; i < count; i += 1) {
      const view = scope.page?.view;
      if (view && i < count - 1) view.render = () => undefined;
      if (view && !isDrawn) view.stage.renderer.render = () => undefined;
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

/**
 * Lets the page draw until every mesh that this view asks for is there. The page shows a coarser one
 * meanwhile, and a visitor sees it for a moment, but a picture would keep it for good.
 */
async function waitForMeshes(page: Page): Promise<void> {
  for (let i = 0; i < 40; i += 1) {
    const isDone = await page.evaluate(async (step) => {
      const library = '/src/view/objects/library.ts';
      const { allArrived, meshesArrived } = (await import(
        library
      )) as typeof import('../../view/objects/library.ts');
      const before = meshesArrived();
      (window as never as { tick(a: number, b: number): void }).tick(step, step);
      await allArrived();
      // Whatever came while this picture was drawn is only seen in the next one.
      return meshesArrived() === before;
    }, STEP);
    if (isDone) return;
  }
  console.log('Some meshes are still on their way, so parts of this picture may be too coarse.');
}

/** Clicks once or twice on the largest thing of a kind near the middle of the picture. */
async function pick(
  page: Page,
  { pick: kind, twice }: Extract<Step, { pick: string }>,
  after: number,
): Promise<void> {
  const place = await page.evaluate((wanted) => {
    if (wanted === 'sky') return { x: innerWidth * 0.58, y: innerHeight * 0.16 };
    const { visit, face, view } = window.page;
    const { play } = face as never as { play: Record<string, (...given: unknown[]) => never> };
    const { structures } = visit.run!.state;
    let best = { x: 0, y: 0, size: 0 };
    for (const { asked, x, y, z, size } of view.thingsOf()) {
      const isWanted =
        asked.kind === 'structure'
          ? wanted === (structures[asked.structure]!.kind === 'house' ? 'house' : 'machine')
          : wanted === (asked.kind === 'stone' ? 'stone' : 'person');
      if (!isWanted) continue;
      const foot = view.stage.camera.position.clone().set(x, y, z);
      const spot = play['project']!(foot, size[1]) as {
        x: number;
        y: number;
        height: number;
        isSeen: boolean;
      };
      const isNear = spot.x > innerWidth * 0.2 && spot.x < innerWidth * 0.8;
      if (!spot.isSeen || !isNear || spot.height <= best.size || spot.y > innerHeight * 0.8)
        continue;
      const at = { x: spot.x, y: spot.y + spot.height * 0.55 };
      // Something else may stand in front of it.
      const pointer = { ...at, width: innerWidth, height: innerHeight, isFinger: false };
      const found = visit.meantBy(pointer, false)?.asked;
      const isFree =
        found?.kind === asked.kind &&
        (asked.kind !== 'structure' ||
          (found as { structure: number }).structure === asked.structure);
      if (!isFree) continue;
      best = { ...at, size: spot.height };
    }
    return best.size > 0 ? best : null;
  }, kind);
  if (!place) throw new Error(`No ${kind} is in the picture.`);
  await page.mouse.click(place.x, place.y, { clickCount: twice ? 2 : 1 });
  if (after > 0) await tick(page, after);
}

/** Clicks on the bare land, away from everything that would answer by itself. */
async function clickLand(page: Page): Promise<void> {
  const place = await page.evaluate(() => {
    const { visit } = window.page;
    const [width, height] = [innerWidth, innerHeight];
    for (const down of [0.82, 0.76, 0.88, 0.7])
      for (const across of [0.42, 0.5, 0.34, 0.58]) {
        const [x, y] = [across * width, down * height];
        const isBare = !visit.meantBy({ x, y, width, height, isFinger: false }, false);
        if (isBare && document.elementFromPoint(x, y) === visit.canvas) return { x, y };
      }
    return null;
  });
  if (!place) throw new Error('No bare land is in the picture.');
  await page.mouse.click(place.x, place.y);
}

/** Does one step. A film shows what comes of it from the first moment on, so `after` is 0 there. */
async function take(page: Page, step: Step, after = 100): Promise<void> {
  if ('wait' in step) await tick(page, step.wait);
  else if ('click' in step) {
    const wanted = page.locator(step.click).first();
    // Some faces show their tools only where somebody has touched the land.
    if (after > 0 && !(await wanted.isVisible())) {
      await clickLand(page);
      await tick(page, 600);
    }
    await wanted.click();
    if (after === 0) return;
    await tick(page, after);
    await waitUntilReady(page);
  } else if ('press' in step) await page.keyboard.press(step.press);
  else if ('hover' in step) await page.mouse.move(...step.hover);
  else if ('over' in step) {
    const { x, y, width, height } = (await page.locator(step.over).first().boundingBox())!;
    await page.mouse.move(x + width * step.at, y + height / 2);
  } else if ('point' in step) {
    const { width, height } = page.viewportSize()!;
    await page.mouse.click(step.point[0] * width, step.point[1] * height);
    if (after > 0) await tick(page, after);
  } else if ('land' in step) {
    await clickLand(page);
    if (after > 0) await tick(page, after);
  } else if ('pick' in step) await pick(page, step, after);
  else if ('drag' in step) {
    const { width, height } = page.viewportSize()!;
    const [fromX, fromY, toX, toY] = step.drag;
    const button = step.button ?? 'left';
    await page.mouse.move(fromX * width, fromY * height);
    await page.mouse.down({ button });
    await page.mouse.move(toX * width, toY * height, { steps: 6 });
    await page.mouse.up({ button });
  } else if ('wheel' in step) {
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.wheel(0, step.wheel);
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

/**
 * Lets one frame of a film pass. The fades of the browser have a clock of their own, so they are
 * stopped in the same breath in which they begin, and go at the pace of the page.
 */
async function passFrame(page: Page, milliseconds: number): Promise<void> {
  await page.evaluate(
    ([time, step]) => {
      (window as never as { tick(a: number, b: number): void }).tick(time!, step!);
      for (const one of document.getAnimations()) {
        one.pause();
        const end = Number(one.effect?.getComputedTiming().endTime ?? 0);
        const next = Number(one.currentTime ?? 0) + time!;
        if (next >= end) one.finish();
        else one.currentTime = next;
      }
    },
    [milliseconds, STEP],
  );
}

async function shoot(browser: Browser, address: string, scene: Scene): Promise<void> {
  const size = SIZES[scene.size];
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    deviceScaleFactor: isSharp ? 2 : 1,
    hasTouch: size.touch,
    isMobile: size.touch,
    reducedMotion: scene.isCalm ? 'reduce' : 'no-preference',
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
  // The studio knows its way around. Only some scenes show what a first visitor is told.
  if (!scene.isFirstVisit)
    await page.addInitScript(() => localStorage.setItem('eye-steps', 'moved turned nearer'));
  await page.goto(`${address}/?ui=${ui}&quality=medium&pace=no&${scene.query}`, {
    timeout: 120_000,
  });
  await waitUntilReady(page);
  const backdrop = path.join(BACKDROPS, `${scene.backdrop ?? scene.name}.png`);
  if (!isReal && existsSync(backdrop)) {
    const { readFileSync } = await import('node:fs');
    const picture = `data:image/png;base64,${readFileSync(backdrop).toString('base64')}`;
    await page.addStyleTag({
      content: `#view { background: url(${picture}) center / cover; }`,
    });
  }
  if (scene.sight && takesBackdrops)
    await page.evaluate(() => window.page.view.setEye('heat', true));
  for (const step of scene.steps) await take(page, step);
  if (takesBackdrops)
    await page.addStyleTag({ content: 'body > :not(#view) { display: none !important; }' });
  // Fades that run on the real clock have to be over, as they would be for somebody who looks.
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 900));
  await settle();
  if (isReal) await waitForMeshes(page);
  if (takesBackdrops) await page.screenshot({ path: backdrop, timeout: 120_000 });
  else if (scene.film) {
    const { acts, frames, every } = scene.film;
    for (let i = 0; i < frames; i += 1) {
      const act = acts.find(({ at }) => at === i);
      if (act) await take(page, act.step, 0);
      const name = `${scene.name}-${String(i).padStart(2, '0')}.png`;
      await page.screenshot({ path: path.join(folder!, name), timeout: 120_000 });
      await passFrame(page, every);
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
