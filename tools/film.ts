/**
 * Films the last two days of the small window, picture by picture, on a real graphics card.
 *
 *   node tools/film.ts <folder>                     20 seconds as an MP4, and five pictures of it
 *   node tools/film.ts <folder> --seconds 8-12      only these seconds of the film
 *   node tools/film.ts <folder> --seconds 3,10.5    single pictures as JPEG, without a film
 *   node tools/film.ts <folder> --fps 1             a quick look: fewer pictures of the same days
 *
 * - `--until 2026-12-26T20:00Z`: the moment before which the two days lie. Two films show the same days
 *   only with the same moment. Without it, that is now.
 * - `--query "quality=high"`: more of the address of the page, after `ui=window`.
 * - `--clock 0.17`: the hour there at which the film begins, from 0 at midnight to 1.
 * - `--stills 5`: how many pictures of a film are kept as JPEG as well.
 * - `--width 1440`, `--height 900`, `--sharpness 2`: the size of the page, and pixels for each.
 *
 * The page opens as for a visitor. Once the town stands, its clock is moved by hand, so a picture
 * may take as long as it needs, and the film runs evenly on any machine. Each picture is drawn until
 * nothing can make it finer. For each one that is kept, the hour there is written down. The first
 * run makes the objects, which takes minutes. Needs `ffmpeg` for a film. Films belong into `output`,
 * not into git.
 */

import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import type {} from '../src/app/main.ts';
import { makeObjects } from './objects/make.ts';
import { takeTurn } from './turns.ts';

await takeTurn();

/** Steps of the clock in a second. The small window draws no more pictures than that. */
const STEPS = 30;
/** Seconds of the film, as `src/app/window/face.ts` lets the days pass. */
const SECONDS = 20;
/** Steps that are drawn before a picture, in which people find their places and their gait. */
const REHEARSED = 30;

const words = process.argv.slice(2);
const textAfter = (word: string, usual: string): string =>
  words.includes(word) ? words.splice(words.indexOf(word), 2)[1]! : usual;
const query = textAfter('--query', 'quality=high');
const numberAfter = (word: string, usual: number): number => Number(textAfter(word, String(usual)));
const clock = numberAfter('--clock', 0.17);
const stills = numberAfter('--stills', 5);
const fps = numberAfter('--fps', STEPS);
const width = numberAfter('--width', 1440);
const height = numberAfter('--height', 900);
const sharpness = numberAfter('--sharpness', 2);
/** The real moment at which the page believes to be. */
const until = Date.parse(textAfter('--until', new Date().toISOString()));
if (!Number.isFinite(until)) throw new Error('--until needs a moment such as 2026-12-26T20:00Z.');
const wanted = textAfter('--seconds', `0-${SECONDS}`);
const [folder] = words;
if (!folder || words.length > 1)
  throw new Error('Usage: node tools/film.ts <folder> [--seconds 8]');
const every = STEPS / fps;
if (!Number.isInteger(every)) throw new Error(`${STEPS} has to be a multiple of --fps.`);
mkdirSync(folder, { recursive: true });

const last = SECONDS * STEPS - 1;
const stepAt = (seconds: string): number => Math.min(last, Math.round(Number(seconds) * STEPS));
const isFilm = wanted.includes('-');
/** The steps of the film that are drawn. */
const steps = isFilm ? stepsBetween(wanted) : wanted.split(',').map(stepAt);
if (steps.length === 0 || steps.some((step) => !(step >= 0)))
  throw new Error(`No pictures at the seconds ${wanted}.`);
/** Those that are kept as pictures: the middles of equal parts, or all if there is no film. */
const kept = new Set(
  isFilm
    ? Array.from(
        { length: stills },
        (_, i) => steps[Math.floor(((i + 0.5) * steps.length) / stills)],
      )
    : steps,
);

function stepsBetween(range: string): number[] {
  const [from, to] = range.split('-').map((one) => Math.round(Number(one) * STEPS));
  const all: number[] = [];
  for (let step = from!; step < Math.min(to!, last + 1); step += every) all.push(step);
  return all;
}

/** What the film needs of a visit that others have no business with. */
interface Driven {
  dirty: boolean;
  readonly clock: number;
  recap: { passed: number } | null;
  frame(now: number): void;
}

/** Runs in the page. Stops its clocks at the hour in which the film begins. */
async function takeOver([clockThere, until]: readonly [number, number]): Promise<string> {
  const { visit } = window.page;
  const shared = visit.shared!;
  const kept = shared as never as { means: { now(): number }; latest: number };
  const { means } = kept;
  // Opening the page took a while, and never the same. The colony never goes back by itself.
  means.now = () => until;
  kept.latest = 0;
  let ahead = 0;
  const awayFrom = (seconds: number): number => {
    const away = Math.abs(shared.clockIn(seconds) - clockThere);
    return Math.min(away, 1 - away);
  };
  // Two real hours hold several days there.
  for (let seconds = 0; seconds < 7200; seconds += 1)
    if (awayFrom(seconds) < awayFrom(ahead) - 1e-4) ahead = seconds;
  const scope = window as never as { filmMs: number };
  scope.filmMs = 0;
  const [page, real] = [performance.now(), until + ahead * 1000];
  performance.now = () => page + scope.filmMs;
  means.now = () => real + scope.filmMs;
  // One picture is already asked for. It asks for the next one, and nobody answers.
  const callLater = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = () => 0;
  await new Promise((done) => callLater(() => callLater(done)));
  const canvas = visit.canvas;
  const gl = canvas.getContext('webgl2')!;
  const more = gl.getExtension('WEBGL_debug_renderer_info');
  const card = String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return `${card}, ${canvas.width} x ${canvas.height}, hour ${shared.clock.toFixed(3)}`;
}

