/**
 * Records the descent frame by frame and measures what an eye would trip over.
 *
 *   node tools/record.ts <folder> '<json>'
 *
 * The JSON holds `load` and `sine` as for `tools/shoot.ts`, plus `frames` for
 * the whole descent and optionally `part: [index, count]` to render a share of
 * it, so that several processes can work side by side. With `bursts: n`, it
 * renders only four neighboring frames at n places along the way, as close in
 * time as at 60 frames per second. That is the honest test for flicker, since
 * hardly anything moves between them. Frames are saved as JPEG, and one line
 * of numbers per frame goes to `<folder>/part-<index>.json`.
 *
 * - `change`: mean difference from the frame before. A jump is a spike in it.
 * - `blinks`: pixels per 100 000 that differ from both neighbors in time while
 *   these agree with each other. Cracks and flicker show up here.
 * - `lines`: vertical runs of at least 6 pixels that differ from both sides
 *   while these agree with each other, as a crack between two surfaces does.
 * - `spread`: standard deviation of brightness. Near zero, the picture is blank.
 *
 * Without a graphics card this says nothing about speed or smooth motion.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { takeTurn } from './turns.ts';

await takeTurn();

interface Request {
  load: Record<string, unknown> & { width?: number; height?: number };
  sine?: number;
  clock?: number;
  year?: number;
  frames?: number;
  bursts?: number;
  part?: [number, number];
}

const [folder, json] = process.argv.slice(2);
if (!folder || !json) throw new Error('Usage: node tools/record.ts <folder> <json>');
const request = JSON.parse(json) as Request;
const { load, bursts = 0, part = [0, 1], ...moment } = request;
delete moment.frames;
/** A descent takes about 12 seconds, so this is one frame at 60 per second. */
const STEP = 1 / 720;
const BURST = 4;
const frames = bursts > 0 ? bursts * BURST : (request.frames ?? 360);
const placeOf = (i: number): number =>
  bursts > 0
    ? ((Math.floor(i / BURST) + 0.5) / bursts) * (1 - BURST * STEP) + (i % BURST) * STEP
    : i / (frames - 1);
const width = load.width ?? 800;
const height = load.height ?? 500;
mkdirSync(folder, { recursive: true });

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width, height } });
page.on('pageerror', (error) => console.log('[page error]', error.message));
await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
await page.waitForFunction(() => 'lab' in window);
await page.evaluate(
  (r) => (window as never as { lab: { load(r: unknown): unknown } }).lab.load(r),
  { ...load, width, height },
);

const first = Math.floor((part[0] * frames) / part[1]);
const last = Math.floor(((part[0] + 1) * frames) / part[1]);
const rows: Record<string, number>[] = [];
// Two more frames at each end give every frame its neighbors in time.
for (let i = Math.max(0, first - 2); i < Math.min(frames, last + 1); i += 1) {
  const s = placeOf(i);
  const fresh = bursts > 0 && i % BURST === 0;
  const result = await page.evaluate(
    ({ shot, w, h, forget }) => {
      const scope = window as never as {
        lab: { shoot(r: unknown): { eye: number[] } };
        past?: Float32Array[];
      };
      scope.lab.shoot(shot);
      const canvas = document.querySelector('canvas')!;
      const flat = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const context = flat.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(canvas, 0, 0, w, h);
      const { data } = context.getImageData(0, 0, w, h);
      const now = new Float32Array(w * h);
      let sum = 0;
      let squares = 0;
      for (let k = 0; k < now.length; k += 1) {
        const v = 0.2126 * data[k * 4]! + 0.7152 * data[k * 4 + 1]! + 0.0722 * data[k * 4 + 2]!;
        now[k] = v;
        sum += v;
        squares += v * v;
      }
      if (forget) scope.past = [];
      const past = (scope.past ??= []);
      const before = past.at(-1);
      const earlier = past.at(-2);
      let change = 0;
      let blinks = 0;
      if (before) for (let k = 0; k < now.length; k += 1) change += Math.abs(now[k]! - before[k]!);
      if (before && earlier)
        for (let k = 0; k < now.length; k += 1) {
          const a = earlier[k]!;
          const b = before[k]!;
          const c = now[k]!;
          if (Math.abs(a - c) < 5 && Math.abs(b - (a + c) / 2) > 18) blinks += 1;
        }
      let lines = 0;
      for (let x = 2; x < w - 2; x += 1) {
        let run = 0;
        for (let y = 0; y < h; y += 1) {
          const k = y * w + x;
          const left = now[k - 2]!;
          const right = now[k + 2]!;
          const odd = Math.abs(left - right) < 3 && Math.abs(now[k]! - (left + right) / 2) > 14;
          run = odd ? run + 1 : 0;
          if (run === 6) lines += 1;
        }
      }
      past.push(now);
      if (past.length > 2) past.shift();
      const mean = sum / now.length;
      return {
        change: change / now.length,
        blinks: (blinks / now.length) * 1e5,
        lines,
        mean,
        spread: Math.sqrt(Math.max(0, squares / now.length - mean * mean)),
        picture: flat.toDataURL('image/jpeg', 0.85),
      };
    },
    { shot: { ...moment, s }, w: width, h: height, forget: fresh },
  );
  const { picture, ...numbers } = result;
  // Blinks can only be known one frame later, so they belong to the frame before.
  const previous = rows.at(-1);
  if (previous) previous.blinks = numbers.blinks;
  rows.push({ frame: i, s, ...numbers, blinks: 0 });
  if (i >= first && i < last) {
    const name = String(i).padStart(4, '0');
    writeFileSync(`${folder}/${name}.jpg`, Buffer.from(picture.split(',')[1]!, 'base64'));
  }
}
await browser.close();
await server.close();
const own = rows.filter(({ frame }) => frame! >= first && frame! < last);
writeFileSync(`${folder}/part-${part[0]}.json`, JSON.stringify(own));
console.log(`${own.length} frames from ${first} to ${last - 1}`);
