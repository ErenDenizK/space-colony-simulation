// Trial only: looks at the finished site as a stranger would, and keeps pictures.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from 'playwright';
import { build } from 'vite';
import { serveBuild } from './flow/serve.ts';
import { layOut } from './publish/site.ts';
import { takeTurn } from './turns.ts';
import { TOURS } from './tours.ts';

await takeTurn();
const here = resolve(import.meta.dirname, '..');
const out = process.argv[2]!;
mkdirSync(out, { recursive: true });
const temp = mkdtempSync(join(tmpdir(), 'look-'));
const made = join(temp, 'made');
const site = join(temp, 'site');
mkdirSync(site);
Object.assign(process.env, { VITE_BUILD: 'trial', VITE_COMMIT: 'trial', VITE_MODELS: '../../models/' });
await build({ root: here, logLevel: 'error', build: { outDir: made, emptyOutDir: true, sourcemap: 'hidden' } });
layOut(site, made, join(here, 'start'), join(temp, 'maps'), {
  name: 'trial', commit: 'trial', at: new Date().toISOString(), sources: '', checked: '', tablet: '', gate: {},
} as never);
const served = await serveBuild(site, { path: '/space-colony-simulation/' });
const context = await chromium.launchPersistentContext(join(temp, 'profile'), {
  viewport: { width: 1512, height: 860 },
  deviceScaleFactor: 2,
  ...(process.platform === 'darwin' ? { channel: 'chrome' } : {}),
});
const said: string[] = [];
const began = Date.now();
const say = (words: string): void => {
  said.push(`${((Date.now() - began) / 1000).toFixed(1)} ${words}`);
  console.log(said.at(-1));
};
const start = new URL('builds/trial/start.html', served.url).href;
for (const [name, tour] of Object.entries(TOURS)) {
  const page: Page = await context.newPage();
  page.on('pageerror', ({ message }) => say(`page error: ${message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') say(`error: ${m.text().slice(0, 300)}`);
  });
  let i = 0;
  const shot = async (what: string): Promise<void> => {
    const file = `${name}-${String(i++).padStart(2, '0')}-${what}.jpg`;
    await page.screenshot({ path: join(out, file), type: 'jpeg', quality: 78, scale: 'css', timeout: 60_000 });
    const state = await page.evaluate(() => {
      const p = (window as never as { page?: { visit: Record<string, unknown> } }).page;
      return p ? `day ${Math.round(Number(p.visit.day))} playing ${p.visit.playing} travels ${p.visit.isTravelling}` : 'no page';
    }).catch(() => '?');
    say(`${file} ${state}`);
  };
  const press = async (selector: string, held = 0): Promise<void> => {
    try {
      await page.locator(selector).first().click({ timeout: 6000, delay: held, force: true });
    } catch (error) {
      say(`${name}: cannot press ${selector}: ${String(error).split('\n')[0]}`);
    }
  };
  const there = async (): Promise<void> => {
    await page.waitForTimeout(400);
    await page.waitForFunction(() => {
      const p = (window as never as { page?: { visit: { isTravelling: boolean } } }).page;
      return p && !p.visit.isTravelling;
    }, undefined, { timeout: 90_000, polling: 200 }).catch(() => say(`${name}: still travels`));
  };
  const live = async (): Promise<void> => {
    await page.waitForFunction(() => !document.documentElement.classList.contains('arriving') &&
      Boolean((window as never as { page?: unknown }).page), undefined, { timeout: 90_000, polling: 100 })
      .catch(() => say(`${name}: never live`));
    say(`${name}: live`);
  };
  try {
    await page.goto(start);
    await page.waitForTimeout(700);
    await tour({ page, shot, press, there, live, say, wait: (s: number) => page.waitForTimeout(s * 1000) });
  } catch (error) {
    say(`${name}: ${String(error).slice(0, 300)}`);
  }
  await page.close();
}
writeFileSync(join(out, 'said.txt'), said.join('\n'));
await context.close();
served.close();
