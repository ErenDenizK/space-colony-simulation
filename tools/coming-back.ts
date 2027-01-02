/**
 * Opens the living trial colony, comes back a day later, and checks that the page tells what
 * happened meanwhile, that its lines lead to their moments, and that the last two days can be seen
 * again.
 *
 *   node tools/coming-back.ts [moment] [folder]
 *
 * `moment` is the one of the return, such as 2027-01-05T00:00Z. With a folder, it keeps pictures of
 * the interface. Nothing is drawn by the graphics card, so the land behind it stays empty, and all of
 * it takes one to three minutes.
 *
 *   DRAWN=1 node tools/coming-back.ts [moment] [folder]
 *
 * draws the land as well, coarsely, and only keeps the pictures of the return.
 */

import { mkdirSync } from 'node:fs';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';

const [moment = '2027-01-05T00:00Z', folder] = process.argv.slice(2);
const isDrawn = process.env['DRAWN'] === '1';
const DAY_MILLIS = 86_400_000;
const PATIENCE = 200_000;
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1180, height: 820 },
];

const later = Date.parse(moment);
if (!Number.isFinite(later)) throw new Error(`"${moment}" is not a moment.`);
if (folder) mkdirSync(folder, { recursive: true });

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const address = server.httpServer!.address();
if (address === null || typeof address === 'string') throw new Error('No port.');
const at = (millis: number): string =>
  `http://127.0.0.1:${address.port}/?ui=edges&shared=trial&now=${new Date(millis).toISOString()}${isDrawn ? '&scale=0.5' : ''}`;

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

const dayOf = (page: Page): Promise<number> => page.evaluate(() => window.page.visit.day);
const todayOf = (page: Page): Promise<number> => page.evaluate(() => window.page.visit.lastDay);
const keep = async (page: Page, name: string): Promise<void> => {
  if (folder) await page.screenshot({ path: `${folder}/${name}.png` });
};

/** Follows a line, goes back to today, sees the last days again, and puts the account away. */
async function lookAround(page: Page): Promise<void> {
  const account = page.locator('.while-away');
  const today = await todayOf(page);
  const line = account.locator('button.link').first();
  await line.focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  const then = await dayOf(page);
  check(`a line leads to its moment, day ${then} of ${today}`, then < today);
  check('and stays there to be read on', await account.isVisible());
  await keep(page, 'moment');
  const play = page.locator('.years .play');
  check(
    'the one key of time leads back',
    (await play.getAttribute('aria-label')) === 'Back to today',
  );
  await play.click();
  check('to today', (await dayOf(page)) === today);

  const name = account.locator('.people-again button').first();
  const who = await name.innerText();
  await name.focus();
  await page.keyboard.press('Enter');
  const card = page.locator('.beside');
  await card.getByText(who).first().waitFor();
  check(`a name leads to ${who}, today`, (await dayOf(page)) === today);
  check('and the account stays beside it', await account.isVisible());
  await page.waitForTimeout(700);
  await keep(page, 'person');
  await page.keyboard.press('Escape');

  await page.evaluate(() => window.page.visit.pullTo(1e9));
  check('time cannot go past today', (await dayOf(page)) === today);
  const dark = page.locator('.dock .key:visible:disabled');
  check('no key stands there that never does anything', (await dark.count()) === 0);

  await page.locator('[data-open=world]').click();
  await page.locator('.sheet.world').waitFor();
  check(
    'its world offers nothing to change',
    (await page
      .locator('.sheet.world .deeds:visible, .sheet.world .absent .key:visible')
      .count()) === 0,
  );
  const lines = page.locator('.sheet.world .dials').getByRole('slider');
  const tell = (): Promise<(string | null)[]> =>
    lines.evaluateAll((all) => all.map((one) => one.getAttribute('aria-valuetext')));
  const told = await tell();
  check(`a screen reader finds its ${told.length} lines`, told.length > 0);
  await lines.first().focus();
  for (const pressed of ['ArrowRight', 'End', 'Delete']) await page.keyboard.press(pressed);
  const box = (await lines.first().boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 15);
  check(
    'a line says what it does',
    !(await page.locator('.sheet.world .words').innerText()).startsWith('Nobody can change'),
  );
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 15, { steps: 5 });
  await page.mouse.up();
  check('and nobody can move it', (await tell()).join() === told.join());
  await page.waitForTimeout(700);
  await keep(page, 'world');
  await page.keyboard.press('Escape');
  await page.locator('.sheet.world').waitFor({ state: 'hidden' });
  check('Escape closes it, and not what was there before', await account.isVisible());

  await account.getByText('Watch the last two days').click();
  await page.waitForFunction(() => window.page.visit.isRecalling);
  const from = await dayOf(page);
  check(`the film begins two days ago, on day ${Math.round(from)}`, today - from > 300);
  await page.waitForTimeout(1500);
  await keep(page, 'film');
  await page.waitForFunction(() => !window.page.visit.isRecalling);
  check('and ends today', (await dayOf(page)) === today);
  await page.waitForFunction(() => !document.documentElement.classList.contains('filming'));
  check('the account is still there', await account.isVisible());

  await page.keyboard.press('Escape');
  await account.waitFor({ state: 'detached' });
  await page.waitForTimeout(700);
  check(
    'Escape puts it away, and nothing takes its place',
    (await page.locator('.news > :not(.bar)').count()) === 0,
  );
  await keep(page, 'closed');
}

try {
  const context = await browser.newContext({ viewport: SIZES[0]!, reducedMotion: 'reduce' });
  const blind = (): void => {
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, () => void>;
    for (const name of [
      'drawElements',
      'drawArrays',
      'drawElementsInstanced',
      'drawArraysInstanced',
    ])
      proto[name] = () => {};
  };
  const before = await context.newPage();
  const page = await context.newPage();
  await before.addInitScript(blind);
  if (!isDrawn) await page.addInitScript(blind);
  for (const one of [before, page]) {
    one.setDefaultTimeout(PATIENCE);
    one.on('pageerror', (error) => check(`no error on the page: ${error.message}`, false));
  }

  await before.goto(at(later - DAY_MILLIS));
  await before.locator('.while-away').waitFor();
  await before.waitForFunction(() =>
    Object.keys(localStorage).some((key) => key.startsWith('shared-visit')),
  );
  const first = await before.locator('.while-away').innerText();
  check('a first visitor reads who landed there', first.startsWith('People landed on'));
  await before.close();

  const account = page.locator('.while-away');
  await page.goto(at(later));
  await page.waitForFunction(() => window.page?.visit.run !== null);
  check('the land comes first', !(await account.isVisible()));
  await account.waitFor();
  const words = await account.innerText();
  console.log(words.replace(/^/gm, '       '));
  check('a day later, it says how long it has been', words.startsWith('You were here yesterday.'));
  check('nothing else is told beside it', (await page.locator('.news .moment').count()) === 0);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await page.waitForTimeout(700);
    const box = (await account.boundingBox())!;
    const share = (box.width * box.height) / (size.width * size.height);
    const isInside = box.y >= 0 && box.x + box.width <= size.width;
    check(
      `it takes ${Math.round(share * 100)} % of ${size.width}x${size.height}`,
      isInside && share < 0.12,
    );
    await keep(page, `back-${size.width}`);
  }
  if (!isDrawn) await lookAround(page);
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
