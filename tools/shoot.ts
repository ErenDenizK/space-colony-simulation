/**
 * Takes pictures of the real scene, without a window or a graphics card.
 *
 *   node tools/shoot.ts <folder> '<json>'
 *
 * The JSON, or the file that it names, holds `load` (what to show) and `shots`
 * (a name and an eye for each picture). See `src/app/lab.ts` for the fields.
 * Ends with an error when the graphics card or the page complains.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { makeObjects } from './objects/make.ts';
import { takeTurn } from './turns.ts';

interface Job {
  load: Record<string, unknown> & { width?: number; height?: number };
  shots: (Record<string, unknown> & { name: string })[];
  scale?: number;
}

const [folder, json] = process.argv.slice(2);
if (!folder || !json) throw new Error('Usage: node tools/shoot.ts <folder> <json>');
const text = json.endsWith('.json') ? readFileSync(json, 'utf8') : json;
const jobs = JSON.parse(text) as Job | Job[];
await takeTurn();
mkdirSync(folder, { recursive: true });

const server = await createServer({
  // An edit made meanwhile must not reload the page.
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
// Making the objects can take longer than a page waits.
await makeObjects();
/** What the lab says about each picture, for tools that go on from there. */
const heard = `${folder}/said.json`;
const said = (existsSync(heard) ? JSON.parse(readFileSync(heard, 'utf8')) : {}) as Record<
  string,
  unknown
>;
for (const job of Array.isArray(jobs) ? jobs : [jobs]) {
  const width = job.load.width ?? 960;
  const height = job.load.height ?? 600;
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: job.scale ?? 1,
  });
  const seen = new Set<string>();
  page.on('console', (message) => {
    const text = message.text().replace(/0x[0-9a-f]+/g, '');
    // Reading a picture back always stalls; that says nothing about the scene.
    if (text.includes('GPU stall') || seen.has(text) || seen.size > 6) return;
    seen.add(text);
    // A broken shader leaves things out without stopping, so the tool has to say so.
    if (message.type() === 'error') process.exitCode = 1;
    if (message.type() === 'error' || message.type() === 'warning')
      console.log(`[${message.type()}]`, text.slice(0, 3000));
  });
  page.on('pageerror', (error) => {
    process.exitCode = 1;
    console.log('[page error]', error.message);
  });
  await page.goto(`http://127.0.0.1:${address.port}/lab.html`);
  await page.waitForFunction(() => 'lab' in window);
  const loaded = await page.evaluate(
    (load) => (window as never as { lab: { load(r: unknown): unknown } }).lab.load(load),
    { ...job.load, width, height },
  );
  console.log(JSON.stringify(loaded));
  for (const { name, ...shot } of job.shots) {
    let result: { info: Record<string, unknown>; url: string } | null = null;
    // The first tries ask for meshes. Drawing is slow without a graphics card, so the first picture
    // that has all of them is the one that is kept.
    while (!result)
      result = await page.evaluate(async (request) => {
        type Lab = { tryToShoot(r: unknown): Promise<Record<string, unknown> | null> };
        const info = await (window as never as { lab: Lab }).lab.tryToShoot(request);
        // Read in the same task, so that the browser cannot clear the canvas in between.
        return info && { info, url: document.querySelector('canvas')!.toDataURL('image/png') };
      }, shot);
    writeFileSync(`${folder}/${name}.png`, Buffer.from(result.url.split(',')[1]!, 'base64'));
    console.log(name, JSON.stringify(result.info));
    said[name] = result.info;
    writeFileSync(heard, JSON.stringify(said, null, 2));
  }
  await page.close();
}
await browser.close();
await server.close();