/** How much of a step is wanted: only what happens, a picture that nobody sees, or a picture. */
type Wish = 'pass' | 'draw' | 'keep';

/** Runs in the page. Lets one step of the clock pass. */
function passStep({ ms, wish }: { ms: number; wish: Wish }): {
  isOver: boolean;
  hour: number;
  picture: string;
} {
  const { visit, view } = window.page;
  const driven = visit as never as Driven;
  (window as never as { filmMs: number }).filmMs += ms;
  driven.dirty = true;
  const own = view as { render?: unknown };
  const render = view.render.bind(view);
  let isDrawn = false;
  own.render = (...given: Parameters<typeof render>): void => {
    if (wish === 'pass') return;
    isDrawn = true;
    render(...given);
  };
  driven.frame(performance.now());
  delete own.render;
  // Without a film, the page draws fewer pictures and leaves some out. They would be black.
  if (wish === 'keep' && !isDrawn) view.render(innerWidth / innerHeight);
  if (wish === 'keep')
    for (let i = 0; view.stage.isUnfinished && i < 60; i += 1)
      view.render(innerWidth / innerHeight, undefined, true);
  return {
    isOver: driven.recap === null,
    hour: driven.clock,
    // The canvas forgets its picture after this task.
    picture: wish === 'keep' ? visit.canvas.toDataURL('image/jpeg', 1).split(',')[1]! : '',
  };
}

/** Takes JPEG pictures one after the other and makes a film that a tablet can play. */
function openEncoder(path: string): { add(picture: Buffer): Promise<void>; end(): Promise<void> } {
  const encoder = spawn(
    'ffmpeg',
    [
      ...['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg'],
      ...['-framerate', String(fps), '-i', '-'],
      // A JPEG has other colors than a film. Without this, players show them paler or greener.
      ...['-vf', 'scale=in_color_matrix=bt601:out_color_matrix=bt709:in_range=pc:out_range=tv'],
      ...['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p'],
      ...['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'],
      ...['-color_range', 'tv', '-movflags', '+faststart', path],
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const ended = once(encoder, 'close');
  return {
    async add(picture) {
      if (!encoder.stdin.write(picture)) await once(encoder.stdin, 'drain');
    },
    async end() {
      encoder.stdin.end();
      const [code] = (await ended) as [number];
      if (code !== 0) throw new Error(`ffmpeg ended with ${code}.`);
    },
  };
}

async function openTown(page: Page, address: string): Promise<void> {
  page.setDefaultTimeout(300_000);
  page.on('pageerror', (error) => {
    process.exitCode = 1;
    console.log('[page error]', error.message);
  });
  await page.goto(`${address}/?ui=window&now=${new Date(until).toISOString()}&${query}`);
  await page.waitForFunction(() => document.documentElement.classList.contains('stands'));
  const failure = page.locator('.failure');
  if ((await failure.count()) > 0) throw new Error(await failure.innerText());
}

await makeObjects();
const server = await createServer({
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
// The browser that people use, because the bundled one may draw without the card.
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: sharpness,
  });
  await openTown(page, `http://127.0.0.1:${address.port}`);
  console.log(await page.evaluate(takeOver, [clock, until] as const));

  const ms = 1000 / STEPS;
  for (let i = 0; i < REHEARSED; i += 1)
    await page.evaluate(passStep, { ms, wish: 'draw' as Wish });
  await page.evaluate(() => {
    (window.page.face as never as { recall(): void }).recall();
  });

  const film = isFilm ? openEncoder(`${folder}/film.mp4`) : null;
  const shown = new Set(steps);
  const began = performance.now();
  for (let step = 0; step <= Math.max(...steps); step += 1) {
    const isNear = steps.some((one) => one > step && one - step <= REHEARSED);
    const wish: Wish = shown.has(step) ? 'keep' : isNear ? 'draw' : 'pass';
    const { isOver, hour, picture } = await page.evaluate(passStep, { ms, wish });
    // Its first step may be a little longer than the others, so it may end a little early.
    if (isOver && step < last - 3) throw new Error(`The film ended at step ${step}.`);
    if (wish !== 'keep') continue;
    const bytes = Buffer.from(picture, 'base64');
    await film?.add(bytes);
    if (!kept.has(step)) continue;
    const name = `${(step / STEPS).toFixed(2).padStart(5, '0')}.jpg`;
    writeFileSync(`${folder}/${name}`, bytes);
    const passed = ((performance.now() - began) / 1000).toFixed(0);
    console.log(`${name}, hour ${hour.toFixed(3)}, after ${passed} s`);
  }
  await film?.end();
} finally {
  await browser.close();
  await server.close();
}
