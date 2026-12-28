/**
 * One visit to a built page, as somebody would make it who opens it for the first time: with a mouse and keys,
 * from the empty address to a street, through a hundred years, and back again on another day.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as playwright from 'playwright';
import type { BrowserContext, CDPSession, Page } from 'playwright';
import type {} from '../../src/app/main.ts';
import { causesOf, paceOf, type Freeze, type Step } from './numbers.ts';
import { GAP_MS, hideProbe, probeFor, type Flow, type Noted } from './probe.ts';
import { hotIn, namerFor, type Profile } from './profile.ts';
import { serveBuild, type Road, type Served } from './serve.ts';

export type Engine = 'chromium' | 'webkit';
/** Sizes of a page on Eren's two computers, in points, with pixels for each. */
export const DEVICES = {
  laptop: { width: 1512, height: 860, sharpness: 2, touch: false },
  tablet: { width: 1194, height: 790, sharpness: 2, touch: true },
} as const;
export type Device = keyof typeof DEVICES;

export interface Wish {
  /** The folder of the build. */
  build: string;
  engine: Engine;
  device: Device;
  /** More of the address, such as `ui=edges`. */
  query: string;
  /** Whether nothing is drawn, because the processor would have to do it. */
  isBlind: boolean;
  /** Whether a profile says which places in the code filled each gap. It makes everything a little slower. */
  profiles: boolean;
  road?: Road;
  /** Only the first steps of the walk, up to this one. */
  until?: string;
}

export interface Visited {
  card: string;
  browser: string;
  steps: Step[];
  freezes: Freeze[];
  /** The largest images on the card, at the step after which there was the most. */
  largest: Noted['largest'];
  /** What the page or the server complained about, and steps that did not come to their end. */
  troubles: string[];
}

type FlowWindow = Window & { flow: Flow };

/** Longest wait for each thing in the walk, in milliseconds. */
const PATIENCE = { world: 120_000, colony: 180_000, way: 90_000, key: 10_000 };
/** The visitor looks at what has come for so long. Whatever still loads then belongs to the step. */
const LOOKS = 1500;

/** What a face calls its keys. A key that is out of sight is pressed all the same, as by a keyboard. */
interface Keys {
  world: (name: string) => string;
  /** What has to be pressed first while a colony is there. */
  toWorlds: string[];
  main: string;
  play: string;
  year: string;
  space: string;
  down: string;
  panels: string[];
}
const KEYS: Record<'sheet' | 'edges', Keys> = {
  sheet: {
    world: (name) => `.switcher button:has-text("${name}")`,
    toWorlds: [],
    main: 'footer button.main',
    play: 'button.play',
    year: 'input[aria-label="Year"]',
    // The words on it change with the ships, and its place does not.
    space: 'footer .others button:first-child',
    down: 'footer button.main',
    panels: ['Planet', 'Colony', 'Story'].map((name) => `.tabs button:has-text("${name}")`),
  },
  edges: {
    world: (name) => `.globe-key[aria-label*="${name}"]`,
    toWorlds: ['button.world-key', 'button:has-text("Another world")'],
    main: '.landing button.main',
    play: 'button.play',
    year: 'input[aria-label="Year"]',
    space: 'button[data-scale="planet"]',
    down: 'button[data-scale="window"]',
    panels: [
      'button:has-text("Life")',
      'button:has-text("Needs")',
      'button[data-open="eyes"]',
      'button[data-open="compare"]',
    ],
  },
};

/** The names of all steps in their order. */
export const STEPS = [
  ...['open', 'another world', 'land', 'first days', 'to a street', 'walk', 'turn'],
  ...['ten years', 'a hundred years', 'up to space', 'down to a window', 'panels'],
  ...['a third world', 'back again', 'second visit'],
];

