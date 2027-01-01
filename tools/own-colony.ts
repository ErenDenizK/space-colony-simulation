/**
 * Founds a colony of one's own, leaves it, comes back some days later, reads what has happened, loads
 * the page again, and lets the colony go.
 *
 *   node tools/own-colony.ts [days] [folder]
 *
 * With a folder, it keeps pictures of the interface. Nothing is drawn by the graphics card, so the land
 * stays empty. It takes two to four minutes.
 */

import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';

const [days = '5', folder] = process.argv.slice(2);
const away = Number(days);
if (!(away >= 1)) throw new Error(`"${days}" is not a number of days.`);
const DAY_MILLIS = 86_400_000;
const PATIENCE = 200_000;
if (folder) mkdirSync(folder, { recursive: true });

const server = await createServer({
  server: { port: 0, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
});
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
const home = `http://127.0.0.1:${address.port}/`;

const browser = await chromium.launch(
  process.platform === 'darwin'
    ? { channel: 'chrome' }
    : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
);
let failed = false;
function check(what: string, isTrue: boolean): void {
  failed ||= !isTrue;
  console.log(`${isTrue ? 'ok  ' : 'FAIL'} ${what}`);
}
const context = await browser.newContext({
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
});

/** Opens a window whose clock is some days ahead, and that draws nothing. */
async function openWindow(ahead: number): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript((millis) => {
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, () => void>;
    for (const name of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ])
      proto[name] = () => {};
    const now = Date.now.bind(Date);
    Date.now = () => now() + millis;
  }, ahead * DAY_MILLIS);
  page.setDefaultTimeout(PATIENCE);
  page.on('pageerror', (error) => check(`no error on the page: ${error.message}`, false));
  return page;
}

const keep = async (page: Page, name: string): Promise<void> => {
  if (!folder) return;
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${folder}/${name}.png` });
};
const stored = (page: Page): Promise<number[]> =>
  page.evaluate(() =>
    ['own-colony', 'own-colony/state', 'own-colony/visit'].map(
      (name) => localStorage.getItem(name)?.length ?? 0,
    ),
  );
const shownDay = (page: Page): Promise<number> => page.evaluate(() => window.page.visit.day);
const colonyName = (page: Page): Promise<string> =>
  page.evaluate(() => window.page.visit.colony.name);
/** What of the past somebody could have read. */
const pastOf = (page: Page, until: number): Promise<string> =>
  page.evaluate((day) => {
    const { log } = window.page.visit.run!.state;
    return JSON.stringify(log.filter((event) => event.day <= day).map(({ text }) => text));
  }, until);
/** Holds a key until it has filled. */
async function hold(page: Page, selector: string): Promise<void> {
  await page.locator(selector).hover();
  await page.mouse.down();
  await page.waitForFunction((own) => !document.querySelector(own)?.checkVisibility(), selector);
  await page.mouse.up();
}

try {
  const first = await openWindow(0);
  await first.goto(`${home}?ui=edges&planet=mars`);
  const ownKey = first.locator('[data-open=own]');
  await ownKey.waitFor();
  check('the key offers a colony', (await ownKey.innerText()) === 'Start your own');
  await ownKey.click();
  await first.locator('[data-own=found]').waitFor();
  await keep(first, 'offer');
  await first.locator('[data-own=found]').click();
  await first.waitForFunction(() => window.page.visit.run !== null);
  const name = await colonyName(first);
  check(`${name} is founded, on day ${await shownDay(first)}`, (await shownDay(first)) === 0);
  check('the address leads back to it', first.url().endsWith('?ui=edges&shared=own'));
  const luck = await first.evaluate(() => window.page.visit.seed);
  check('no century on this page has its luck', luck > 1000);
  const account = (page: Page) => page.locator('.while-away');
  await account(first).waitFor();
  console.log((await account(first).innerText()).replace(/^/gm, '       '));
  await keep(first, 'founded');
  const before = await stored(first);
  check(`the browser keeps it in ${before.join(' + ')} characters`, before.every(Boolean));
  const past = await pastOf(first, 0);
  await first.close();

  const back = await openWindow(away);
  await back.goto(`${home}?ui=edges`);
  const wayBack = back.locator('[data-open=own]');
  await wayBack.waitFor();
  check('the bare page knows it', (await wayBack.innerText()) === 'Your colony');
  await wayBack.click();
  await keep(back, 'way-back');
  const tray = await back.locator('.own-tray').innerText();
  check('and says which one it is', tray.startsWith(`${name} on Mars`));
  await back.locator('[data-own=go]').click();
  await back.waitForFunction(() => window.page.visit.run !== null);
  const today = await shownDay(back);
  check(`it has lived on, to day ${today}`, today >= away * 168 - 20 && today <= away * 168);
  check('the founding is as it was', (await pastOf(back, 0)) === past);
  await account(back).waitFor();
  const words = await account(back).innerText();
  console.log(words.replace(/^/gm, '       '));
  check('and it says how long it has been', /^You were here .* passed there\./.test(words));
  await keep(back, 'back');
  const lived = await pastOf(back, today);
  await back.waitForFunction(
    (day) => (localStorage.getItem('own-colony/visit') ?? '').includes(`"day":${day}`),
    Math.floor((await back.evaluate(() => window.page.visit.shared!.day)) / 10),
  );

  await back.reload();
  await back.waitForFunction(() => window.page?.visit.run);
  check('loading the page again leads to the same day', (await shownDay(back)) === today);
  check('with the same past', (await pastOf(back, today)) === lived);
  await account(back).waitFor();
  check('and the same account', (await account(back).innerText()) === words);
  console.log(`       ${(await stored(back)).join(' + ')} characters`);

  await back.locator('[data-open=world]').click();
  await back.locator('[data-own=leave]').waitFor();
  await keep(back, 'deeds');
  await back.locator('[data-own=leave]').click();
  await wayBack.waitFor();
  check('one can go back to the worlds', back.url().includes('planet=mars'));
  check('and it stays there', (await wayBack.innerText()) === 'Your colony');
  await wayBack.click();
  await back.locator('[data-own=instead]').click();
  await back.waitForTimeout(400);
  check(
    'a short press founds no other one',
    await back.evaluate((old) => localStorage.getItem('own-colony')!.includes(old), name),
  );
  await back.locator('[data-own=go]').click();
  await back.waitForFunction(() => window.page.visit.run !== null);
  check('nothing was lost on the way', (await pastOf(back, today)) === lived);

  const other = await openWindow(away);
  await other.goto(`${home}?ui=edges&shared=own`);
  await other.waitForFunction(() => window.page?.visit.run);
  await back.bringToFront();
  await back.locator('[data-open=world]').click();
  await back.locator('[data-own="let go"]').waitFor();
  await hold(back, '[data-own="let go"]');
  await wayBack.waitFor();
  check('letting it go leaves nothing', (await stored(back)).join() === '0,0,0');
  check('and the key offers a new one', (await wayBack.innerText()) === 'Start your own');
  await other.bringToFront();
  await other.waitForTimeout(1500);
  check('another window does not bring it back', (await stored(other)).join() === '0,0,0');
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
