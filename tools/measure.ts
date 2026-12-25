/**
 * Measures on a real graphics card how long one picture takes, with a window that opens by itself.
 *
 *   npm run measure                 this version
 *   npm run measure -- <commit>     this version, and an older one next to it
 *
 * The views are in `tools/measure.json`, in the form that `tools/shoot.ts` reads. Every view is
 * drawn at the size of a laptop while the sea, the people, and the rotors move. The first run
 * makes the objects, which takes several minutes.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { createServer } from 'vite';

interface Job {
  load: Record<string, unknown>;
  shots: (Record<string, unknown> & { name: string })[];
}

interface Measured {
  /** Middle of all pictures, in milliseconds: the work of the processor and of the card. */
  picture: number;
  /** The slowest of twenty pictures, in milliseconds. */
  slow: number;
  /** The work of the card alone, in milliseconds, or null where the browser does not tell. */
  card: number | null;
  error?: string;
}

const PICTURES = 60;
const SIZE = { width: 1440, height: 900, sharpness: 2 };

const here = resolve(import.meta.dirname, '..');
const jobs = JSON.parse(readFileSync(`${here}/tools/measure.json`, 'utf8')) as Job[];
const older = process.argv[2];

const browser = await openBrowser();
try {
  const now = await measure(here);
  const then = older === undefined ? null : await measureOlder(older);
  report(now, then);
} finally {
  await browser.close();
}

/** Prefers the browser that people use, because the bundled one may draw without the card. */
async function openBrowser(): Promise<Browser> {
  const args = ['--disable-frame-rate-limit', '--disable-gpu-vsync'];
  try {
    return await chromium.launch({ channel: 'chrome', headless: false, args });
  } catch {
    return await chromium.launch({ headless: process.env.DISPLAY === undefined, args });
  }
}

/** Checks out an older commit beside this one, and measures the same views there. */
async function measureOlder(commit: string): Promise<Map<string, Measured>> {
  const folder = `${here}/node_modules/.cache/measure/${commit}`;
  if (!existsSync(folder)) {
    mkdirSync(resolve(folder, '..'), { recursive: true });
    execFileSync('git', ['worktree', 'add', '--detach', folder, commit], { cwd: here });
    symlinkSync(`${here}/node_modules`, `${folder}/node_modules`);
  }
  try {
    return await measure(folder);
  } finally {
    execFileSync('git', ['worktree', 'remove', '--force', folder], { cwd: here });
  }
}

async function measure(folder: string): Promise<Map<string, Measured>> {
  // Each version makes its own objects and serves its own page.
  const { makeObjects } = (await import(`${folder}/tools/objects/make.ts`)) as {
    makeObjects(): Promise<unknown>;
  };
  const before = process.cwd();
  process.chdir(folder);
  await makeObjects();
  const server = await createServer({
    root: folder,
    server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
    logLevel: 'error',
  });
  await server.listen();
  const address = server.httpServer!.address();
  if (address === null || typeof address === 'string') throw new Error('No port.');
  const found = new Map<string, Measured>();
  for (const job of jobs) {
    const page = await browser.newPage({
      viewport: { width: SIZE.width, height: SIZE.height },
      deviceScaleFactor: SIZE.sharpness,
    });
    await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
    await page.waitForFunction(() => 'lab' in window);
    await page.evaluate((load) => (window as never as Lab).lab.load(load), {
      ...job.load,
      width: SIZE.width,
      height: SIZE.height,
    });
    for (const { name, ...shot } of job.shots) {
      try {
        found.set(name, await page.evaluate(timePictures, { shot, pictures: PICTURES }));
      } catch (error) {
        found.set(name, { picture: 0, slow: 0, card: null, error: String(error).slice(0, 80) });
      }
      console.log(`${folder === here ? 'now' : older}: ${name} done`);
    }
    if (found.size === job.shots.length && folder === here)
      console.log(`Graphics card: ${await page.evaluate(cardName)}`);
    await page.close();
  }
  await server.close();
  process.chdir(before);
  return found;
}

interface Lab {
  lab: {
    load(r: unknown): unknown;
    prepare(r: unknown): Promise<unknown>;
    shoot(r: unknown): unknown;
  };
}

/** Runs in the page. */
function cardName(): string {
  const gl = document.querySelector('canvas')!.getContext('webgl2')!;
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

/** Runs in the page. Draws one view many times while everything in it moves. */
async function timePictures({
  shot,
  pictures,
}: {
  shot: Record<string, unknown>;
  pictures: number;
}): Promise<Measured> {
  const { lab } = window as never as Lab;
  await lab.prepare(shot);
  const gl = document.querySelector('canvas')!.getContext('webgl2')!;
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
  } | null;
  const pixel = new Uint8Array(4);
  const start = Number(shot.seconds ?? 20);
  const draw = (i: number): void => {
    lab.shoot({ ...shot, seconds: start + i / 60 });
    // Only reading a picture back makes sure that it is finished.
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  };
  for (let i = 0; i < 10; i += 1) draw(i);
  const times: number[] = [];
  const queries: WebGLQuery[] = [];
  for (let i = 0; i < pictures; i += 1) {
    const query = timer && gl.createQuery();
    if (timer && query) gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
    const before = performance.now();
    draw(10 + i);
    times.push(performance.now() - before);
    if (timer && query) {
      gl.endQuery(timer.TIME_ELAPSED_EXT);
      queries.push(query);
    }
    if (i % 10 === 9) await new Promise((done) => setTimeout(done, 0));
  }
  await new Promise((done) => setTimeout(done, 300));
  const middle = (all: number[]): number => all.sort((a, b) => a - b)[all.length >> 1] ?? 0;
  const onCard = queries
    .filter((q) => gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) as boolean)
    .map((q) => (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6);
  const trusted = timer && onCard.length > 10 && !gl.getParameter(timer.GPU_DISJOINT_EXT);
  const picture = middle(times);
  return {
    picture,
    slow: times[Math.floor(times.length * 0.95)] ?? picture,
    card: trusted ? middle(onCard) : null,
  };
}

function report(now: Map<string, Measured>, then: Map<string, Measured> | null): void {
  const write = (cells: string[]): void => {
    console.log(cells.map((cell, i) => (i === 0 ? cell.padEnd(24) : cell.padStart(14))).join(''));
  };
  const ms = (value: number | null | undefined): string =>
    value === null || value === undefined ? '-' : `${value.toFixed(1)} ms`;
  console.log(
    `\n${SIZE.width} x ${SIZE.height} at ${SIZE.sharpness}x, ${PICTURES} pictures each\n`,
  );
  write([
    'View',
    'picture',
    'slowest 5%',
    'card',
    ...(then ? [`${older}`, 'card', 'slower by'] : []),
  ]);
  for (const [name, one] of now) {
    const old = then?.get(name);
    const change = old?.picture ? `${Math.round((one.picture / old.picture - 1) * 100)}%` : '-';
    const past = then ? [ms(old?.error ? null : old?.picture), ms(old?.card), change] : [];
    write([name, ms(one.picture), ms(one.slow), ms(one.card), ...past]);
    if (one.error) console.log(`  ${one.error}`);
  }
  console.log('\nA picture has 16.7 ms on a screen with 60 pictures a second.');
}
