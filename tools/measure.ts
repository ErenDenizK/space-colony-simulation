/**
 * Measures on a real graphics card how long one picture takes, with a window that opens by itself.
 *
 *   npm run measure                  whole pictures, and what each part of them takes
 *   npm run measure -- <commit>      this version, and an older one next to it
 *   npm run measure -- --pages       the land read from pages, and next to it as each pixel works it out
 *   npm run measure -- --change      how long the page stands still when another planet comes
 *   npm run measure -- --passes      how long each step takes when the card finishes it alone
 *   npm run measure -- --ground      how much faster a picture is without each part of the ground
 *   npm run measure -- --objects     the same for the parts of everything that people have built
 *   npm run measure -- --reads       how often each step reads textures, the same on every machine
 *
 * `--only house` leaves the views with this in their names, and `--high` takes the best quality
 * instead of the one that the page starts with on a laptop. `--scale 0.5` draws pictures of half the
 * width that add up to whole ones, as the page does where a card needs it. Without it, all are whole.
 * `--samples 1` takes one sample for each pixel of the scene instead of several.
 *
 * The views are in `tools/measure.json`, in the form that `tools/shoot.ts` reads. Every view is
 * drawn at the size of a laptop while the sea, the people, and the rotors move. The first run
 * makes the objects, which takes several minutes.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Browser } from 'playwright';
import type { Camera, Object3D, WebGLRenderer, WebGLRenderTarget } from 'three';
import { createServer } from 'vite';
import { groupedBy } from './cost/shares.ts';
import { timeChange } from './measure/change.ts';
import { timePictures, type Measured, type Timed } from './measure/pictures.ts';
import { readsOf, teachToCount } from './measure/reads.ts';

interface Job {
  load: Record<string, unknown>;
  shots: (Record<string, unknown> & { name: string })[];
}

/** Pictures of each kind. */
const PICTURES = 15;
const SIZE = { width: 1440, height: 900, sharpness: 2 };

const here = resolve(import.meta.dirname, '..');
const words = process.argv.slice(2);
const only = words.includes('--only') ? words.splice(words.indexOf('--only'), 2)[1]! : '';
const numberAfter = (word: string): number | undefined =>
  words.includes(word) ? Number(words.splice(words.indexOf(word), 2)[1]) : undefined;
const [scale, samples] = [numberAfter('--scale'), numberAfter('--samples')];
const older = words.find((word) => !word.startsWith('--'));
const jobs = (JSON.parse(readFileSync(`${here}/tools/measure.json`, 'utf8')) as Job[])
  .map(({ load, shots }) => ({
    load: {
      ...load,
      quality: words.includes('--high') ? 'high' : 'medium',
      ...(scale && { scale }),
      ...(samples && { samples }),
    },
    shots: shots.filter(({ name }) => name.includes(only)),
  }))
  .filter(({ shots }) => shots.length > 0);
const wantsPages = words.includes('--pages');
const wantsChange = words.includes('--change');
const wantsPasses = words.includes('--passes');
const wantsReads = words.includes('--reads');
const wantsParts = (['ground', 'objects'] as const).find((what) => words.includes(`--${what}`));

