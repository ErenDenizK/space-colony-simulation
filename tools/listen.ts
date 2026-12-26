/**
 * Writes down as sound files what a visitor would hear, without a loudspeaker and without a picture.
 *
 *   node tools/listen.ts <folder> '<json>'
 *
 * The JSON, or the file that it names, is a list of scenes. See `tools/listen/scenes.ts` for the
 * fields. The scenes come from the real world, town, and player. Only what a line of its own
 * changes, such as power that fails, is added by hand.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { build, createServer } from 'vite';
import type { SceneWish, sceneOf } from './listen/scenes.ts';

const RATE = 44_100;

const [folder, json] = process.argv.slice(2);
if (!folder || !json) throw new Error('Usage: node tools/listen.ts <folder> <json>');
const wishes = JSON.parse(
  json.endsWith('.json') ? readFileSync(json, 'utf8') : json,
) as SceneWish[];
mkdirSync(folder, { recursive: true });

const root = path.resolve(import.meta.dirname, '..');
const server = await createServer({
  root,
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
});
// Listing the meshes can take minutes on a busy machine, and `ssrLoadModule` gives up after one.
await server.environments.ssr.transformRequest('virtual:objects');
const scenes = (await server.ssrLoadModule('/tools/listen/scenes.ts')) as {
  sceneOf: typeof sceneOf;
  STEP_SECONDS: number;
};
const built = await build({
  root,
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    lib: { entry: path.join(root, 'tools/listen/page.ts'), formats: ['iife'], name: 'listen' },
  },
});
const [bundle] = Array.isArray(built) ? built : [built];
if (!bundle || !('output' in bundle)) throw new Error('Nothing was built.');
const browser = await chromium.launch();
const page = await browser.newPage();
await page.addScriptTag({ content: bundle.output[0].code });

function wavOf(samples: Buffer): Buffer {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + samples.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 4, 28);
  head.writeUInt16LE(4, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(samples.length, 40);
  return Buffer.concat([head, samples]);
}

try {
  for (const wish of wishes) {
    const { name, steps, seconds, notes, cost } = scenes.sceneOf(wish);
    const { data, peak, took } = await page.evaluate(
      ([all, step, long, rate]) =>
        (
          globalThis as unknown as {
            take: (...a: unknown[]) => Promise<{ data: string; peak: number; took: number }>;
          }
        ).take(all, step, long, rate),
      [steps, scenes.STEP_SECONDS, seconds, RATE] as const,
    );
    writeFileSync(path.join(folder, `${name}.wav`), wavOf(Buffer.from(data, 'base64')));
    console.log(
      `${name}: ${notes}\n  peak ${peak.toFixed(2)}, a step costs ${cost.toFixed(2)} ms,` +
        ` and a second of sound ${((took / seconds) * 1000).toFixed(0)} ms`,
    );
  }
} finally {
  await browser.close();
  await server.close();
}
