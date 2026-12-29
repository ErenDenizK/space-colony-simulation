/**
 * Takes still pictures of the stage in a headless browser.
 *
 *   node tools/shoot.mjs --object house-a --setting day,night --view near,close --out .shots/a
 *
 * Or --settlement soil,ice,clouds --view wide,street for many objects together.
 *
 * Options: --size 1600x1000, --time 4, --p length=9,windows=3, --sheet (one contact sheet),
 * --query seed=2 (anything else for the page), --page settlement.html
 * Prints one JSON line per picture with its cost and time. At most two run at once on a machine,
 * because software rendering uses every core.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Playwright is preinstalled in the cloud image and is not a dependency of this folder. */
function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    const globalModules = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
    return require(path.join(globalModules, 'playwright'));
  }
}

const SLOTS = 2;
const locks = path.join(root, '.shots', 'locks');

function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function takeSlot() {
  mkdirSync(locks, { recursive: true });
  for (;;) {
    for (let slot = 0; slot < SLOTS; slot += 1) {
      const file = path.join(locks, `slot-${slot}`);
      try {
        writeFileSync(file, String(process.pid), { flag: 'wx' });
        process.on('exit', () => rmSync(file, { force: true }));
        return;
      } catch {
        try {
          const owner = Number(readFileSync(file, 'utf8'));
          const settled = Date.now() - statSync(file).mtimeMs > 1000;
          if (settled && !isAlive(owner)) rmSync(file, { force: true });
        } catch {
          // Another process released the slot in between. Try again.
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

const { values } = parseArgs({
  options: {
    object: { type: 'string', default: '' },
    setting: { type: 'string', default: 'day,night,starless' },
    view: { type: 'string', default: 'far,near,close' },
    out: { type: 'string', default: '.shots' },
    size: { type: 'string', default: '1600x1000' },
    time: { type: 'string', default: '4' },
    p: { type: 'string', default: '' },
    settlement: { type: 'string', default: '' },
    query: { type: 'string', default: '' },
    page: { type: 'string', default: 'index.html' },
    sheet: { type: 'boolean', default: false },
  },
});

const [width, height] = values.size.split('x').map(Number);
const out = path.resolve(values.out);
mkdirSync(out, { recursive: true });

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));
await takeSlot();

// Other agents edit files at the same time. Without a watcher, their edits cannot reload the page.
const server = await createServer({
  root,
  logLevel: 'error',
  server: {
    // Chromium blocks some ports below 7000, so stay above them.
    port: 9000 + (process.pid % 900),
    hmr: false,
    watch: null,
  },
  optimizeDeps: { noDiscovery: true, include: [] },
});
await server.listen();
const origin = server.resolvedUrls.local[0];
const browser = await loadPlaywright().chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

const taken = [];
let failed = false;
try {
  const settlements = values.settlement.split(',').filter(Boolean);
  // A settlement brings its own light.
  const subjects = settlements.length > 0 ? settlements : values.object.split(',');
  for (const object of subjects) {
    for (const setting of settlements.length > 0 ? ['settlement'] : values.setting.split(',')) {
      for (const view of values.view.split(',')) {
        const page = await browser.newPage({ viewport: { width, height } });
        const problems = [];
        page.on('console', (message) => {
          if (message.type() === 'error') problems.push(message.text().slice(0, 1500));
        });
        page.on('pageerror', (error) => problems.push(String(error)));
        const query = new URLSearchParams({ view, still: '1', time: values.time });
        if (settlements.length > 0) query.set('settlement', object);
        else for (const [key, value] of Object.entries({ object, setting })) query.set(key, value);
        for (const pair of values.p.split(',').filter(Boolean)) {
          const [key, value] = pair.split('=');
          query.set(`p.${key}`, value);
        }
        for (const [key, value] of new URLSearchParams(values.query)) query.set(key, value);
        await page.goto(`${origin}${values.page}?${query}`);
        await page.waitForFunction(() => window.stageReport, null, { timeout: 280_000 });
        const report = await page.evaluate(() => window.stageReport);
        const file = path.join(out, `${object.replaceAll('/', '-')}-${setting}-${view}.jpg`);
        await page.screenshot({ path: file, type: 'jpeg', quality: 92, timeout: 120_000 });
        taken.push(file);
        if (report.error || problems.length > 0) failed = true;
        console.log(
          JSON.stringify({ file: path.relative(process.cwd(), file), ...report, problems }),
        );
        await page.close();
      }
    }
  }
  if (values.sheet && taken.length > 1) {
    const columns = values.view.split(',').length;
    const rows = Math.ceil(taken.length / columns);
    const inputs = taken.flatMap((file) => ['-i', file]);
    const scaled = taken.map((_, i) => `[${i}]scale=1000:-1[s${i}]`).join(';');
    const cell = Math.round((1000 * height) / width);
    const layout = taken.map((_, i) => `${(i % columns) * 1000}_${Math.floor(i / columns) * cell}`);
    const sheet = path.join(out, `${subjects.join('+')}-sheet.jpg`);
    const graph = `${scaled};${taken.map((_, i) => `[s${i}]`).join('')}xstack=inputs=${taken.length}:layout=${layout.join('|')}[o]`;
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      ...inputs,
      '-filter_complex',
      graph,
      '-map',
      '[o]',
      '-q:v',
      '3',
      sheet,
    ]);
    console.log(JSON.stringify({ sheet: path.relative(process.cwd(), sheet), columns, rows }));
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
