/**
 * Films what moves, and lays its frames side by side for those who cannot watch a film.
 *
 *   node tools/film.mjs --film walk-today --out .shots/walk --strip 12
 *
 * Writes <out>/<film>.mp4, and with --strip <n> a picture of n moments. Options: --size 1280x720,
 * --fps 30, --from 0, --seconds 5 (as long as the film says without it), --query "a=1&b=2",
 * --columns 4 (of the strip), --name (of the files), --crop WxH+X+Y (of each picture in the strip),
 * --whole (the last picture of the strip is the end of the film). A building being made, at 0, 0.1,
 * 0.2 and so on until 1: --film making --query "object=antenna" --still --strip 11 --whole
 */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: {
    film: { type: 'string' },
    out: { type: 'string', default: '.shots' },
    name: { type: 'string' },
    size: { type: 'string', default: '1280x720' },
    fps: { type: 'string', default: '30' },
    from: { type: 'string', default: '0' },
    seconds: { type: 'string' },
    query: { type: 'string', default: '' },
    strip: { type: 'string', default: '0' },
    columns: { type: 'string', default: '4' },
    crop: { type: 'string' },
    still: { type: 'boolean', default: false },
    whole: { type: 'boolean', default: false },
  },
});
const require = createRequire(import.meta.url);
const globalModules = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
const { chromium } = require(path.join(globalModules, 'playwright'));

const [width, height] = values.size.split('x').map(Number);
const out = path.resolve(values.out);
const name = values.name ?? values.film;
mkdirSync(out, { recursive: true });

const server = await createServer({
  root,
  logLevel: 'error',
  // Chromium blocks some ports below 7000. Nobody's edits may reload the page during a film.
  server: { port: 10000 + (process.pid % 900), hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
});
await server.listen();
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const scratch = mkdtempSync(path.join(tmpdir(), 'film-'));
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (message) => {
    if (message.type() === 'info') console.log(message.text());
    if (message.type() !== 'error') return;
    failed = true;
    console.error(message.text().slice(0, 1500));
  });
  const query = new URLSearchParams({ film: values.film, size: values.size });
  for (const [key, value] of new URLSearchParams(values.query)) query.set(key, value);
  await page.goto(`${server.resolvedUrls.local[0]}film.html?${query}`);
  await page.waitForFunction(() => window.film, null, { timeout: 280_000 });
  const { seconds: whole, error } = await page.evaluate(() => ({
    seconds: window.film.seconds,
    error: window.film.error,
  }));
  if (error) throw new Error(error);
  const fps = Number(values.fps);
  const from = Number(values.from);
  const seconds = Number(values.seconds ?? whole - from);
  const draw = async (time) =>
    Buffer.from((await page.evaluate((t) => window.film.draw(t), time)).split(',')[1], 'base64');

  const began = Date.now();
  if (!values.still) {
    const file = path.join(out, `${name}.mp4`);
    const encoder = spawn(
      'ffmpeg',
      // The format and the even size are what phones ask for.
      `-y -loglevel error -f image2pipe -framerate ${fps} -c:v mjpeg -i - -c:v libx264 -crf 19 -preset medium -pix_fmt yuv420p -movflags +faststart`
        .split(' ')
        .concat(file),
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const count = Math.round(seconds * fps);
    for (let i = 0; i < count; i += 1) {
      const picture = await draw(from + i / fps);
      if (!encoder.stdin.write(picture)) await new Promise((r) => encoder.stdin.once('drain', r));
    }
    encoder.stdin.end();
    const code = await new Promise((resolve) => encoder.on('close', resolve));
    if (code !== 0) throw new Error(`ffmpeg ended with ${code}`);
    console.log(
      JSON.stringify({ file, frames: count, ms: Math.round((Date.now() - began) / count) }),
    );
  }

  const moments = Number(values.strip);
  if (moments > 0) {
    const every = seconds / Math.max(1, values.whole ? moments - 1 : moments);
    for (let i = 0; i < moments; i += 1)
      writeFileSync(
        path.join(scratch, `${String(i).padStart(3, '0')}.jpg`),
        await draw(from + every * i),
      );
    const [, w, h, x, y] = values.crop?.match(/^(\d+)x(\d+)\+(\d+)\+(\d+)$/) ?? [];
    const cut = w ? `crop=${w}:${h}:${x}:${y},` : '';
    const columns = Number(values.columns);
    const file = path.join(out, `${name}-strip.jpg`);
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-i',
      path.join(scratch, '%03d.jpg'),
      '-vf',
      `${cut}scale=${Math.floor(1920 / columns)}:-2,tile=${columns}x${Math.ceil(moments / columns)}:padding=4`,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      file,
    ]);
    console.log(JSON.stringify({ strip: file, moments, every }));
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