const browser = await openBrowser();
try {
  const now = await measure(here, { land: wantsPages ? 'pages' : 'pixels' });
  const then = wantsPages
    ? await measure(here, { land: 'pixels' })
    : older === undefined
      ? null
      : await measureOlder(older);
  if (then) compare(now, then);
  console.log('\nA picture has 16.7 ms on a screen with 60 pictures a second.');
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
  // Node runs no TypeScript from below a folder named node_modules.
  const folder = `${here}/output/measure/${commit}`;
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

async function measure(
  folder: string,
  more: Record<string, unknown> = {},
): Promise<Map<string, Measured>> {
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
  if (wantsChange) await followChanges(address.port, folder === here ? '' : ` in ${older}`);
  for (const job of wantsChange ? [] : jobs) {
    const page = await browser.newPage({
      viewport: { width: SIZE.width, height: SIZE.height },
      deviceScaleFactor: SIZE.sharpness,
    });
    // The first page after a change builds everything anew.
    page.setDefaultTimeout(300_000);
    if (wantsReads) await page.addInitScript(teachToCount);
    await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
    await page.waitForFunction(() => 'lab' in window);
    await page.evaluate((load) => (window as never as Lab).lab.load(load), {
      ...job.load,
      ...more,
      width: SIZE.width,
      height: SIZE.height,
    });
    for (const { name, ...shot } of job.shots) {
      if (wantsReads) {
        console.log(`${name}: reads for each pixel of the picture`);
        for (const { pass, flat, solid, shadow, most } of await page.evaluate(readsOf, shot)) {
          const cells = [flat, solid, shadow].map((mean) => mean.toFixed(1).padStart(7));
          console.log(`  ${pass.padEnd(12)}${cells.join('')}   up to ${most.toFixed(0)}`);
        }
        continue;
      }
      if (wantsParts) {
        console.log(`${name}: milliseconds of a picture, and what it gains without a part`);
        const what = { what: wantsParts, shot, pictures: PICTURES };
        const timed = await page.evaluate(partTimes, what);
        const whole = timed[0]?.[1] ?? 0;
        for (const [part, ms] of timed)
          console.log(`  ${part.padEnd(34)}${inMilliseconds(ms)}${inMilliseconds(whole - ms)}`);
        continue;
      }
      if (wantsPasses) {
        console.log(`${name}: milliseconds of each step, finished alone`);
        for (const [pass, ms] of await page.evaluate(timePasses, { shot, pictures: PICTURES }))
          console.log(`  ${pass.padEnd(12)}${ms.toFixed(2).padStart(7)}`);
        continue;
      }
      try {
        found.set(name, await page.evaluate(timePictures, { shot, pictures: PICTURES }));
      } catch (error) {
        found.set(name, { timed: [], shares: [], error: String(error).slice(0, 200) });
      }
      const which =
        folder !== here ? ` in ${older}` : wantsPages ? ` with ${String(more.land)}` : '';
      report(`${name}${which}`, found.get(name)!);
    }
    if (job === jobs[0] && folder === here)
      console.log(`Graphics card: ${await page.evaluate(cardName)}`);
    await page.close();
  }
  await server.close();
  process.chdir(before);
  return found;
}

/** Shows all planets one after the other in one page, and then once more. */
async function followChanges(port: number, where: string): Promise<void> {
  const page = await browser.newPage({
    viewport: { width: SIZE.width, height: SIZE.height },
    deviceScaleFactor: SIZE.sharpness,
  });
  page.setDefaultTimeout(300_000);
  await page.goto(`http://127.0.0.1:${port}/lab.html`);
  await page.waitForFunction(() => 'lab' in window);
  for (const round of ['first time', 'once more']) {
    console.log(`\nAnother planet${where}, ${round}`);
    console.log('  view                        world     first   slowest     usual  programs');
    for (const { load, shots } of jobs) {
      const { name, ...shot } = shots[0]!;
      const size = { width: SIZE.width, height: SIZE.height };
      const change = await page.evaluate(timeChange, [{ ...load, ...size }, shot] as const);
      const { world, first, slowest, usual, programs } = change;
      const cells = [world, first, slowest, usual].map(inMilliseconds);
      console.log(`  ${name.padEnd(24)}${cells.join('')}${String(programs).padStart(10)}`);
    }
  }
  await page.close();
}

interface Lab {
  lab: {
    renderer: WebGLRenderer;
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

/** Runs in the page, which has its own copy of the code. */
async function partTimes(wanted: {
  what: 'ground' | 'objects';
  shot: Record<string, unknown>;
  pictures: number;
}): Promise<[string, number][]> {
  const { timeParts } = (await import(
    `${location.origin}/tools/measure/parts.ts`
  )) as typeof import('./measure/parts.ts');
  return timeParts(wanted.what, wanted.shot, wanted.pictures);
}

/**
 * Runs in the page. Waits for the card after every step of a picture. That costs time of its own,
 * so the steps add up to more than a picture, but they can be compared with each other.
 */
async function timePasses({
  shot,
  pictures,
}: {
  shot: Record<string, unknown>;
  pictures: number;
}): Promise<[string, number][]> {
  const { lab } = window as never as Lab;
  await lab.prepare(shot);
  const { renderer } = lab;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const steps = new Map<string, number[]>();
  let one = new Map<string, number>();
  let before = 0;
  /** Reads a point of whatever was drawn last, which the browser cannot do before it is there. */
  const wait = (name: string, target: WebGLRenderTarget | null): void => {
    // An image with several samples cannot be read itself, but three.js has mixed them by now.
    if (target && target.samples > 0)
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, new Uint16Array(4));
    else readPoint();
    const now = performance.now();
    one.set(name, (one.get(name) ?? 0) + now - before);
    before = now;
  };
  const readPoint = (): void => {
    const format = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_FORMAT) as number;
    const type = gl.getParameter(gl.IMPLEMENTATION_COLOR_READ_TYPE) as number;
    const isHalf = type === gl.HALF_FLOAT;
    const isByte = type === gl.UNSIGNED_BYTE;
    const room = isByte ? new Uint8Array(4) : isHalf ? new Uint16Array(4) : new Float32Array(4);
    gl.readPixels(0, 0, 1, 1, format, type, room);
  };
  const { render } = renderer;
  renderer.render = (scene: Object3D, camera: Camera): void => {
    render.call(renderer, scene, camera);
    const target = renderer.getRenderTarget();
    wait(target ? target.texture.name || 'other' : 'screen', target);
  };
  const start = Number(shot.seconds ?? 20);
  for (let i = 0; i < pictures; i += 1) {
    one = new Map();
    before = performance.now();
    lab.shoot({ ...shot, seconds: start + i / 60 });
    for (const [name, ms] of one) steps.set(name, [...(steps.get(name) ?? []), ms]);
    await new Promise((done) => setTimeout(done, 0));
  }
  renderer.render = render;
  return [...steps]
    .map(([name, all]): [string, number] => [name, all.sort((a, b) => a - b)[all.length >> 1] ?? 0])
    .sort((a, b) => b[1] - a[1]);
}

function inMilliseconds(value: number): string {
  return value.toFixed(1).padStart(8);
}

/** Prints one view: the whole picture, and how much faster it is without each part. */
function report(name: string, { timed, shares, error }: Measured): void {
  console.log(`\n${name}, in milliseconds`);
  if (error) console.log(`  ${error}`);
  const [whole] = timed;
  if (!whole) return;
  const row = (cells: string[]): void => {
    console.log(`  ${cells.map((cell, i) => (i === 0 ? cell.padEnd(28) : cell)).join('')}`);
  };
  row(['', ' picture', '   gains', ' slowest', ' process', ' triangles', '   calls']);
  for (const { part, picture, slow, processor, triangles, calls } of timed)
    row([
      part,
      inMilliseconds(picture),
      part === whole.part ? ''.padStart(8) : inMilliseconds(whole.picture - picture),
      inMilliseconds(slow),
      inMilliseconds(processor),
      `${(triangles / 1e6).toFixed(2)} M`.padStart(10),
      String(calls).padStart(8),
    ]);
  for (const [pass, { triangles, calls }] of groupedBy(shares, (share) => share.pass)) {
    if (triangles < 100_000) continue;
    const things = shares
      .filter((share) => share.pass === pass)
      .sort((a, b) => b.triangles - a.triangles)
      .slice(0, 5)
      // Triangles of a single copy show whether two machines draw the same meshes.
      .map((one) => `${one.thing} ${one.copies} x ${Math.round(one.triangles / one.copies)}`);
    console.log(`  ${pass}: ${(triangles / 1e6).toFixed(2)} M in ${calls} calls`);
    console.log(`    ${things.join(', ')}`);
  }
}

/** Puts two versions side by side. */
function compare(now: Map<string, Measured>, then: Map<string, Measured>): void {
  console.log(
    `\nThe whole picture${''.padEnd(13)}now${''.padStart(6)}${older ?? 'pixels'}  slower by`,
  );
  for (const [name, { timed }] of now) {
    const [a, b] = [timed[0], then.get(name)?.timed[0]] as (Timed | undefined)[];
    if (!a || !b) continue;
    const change = `${Math.round((a.picture / b.picture - 1) * 100)}%`;
    console.log(
      `  ${name.padEnd(24)}${inMilliseconds(a.picture)}${inMilliseconds(b.picture)}${change.padStart(11)}`,
    );
  }
}
