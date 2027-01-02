/**
 * Founds a colony of one's own, leaves it, comes back some days later, reads what has happened, loads
 * the page again from what an older page would have kept, and lets the colony go.
 *
 *   node tools/own-colony.ts [days] [folder]
 *   node tools/own-colony.ts [days] [folder] --from <part>
 *
 * Without a graphics card, the page takes half a minute each time that it opens. So the walk has parts,
 * which share one profile of the browser. The tool ends within four minutes. If parts are left then, it
 * ends with 75 and prints the line that goes on.
 *
 * With a folder, it keeps pictures of the interface. Nothing is drawn by the graphics card, so the land
 * stays empty.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';

const PARTS = ['found', 'come back', 'leave', 'let go'] as const;
type Part = (typeof PARTS)[number];
/** A new part only begins while there is time for the longest one, in milliseconds. */
const LAST_BEGIN = 80_000;
const PROFILE = 'output/own-colony/profile';
/** What one part has to know of the last. */
const NOTES = 'output/own-colony/notes.json';
interface Notes {
  name: string;
  /** What could be read on the day of the founding, and after the absence. */
  past: string;
  lived: string;
  today: number;
  failed: boolean;
}

const begun = Date.now();
const words = process.argv.slice(2);
const at = words.indexOf('--from');
const from = at < 0 ? PARTS[0] : words.splice(at, 2)[1];
const [days = '5', folder] = words;
const away = Number(days);
if (!(away >= 1)) throw new Error(`"${days}" is not a number of days.`);
if (!PARTS.includes(from as Part)) throw new Error(`The parts are ${PARTS.join(', ')}.`);
const DAY_MILLIS = 86_400_000;
const PATIENCE = 130_000;
if (folder) mkdirSync(folder, { recursive: true });
if (from === PARTS[0]) rmSync('output/own-colony', { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });
const notes: Notes = existsSync(NOTES)
  ? (JSON.parse(readFileSync(NOTES, 'utf8')) as Notes)
  : { name: '', past: '', lived: '', today: 0, failed: false };

const server = await createServer({
  // The same port each time, because the browser keeps things for one address.
  server: { port: 5199, strictPort: true, host: '127.0.0.1', hmr: false, watch: null },
  logLevel: 'error',
});
await server.listen();
const home = 'http://127.0.0.1:5199/';

const context = await chromium.launchPersistentContext(PROFILE, {
  ...(process.platform === 'darwin'
    ? { channel: 'chrome' }
    : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }),
  viewport: { width: 1440, height: 900 },
  reducedMotion: 'reduce',
});
const clock = (): string => `${Math.round((Date.now() - begun) / 1000)} s`.padStart(6);
function check(what: string, isTrue: boolean): void {
  notes.failed ||= !isTrue;
  console.log(`${clock()} ${isTrue ? 'ok  ' : 'FAIL'} ${what}`);
}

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
/** The lengths of the plan, the label, and the visit, and the bytes in the vault. */
const stored = (page: Page): Promise<number[]> =>
  page.evaluate(async () => {
    const small = ['own-colony', 'own-colony/state', 'own-colony/visit'].map(
      (name) => localStorage.getItem(name)?.length ?? 0,
    );
    const vaults = await import(/* @vite-ignore */ `${location.origin}/src/app/vault.ts`);
    const there = await vaults.vaultHere().read();
    return [...small, there?.bytes.length ?? 0];
  });
/** Puts the colony where the first pages kept it, and empties the vault. */
const keepTheOldWay = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const [vaults, packs] = await Promise.all(
      ['vault', 'packed'].map((name) => import(`${location.origin}/src/app/${name}.ts`)),
    );
    const vault = vaults.vaultHere();
    const { bytes, id, day, eras } = await vault.read();
    const label = JSON.stringify({ id, day, eras });
    localStorage.setItem('own-colony/state', `${label}\n${await packs.unpacked(bytes)}`);
    await vault.change(() => null);
  });
const shownDay = (page: Page): Promise<number> => page.evaluate(() => window.page.visit.day);
const colonyName = (page: Page): Promise<string> =>
  page.evaluate(() => window.page.visit.colony.name);
/** What of the past somebody could have read. */
const pastOf = (page: Page, until: number): Promise<string> =>
  page.evaluate((day) => {
    const { log } = window.page.visit.run!.state;
    return JSON.stringify(log.filter((event) => event.day <= day).map(({ text }) => text));
  }, until);
/** Holds the key that lets a colony go, until it has filled. */
async function letGo(page: Page): Promise<void> {
  await page.locator('[data-own="let go"]').hover();
  await page.mouse.down();
  await page.waitForFunction(() => localStorage.getItem('own-colony') === null);
  await page.mouse.up();
}

const hasRun = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.page?.visit.run);
};
const account = (page: Page) => page.locator('.while-away');
const ownKey = (page: Page) => page.locator('[data-open=own]');
const indented = (text: string): string => text.replace(/^/gm, ' '.repeat(12));

