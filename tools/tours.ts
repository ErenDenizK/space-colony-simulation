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
    for (let i = 0; i < 3; i += 1) {
      await wait(3);
      await shot('comes');
    }
  },
};
