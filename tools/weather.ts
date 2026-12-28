/**
 * Reads the map of the weather back from the graphics card and compares it with the simulation.
 *
 *   node tools/weather.ts [planets, with commas] [folder for pictures of the map]
 *
 * The map holds ranks, so the share of it above any threshold has to be what the threshold says. Tests
 * in Node repeat only parts of that sum, and this tool sees what the card really drew.
 * Ends with an error where the cover is off by more than 0.01.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { derivePlanet } from '../src/core/planet/physics.ts';
import { createLook } from '../src/view/look.ts';
import { planetNamed } from './look/from-orbit.ts';
import { takeTurn } from './turns.ts';

await takeTurn();

const USUAL = 'maren,undine,trappist-1e,r11,r18,r19,r244';
const MOST_OFF = 0.01;
const [names = USUAL, folder] = process.argv.slice(2);
if (folder) mkdirSync(folder, { recursive: true });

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

/** Runs in the page. For each level of detail: shares above thresholds, and how uneven depth is. */
async function readBack({ planet, cover }: { planet: string; cover: number }) {
  type Target = { width: number; height: number; texture: { name: string } } | null;
  interface Renderer {
    setRenderTarget(target: Target, ...rest: unknown[]): void;
    getContext(): WebGL2RenderingContext;
  }
  interface Lab {
    renderer: Renderer;
    load(request: object): void;
    prepare(shot: object): Promise<void>;
  }
  const { lab } = window as never as { lab: Lab };
  const load = { planet, seed: 1, years: 1, quality: 'medium', width: 320, height: 200 };
  lab.load(load);
  await lab.prepare({ s: 0 });
  const { renderer } = lab;
  const set = renderer.setRenderTarget.bind(renderer);
  let map: Target = null;
  renderer.setRenderTarget = (target, ...rest) => {
    if (target?.texture.name === 'weather map') map = target;
    set(target, ...rest);
  };
  lab.load(load);
  await lab.prepare({ s: 0 });
  if (!map) return null;
  let { width, height } = map as NonNullable<Target>;
  const gl = renderer.getContext();
  set(map);
  const texels = new Float32Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, texels);
  set(null);

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d')!;
  const picture = context.createImageData(width, height);
  let [ranks, depths] = [0, 1].map((channel) =>
    Float32Array.from({ length: width * height }, (_, i) => texels[i * 4 + channel]!),
  ) as [Float32Array, Float32Array];
  for (let i = 0; i < ranks.length; i += 1) {
    const at = ((height - 1 - Math.floor(i / width)) * width + (i % width)) * 4;
    picture.data.set([ranks[i]! * 255, 128 + depths[i]! * 40, 128, 255], at);
  }
  context.putImageData(picture, 0, 0);
  const bytes = new Uint8Array(await (await canvas.convertToBlob()).arrayBuffer());
  let png = '';
  for (let i = 0; i < bytes.length; i += 8192)
    png += String.fromCharCode(...bytes.subarray(i, i + 8192));

  const thresholds = [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, cover];
  const halved = (from: Float32Array): Float32Array =>
    Float32Array.from({ length: from.length / 4 }, (_, i) => {
      const at = Math.floor(i / (width / 2)) * 2 * width + (i % (width / 2)) * 2;
      return (from[at]! + from[at + 1]! + from[at + width]! + from[at + width + 1]!) / 4;
    });
  const levels: { above: number[]; mean: number; spread: number }[] = [];
  for (let level = 0; level < 5; level += 1) {
    const above = thresholds.map(() => 0);
    let [all, sum, squares] = [0, 0, 0];
    for (let i = 0; i < ranks.length; i += 1) {
      const area = Math.cos(((Math.floor(i / width) + 0.5) / height - 0.5) * Math.PI);
      all += area;
      sum += area * depths[i]!;
      squares += area * depths[i]! ** 2;
      thresholds.forEach((share, k) => {
        if (ranks[i]! > 1 - share) above[k]! += area;
      });
    }
    levels.push({
      above: above.map((area, k) => area / all - thresholds[k]!),
      mean: sum / all,
      spread: Math.sqrt(squares / all),
    });
    [ranks, depths] = [halved(ranks), halved(depths)];
    width /= 2;
    height /= 2;
  }
  return { png: btoa(png), levels };
}

console.log('Planet        cover    in the map   worst of 5 to 95 %   cover at levels 1 to 4');
for (const name of names.split(',')) {
  const planet = planetNamed(name);
  const cover = createLook(planet, derivePlanet(planet.parameters)).cloud.coverage;
  const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
  page.setDefaultTimeout(600_000);
  await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
  await page.waitForFunction(() => 'lab' in window);
  const read = await page.evaluate(readBack, { planet: name, cover });
  await page.close();
  if (!read) {
    console.log(name.padEnd(12), cover.toFixed(4), '  no map');
    continue;
  }
  const [whole, ...coarser] = read.levels.map(({ above }) => above.at(-1)!);
  const worst = Math.max(...read.levels[0]!.above.map(Math.abs));
  const { mean, spread } = read.levels[0]!;
  console.log(
    name.padEnd(12),
    cover.toFixed(4),
    ` ${(cover + whole!).toFixed(4)}`,
    `      ${worst.toFixed(4)}            `,
    coarser.map((off) => (cover + off).toFixed(4)).join(' '),
    `  depth ${mean.toFixed(3)} +- ${spread.toFixed(3)}`,
  );
  if (Math.abs(whole!) > MOST_OFF) process.exitCode = 1;
  if (folder) writeFileSync(`${folder}/${name}.png`, Buffer.from(read.png, 'base64'));
}
await browser.close();
await server.close();