const walk: Record<Part, () => Promise<void>> = {
  found: async () => {
    const page = await openWindow(0);
    await page.goto(`${home}?ui=edges&planet=mars`);
    await ownKey(page).waitFor();
    check('the key offers a colony', (await ownKey(page).innerText()) === 'Start your own');
    await ownKey(page).click();
    await page.locator('[data-own=found]').waitFor();
    await keep(page, 'offer');
    await page.locator('[data-own=found]').click();
    await hasRun(page);
    notes.name = await colonyName(page);
    const day = await shownDay(page);
    check(`${notes.name} is founded, on day ${day}`, day === 0);
    check('the address leads back to it', page.url().endsWith('?ui=edges&shared=own'));
    const luck = await page.evaluate(() => window.page.visit.seed);
    check('no century on this page has its luck', luck > 1000);
    await account(page).waitFor();
    console.log(indented(await account(page).innerText()));
    await keep(page, 'founded');
    const sizes = await stored(page);
    check(`the browser keeps it in ${sizes.join(' + ')}`, sizes.every(Boolean));
    notes.past = await pastOf(page, 0);
  },

  'come back': async () => {
    const page = await openWindow(away);
    await page.goto(`${home}?ui=edges`);
    await ownKey(page).waitFor();
    check('the bare page knows it', (await ownKey(page).innerText()) === 'Your colony');
    await ownKey(page).click();
    await keep(page, 'way-back');
    const tray = await page.locator('.own-tray').innerText();
    check('and says which one it is', tray.startsWith(`${notes.name} on Mars`));
    await page.locator('[data-own=go]').click();
    await hasRun(page);
    const today = await shownDay(page);
    notes.today = today;
    check(`it has lived on, to day ${today}`, today >= away * 168 - 20 && today <= away * 168 + 10);
    check('the founding is as it was', (await pastOf(page, 0)) === notes.past);
    await account(page).waitFor();
    const words = await account(page).innerText();
    console.log(indented(words));
    check('and it says how long it has been', /^You were here .* passed there\./.test(words));
    await keep(page, 'back');
    notes.lived = await pastOf(page, today);
    await page.waitForFunction(
      (day) => (localStorage.getItem('own-colony/visit') ?? '').includes(`"day":${day}`),
      Math.floor((await page.evaluate(() => window.page.visit.shared!.day)) / 10),
    );
    await keepTheOldWay(page);
    const old = await stored(page);
    check(`the first pages kept it in ${old.join(' + ')}`, old[3] === 0);

    await page.reload();
    await hasRun(page);
    check('loading it from there leads to the same day', (await shownDay(page)) === today);
    check('with the same past', (await pastOf(page, today)) === notes.lived);
    const now = await stored(page);
    check(`and moves it into the vault, ${now.join(' + ')}`, now[1]! < 300 && now[3]! > 0);
    await account(page).waitFor();
    check('the account is the same', (await account(page).innerText()) === words);
  },

  leave: async () => {
    const page = await openWindow(away);
    await page.goto(`${home}?ui=edges&shared=own`);
    await hasRun(page);
    await page.locator('[data-open=world]').click();
    await page.locator('[data-own=leave]').waitFor();
    await keep(page, 'deeds');
    await page.locator('[data-own=leave]').click();
    await ownKey(page).waitFor();
    check('one can go back to the worlds', page.url().includes('planet=mars'));
    check('and it stays there', (await ownKey(page).innerText()) === 'Your colony');
    await ownKey(page).click();
    await page.locator('[data-own=instead]').click();
    await page.waitForTimeout(400);
    check(
      'a short press founds no other one',
      await page.evaluate((old) => localStorage.getItem('own-colony')!.includes(old), notes.name),
    );
    await page.locator('[data-own=go]').click();
    await hasRun(page);
    const past = await pastOf(page, notes.today);
    check('nothing was lost on the way', past === notes.lived);
  },

  'let go': async () => {
    const [page, other] = [await openWindow(away), await openWindow(away)];
    for (const one of [page, other]) {
      await one.bringToFront();
      await one.goto(`${home}?ui=edges&shared=own`);
      await hasRun(one);
    }
    await page.bringToFront();
    await page.locator('[data-open=world]').click();
    await page.locator('[data-own="let go"]').waitFor();
    await letGo(page);
    await ownKey(page).waitFor();
    await page.waitForTimeout(500);
    check('letting it go leaves nothing', (await stored(page)).join() === '0,0,0,0');
    check('and the key offers a new one', (await ownKey(page).innerText()) === 'Start your own');
    await other.bringToFront();
    await other.waitForTimeout(1500);
    check('another window does not bring it back', (await stored(other)).join() === '0,0,0,0');
  },
};

let next: Part | undefined;
try {
  for (const part of PARTS.slice(PARTS.indexOf(from as Part))) {
    if (Date.now() - begun > LAST_BEGIN) {
      next = part;
      break;
    }
    console.log(`${clock()} ${part}`);
    await walk[part]();
    for (const page of context.pages()) await page.close();
    writeFileSync(NOTES, JSON.stringify(notes));
  }
} finally {
  await context.close();
  await server.close();
}
if (next) {
  const line = [days, folder ?? '', '--from', `'${next}'`].filter(Boolean).join(' ');
  console.log(`Not yet. Go on with: node tools/own-colony.ts ${line}`);
  process.exitCode = 75;
} else {
  rmSync('output/own-colony', { recursive: true, force: true });
  console.log(notes.failed ? 'Something failed.' : 'All of it holds.');
  process.exitCode = notes.failed ? 1 : 0;
}
