import type { Page } from 'playwright';
interface Tools {
  page: Page;
  shot: (what: string) => Promise<void>;
  press: (selector: string, held?: number) => Promise<void>;
  there: () => Promise<void>;
  live: () => Promise<void>;
  say: (words: string) => void;
  wait: (seconds: number) => Promise<void>;
}
const eyes = 'button[data-open="eyes"]';
const down = 'button[data-scale="window"]';
export const TOURS: Record<string, (t: Tools) => Promise<void>> = {
  async chance({ page, shot, press, there, live, wait, say }) {
    await shot('start');
    await page.evaluate(() => scrollTo(0, 9999));
    await shot('start-below');
    // A drawn planet, the same one each time, so that a fault can be looked for.
    await page.evaluate(() => {
      const card = document.querySelector<HTMLAnchorElement>('[data-place="kura"]')!;
      card.href = card.href.replace(/planet=r\d+/, 'planet=r48213').replace(/seed=\d+/, 'seed=77');
    });
    say(await page.locator('[data-place="kura"]').getAttribute('href') ?? '');
    await page.locator('[data-place="kura"]').click();
    await wait(1);
    await shot('wait-1s');
    await wait(5);
    await shot('wait-6s');
    await live();
    await shot('live');
    for (let i = 0; i < 9; i += 1) {
      await wait(3);
      await shot('comes');
    }
    await there();
    await shot('there');
    await press('button.play');
    await wait(10);
    await shot('years');
    await press('button.play');
    await press(down);
    await wait(4);
    await shot('to-window');
    await there();
    await wait(2);
    await shot('window');
  },
  async maren({ page, shot, press, there, live, wait }) {
    await page.locator('[data-place="maren"]').click();
    await wait(1);
    await shot('wait');
    await live();
    await shot('live');
    await wait(4);
    await shot('way');
    await there();
    await shot('town');
    await press(down);
    await there();
    await wait(2);
    await shot('window');
    for (let i = 0; i < 2; i += 1) {
      await press('button[aria-label^="Another window"]');
      await wait(1.5);
      await shot('turn');
      await there();
      await wait(2);
      await shot('another');
    }
    await press(eyes);
    await wait(0.8);
    await shot('eyes-open');
    await press('button[data-tool="heat"]');
    await wait(3);
    await shot('heat');
    await press(eyes);
    await wait(0.6);
    await press('button[data-tool="day"]');
    await wait(2);
    await page.keyboard.press('KeyH');
    await wait(4);
    await shot('hill');
  },
  async mars({ page, shot, press, there, live, wait }) {
    await page.locator('[data-place="mars"]').click();
    await live();
    await wait(5);
    await shot('way');
    await there();
    await shot('town');
    await page.mouse.move(756, 480);
    for (let i = 0; i < 30; i += 1) {
      await page.mouse.wheel(0, -160);
      await page.waitForTimeout(60);
    }
    await wait(2);
    await shot('street');
    await press(eyes);
    await wait(0.6);
    await press('button[data-tool="stores"]');
    await wait(3);
    await shot('stores');
    await press(eyes);
    await wait(0.6);
    await press('button[data-tool="ground"]');
    await wait(3);
    await shot('ground');
    await press(eyes);
    await wait(0.6);
    await press('button[data-tool="day"]');
    await wait(1);
    await press(down);
    await there();
    await wait(2);
    await shot('window');
    await press('button[aria-label^="Another window"]');
    await wait(1.2);
    await shot('turn');
    await there();
    await wait(2);
    await shot('another');
  },
};