/** Makes the visit. `tell` hears of each step as it ends. */
export async function walk(wish: Wish, tell: (step: Step) => void = () => {}): Promise<Visited> {
  const served = await serveBuild(wish.build, wish.road);
  const profile = mkdtempSync(join(tmpdir(), 'flow-'));
  const visitor = new Visitor(wish, served, profile, tell);
  try {
    return await visitor.visit();
  } finally {
    await visitor.leave();
    served.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

class Visitor {
  private readonly wish: Wish;
  private readonly served: Served;
  /** The folder of the browser, which keeps what it has loaded and the programs of the card. */
  private readonly folder: string;
  private readonly tell: (step: Step) => void;
  private readonly keys: Keys;
  private readonly nameOf: ReturnType<typeof namerFor>;
  private readonly result: Visited = {
    card: '',
    browser: '',
    steps: [],
    freezes: [],
    largest: [],
    troubles: [],
  };
  private context: BrowserContext | null = null;
  private page!: Page;
  private devtools: CDPSession | null = null;

  constructor(wish: Wish, served: Served, folder: string, tell: (step: Step) => void) {
    this.wish = wish;
    this.served = served;
    this.folder = folder;
    this.tell = tell;
    this.keys = KEYS[/(^|&)ui=edges/.test(wish.query) ? 'edges' : 'sheet'];
    this.nameOf = namerFor(wish.build);
  }

  async leave(): Promise<void> {
    await this.context?.close();
    this.context = null;
  }

  /** Opens a browser that knows what the last one in the same folder has kept. */
  private async enter(): Promise<void> {
    const { wish, folder } = this;
    const { width, height, sharpness, touch } = DEVICES[wish.device];
    const isMac = process.platform === 'darwin';
    const isChromium = wish.engine === 'chromium';
    const software = [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ];
    this.context = await playwright[wish.engine].launchPersistentContext(folder, {
      viewport: { width, height },
      deviceScaleFactor: sharpness,
      hasTouch: touch,
      ...(isMac && isChromium ? { channel: 'chrome' } : {}),
      args: isChromium && !isMac ? software : [],
    });
    this.page = this.context.pages()[0] ?? (await this.context.newPage());
    this.page.setDefaultTimeout(PATIENCE.world);
    this.page.on('pageerror', ({ message }) => this.complain(`page error: ${message}`));
    this.page.on('console', (message) => {
      // The server itself says which files are missing.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource'))
        this.complain(`error: ${message.text().slice(0, 300)}`);
    });
    // The browser stands in for a tablet with a single finger, and no tablet feels only one.
    if (DEVICES[wish.device].touch)
      await this.page.addInitScript(() =>
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }),
      );
    await this.page.addInitScript(hideProbe, probeFor(wish.isBlind));
    this.devtools = isChromium ? await this.context.newCDPSession(this.page) : null;
    if (wish.profiles && this.devtools) {
      await this.devtools.send('Profiler.enable');
      await this.devtools.send('Profiler.setSamplingInterval', { interval: 500 });
    }
    this.result.browser = this.context.browser()?.version() ?? wish.engine;
  }

  private complain(words: string): void {
    const { troubles } = this.result;
    if (troubles.length < 20 && !troubles.includes(words)) troubles.push(words);
  }

  // -------------------------------------------------------------------------
  // A step

  /**
   * Does something, waits until it is through, looks at it for a moment, and notes what that was like.
   * A step that does not come to its end is noted as well, and the visit goes on.
   */
  private async step(
    name: string,
    does: () => Promise<unknown>,
    { isWorld = false, opens = false } = {},
  ): Promise<void> {
    const { served, wish, devtools, result } = this;
    const before = { ...served.sent };
    const isProfiled = wish.profiles && devtools !== null;
    if (isProfiled) await devtools.send('Profiler.start');
    if (!opens)
      await this.page.evaluate(
        ([step, leaves]) => (window as never as FlowWindow).flow.begin(step, leaves),
        [name, isWorld] as const,
      );
    try {
      await does();
      if (isWorld || opens) await this.untilComplete();
      await this.page.waitForTimeout(LOOKS);
      await this.untilLoaded();
    } catch (error) {
      this.complain(`${name}: ${String(error).split('\n')[0]!.slice(0, 200)}`);
    }
    const noted = await this.page.evaluate(() => (window as never as FlowWindow).flow.noted());
    let profile: Profile | null = null;
    let synced = 0;
    if (isProfiled) {
      synced = await this.page.evaluate(() => (window as never as FlowWindow).flow.flowSync());
      ({ profile } = (await devtools.send('Profiler.stop')) as { profile: Profile });
    }
    const made = this.stepFrom(name, noted, before, await this.heap(), isWorld || opens);
    if (result.steps.every(({ cardMegabytes }) => cardMegabytes < made.cardMegabytes))
      result.largest = noted.largest;
    result.steps.push(made);
    for (const gap of noted.gaps) {
      const freeze: Freeze = {
        ...{ step: name, after: Math.max(0, gap.at - noted.began), ms: gap.ms },
        causes: causesOf(gap, noted.tasks),
      };
      if (profile) {
        const { self, whole } = hotIn(profile, synced, gap.at, gap.at + gap.ms, this.nameOf);
        // First the ways, which say what the work was for, and then where the time went.
        const ways = whole.filter(({ name: own }) => own.includes('src/'));
        freeze.hot = [
          ...ways.slice(0, 30),
          ...self.slice(0, 6).map((one) => ({ ...one, name: `self ${one.name}` })),
        ];
      }
      result.freezes.push(freeze);
    }
    this.tell(made);
  }

  private stepFrom(
    name: string,
    noted: Noted,
    before: Served['sent'],
    heapMegabytes: number | null,
    isWorld: boolean,
  ): Step {
    const { sent } = this.served;
    const { began, first, complete, origin } = noted;
    // A world is whole once its last file has come, if that is later than its last program.
    const loaded = sent.requests > before.requests ? sent.last - origin : 0;
    const whole = complete === null ? null : Math.max(complete, loaded);
    const answers = noted.answers.map(({ ms }) => ms);
    return {
      name,
      firstSeconds: isWorld && first !== null ? (first - began) / 1000 : null,
      completeSeconds: isWorld && whole !== null ? (whole - began) / 1000 : null,
      answer: answers.length > 0 ? Math.max(...answers) : null,
      ...paceOf(noted.frames, GAP_MS),
      megabytes: (sent.bytes - before.bytes) / 1e6,
      requests: sent.requests - before.requests,
      heapMegabytes,
      cardMegabytes: (noted.textures + noted.buffers) / 1e6,
    };
  }

  /** What the page holds in memory, with the arrays that lie beside its objects. Workers are not in it. */
  private async heap(): Promise<number | null> {
    if (!this.devtools) return null;
    const { usedSize, backingStorageSize = 0 } = (await this.devtools.send(
      'Runtime.getHeapUsage',
    )) as { usedSize: number; backingStorageSize?: number };
    return (usedSize + backingStorageSize) / 1e6;
  }

  // -------------------------------------------------------------------------
  // What a visitor waits for, and does

  private untilComplete(): Promise<unknown> {
    return this.page.waitForFunction(
      () => (window as never as FlowWindow).flow.noted().complete !== null,
      undefined,
      { timeout: PATIENCE.world, polling: 250 },
    );
  }

  /** Waits until no file has been on its way for a moment. */
  private async untilLoaded(): Promise<void> {
    const { sent } = this.served;
    const until = Date.now() + PATIENCE.world;
    while ((sent.under > 0 || Date.now() - sent.last < 500) && Date.now() < until)
      await this.page.waitForTimeout(100);
  }

  private until(what: () => boolean, timeout: number): Promise<unknown> {
    return this.page.waitForFunction(what, undefined, { timeout, polling: 100 });
  }

  /**
   * Presses a key of the page with the mouse, or from the keyboard's side if it is out of sight. It never waits
   * for the page to hold still, because a page with three pictures in a second would be asked twice.
   */
  private async press(selector: string): Promise<void> {
    const key = this.page.locator(selector).first();
    const place = await key.evaluate(
      (node) => {
        node.scrollIntoView({ block: 'nearest' });
        const { left, top, width, height } = node.getBoundingClientRect();
        const [x, y] = [left + width / 2, top + height / 2];
        return width > 0 && node.contains(document.elementFromPoint(x, y)) ? { x, y } : null;
      },
      undefined,
      { timeout: PATIENCE.key },
    );
    if (place) await this.page.mouse.click(place.x, place.y);
    else await key.evaluate((node) => (node as HTMLElement).click());
  }

  /** Lets the years pass, or stops them. */
  private async letYearsPass(wanted: boolean): Promise<void> {
    const isPassing = await this.page.evaluate(() => window.page.visit.playing);
    if (isPassing !== wanted) await this.press(this.keys.play);
  }

  /** Presses on the line of years at a share of it. */
  private async toYear(share: number): Promise<void> {
    const box = await this.page.locator(this.keys.year).first().boundingBox();
    if (!box) throw new Error('There is no line of years.');
    await this.page.mouse.click(box.x + box.width * share, box.y + box.height / 2);
  }

  /** Where nothing lies over the picture, and the town is in the middle of it. */
  private middle(): Promise<{ x: number; y: number }> {
    return this.page.evaluate(() => {
      const { left, bottom } = window.page.face.covered();
      return { x: (innerWidth * (1 + left)) / 2, y: (innerHeight * (1 - bottom)) / 2 };
    });
  }

  private async hold(key: string, ms: number): Promise<void> {
    await this.page.keyboard.down(key);
    await this.page.waitForTimeout(ms);
    await this.page.keyboard.up(key);
  }

  private wants(name: string): boolean {
    const { until } = this.wish;
    return until === undefined || STEPS.indexOf(name) <= STEPS.indexOf(until);
  }

  async visit(): Promise<Visited> {
    const { keys, served, wish, result } = this;
    // One luck for all, so that two builds show the same colony.
    const address = `${served.url}?seed=7${wish.query && `&${wish.query}`}`;
    await this.enter();
    const { page } = this;
    await this.step('open', () => page.goto(address), { opens: true });
    result.card = await page.evaluate(() => {
      const gl = document.querySelector('canvas')!.getContext('webgl2')!;
      const more = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(more ? more.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
    const world = (name: string) => async (): Promise<void> => {
      if (await page.evaluate(() => window.page.visit.run !== null))
        for (const key of keys.toWorlds) {
          await this.press(key);
          await this.page.waitForTimeout(500);
        }
      await this.press(keys.world(name));
    };
    const stands = (): Promise<unknown> =>
      this.until(() => !window.page.visit.isTravelling, PATIENCE.way);
    const later: [string, () => Promise<unknown>, { isWorld?: boolean }?][] = [
      ['another world', world('Mars'), { isWorld: true }],
      [
        'land',
        async () => {
          await this.press(keys.main);
          await this.until(
            () => window.page.visit.run !== null && !window.page.visit.running,
            PATIENCE.colony,
          );
        },
      ],
      [
        'first days',
        async () => {
          // To a window, back to the hill, and then the years begin.
          await this.until(
            () => window.page.visit.playing && !window.page.visit.isTravelling,
            PATIENCE.way,
          );
          await page.waitForTimeout(8000);
        },
      ],
      [
        'to a street',
        async () => {
          await this.letYearsPass(false);
          const { x, y } = await this.middle();
          await page.mouse.move(x, y);
          for (let i = 0; i < 60; i += 1) {
            if (await page.evaluate(() => window.page.view.camera.at.size < 25)) break;
            await page.mouse.wheel(0, -160);
            await page.waitForTimeout(60);
          }
        },
      ],
      [
        'walk',
        async () => {
          for (const [key, ms] of [
            ['KeyW', 3000],
            ['KeyD', 1500],
            ['KeyW', 2500],
          ] as const)
            await this.hold(key, ms);
        },
      ],
      [
        'turn',
        async () => {
          const { x, y } = await this.middle();
          for (const way of [1, 1, -1, -1, 1, -1]) {
            await page.mouse.move(x - way * 300, y);
            await page.mouse.down({ button: 'right' });
            await page.mouse.move(x + way * 300, y + 30, { steps: 12 });
            await page.mouse.up({ button: 'right' });
          }
        },
      ],
      [
        'ten years',
        async () => {
          await page.keyboard.press('KeyH');
          await page.waitForTimeout(2500);
          await this.toYear(0.1);
          await this.letYearsPass(true);
          await page.waitForTimeout(8000);
        },
      ],
      [
        'a hundred years',
        async () => {
          await this.toYear(0.5);
          await page.waitForTimeout(2000);
          await this.toYear(0.995);
          await page.waitForTimeout(2000);
        },
      ],
      [
        'up to space',
        async () => {
          await this.press(keys.space);
          await stands();
        },
      ],
      [
        'down to a window',
        async () => {
          await this.press(keys.down);
          await stands();
        },
      ],
      [
        'panels',
        async () => {
          for (const panel of [...keys.panels, ...keys.panels]) {
            await this.press(panel);
            await page.waitForTimeout(500);
          }
        },
      ],
      ['a third world', world('Titan'), { isWorld: true }],
      ['back again', world('Mars'), { isWorld: true }],
    ];
    for (const [name, does, more] of later) if (this.wants(name)) await this.step(name, does, more);
    if (this.wants('second visit')) {
      // Another day: the browser was closed, and has kept what it wrote down.
      await this.leave();
      await this.enter();
      await this.step('second visit', () => this.page.goto(address), { opens: true });
    }
    for (const name of new Set(served.sent.missing)) this.complain(`not in the build: ${name}`);
    return result;
  }
}
