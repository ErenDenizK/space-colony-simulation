/**
 * One visit to a built page, as somebody would make it: with a mouse and keys, from the empty address through
 * two landings to a street, through a hundred years, and back again on another day.
 *
 * There are two kinds of visitors. For a `new card`, every program is new. One who `comes back` has seen the
 * same worlds before, on the same card, so there is a visit before this one that nobody measures.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as playwright from 'playwright';
import type { BrowserContext, CDPSession, Page } from 'playwright';
import type {} from '../../src/app/main.ts';
import type { Answered } from './answers.ts';
import {
  causesOf,
  paceOf,
  quantile,
  silentIn,
  usesIn,
  type Freeze,
  type Step,
  type VisitorKind,
} from './numbers.ts';
import { GAP_MS, hideProbe, probeFor, type FirstUse, type Flow, type Noted } from './probe.ts';
import { tellTrace } from './trace.ts';
import { hotIn, namerFor, type Profile } from './profile.ts';
import { countAt, serveBuild, type Road, type Served } from './serve.ts';
import { STEPS } from './steps.ts';

export type Engine = 'chromium' | 'webkit';
/** Sizes of a page on Eren's two computers, in points, with pixels for each. */
export const DEVICES = {
  laptop: { width: 1512, height: 860, sharpness: 2, touch: false },
  tablet: { width: 1194, height: 790, sharpness: 2, touch: true },
  'large-tablet': { width: 1376, height: 988, sharpness: 2, touch: true },
} as const;
export type Device = keyof typeof DEVICES;

export interface Wish {
  /** The folder of the build, or of a site with several, and the way from there to the page. */
  build: string;
  at?: string;
  /** Walks through a page that is out already, instead of a folder. */
  address?: string;
  engine: Engine;
  device: Device;
  visitor: VisitorKind;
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
  answers: Answered[];
  /** The largest images on the card, at the step after which there was the most. */
  largest: Noted['largest'];
  /** What the card did for the first time, by the time since the step began. Only with causes. */
  uses?: (FirstUse & { step: string })[];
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
  /** The way to the same world with other luck. */
  luck: string[];
  /** The key with the ways of seeing, and the one with the ways of stepping in, if the face has them. */
  eyes?: string;
  hands?: string;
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
    luck: ['button:has-text("Try other luck")'],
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
    luck: ['button.world-key', 'button:has-text("Other luck")'],
    eyes: 'button[data-open="eyes"]',
    hands: 'button[data-open="hands"]',
  },
};

/** The ways of seeing, the usual one last. */
const EYES = ['heat', 'stores', 'ground', 'day'];
/** Something that falls on everybody, and lays out the town anew. */
const DEED = 'storm';
/** Longer than a key has to be held until it does what nobody can undo, in milliseconds. */
const HELD = 1500;
/** A hand rests on a key for so long before it presses. What only comes with the hand is there by then. */
const RESTS = 500;
/** How long the visitor is away. */
const AWAY = 5000;

/** Makes the visit. `tell` hears of each step as it ends. */
export async function walk(wish: Wish, tell: (step: Step) => void = () => {}): Promise<Visited> {
  const { address, at = '', build, road } = wish;
  const served = address
    ? null
    : await serveBuild(build, {
        ...(road && { road }),
        // On GitHub, a site with several builds lies below the name of the project.
        ...(at && { path: '/space-colony-simulation/' }),
      });
  const profile = mkdtempSync(join(tmpdir(), 'flow-'));
  const visitor = new Visitor(wish, served, profile, tell);
  try {
    return await visitor.visit();
  } finally {
    await visitor.leave();
    served?.close();
    rmSync(profile, { recursive: true, force: true });
  }
}

class Visitor {
  private readonly wish: Wish;
  /** Our own server, or a count of what comes from another one. */
  private served!: Served;
  private readonly isOurs: boolean;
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
    answers: [],
    largest: [],
    troubles: [],
  };
  private context: BrowserContext | null = null;
  private page!: Page;
  private devtools: CDPSession | null = null;
  /** All programs of this walk belong together, and no other walk has met them. See `hideProbe`. */
  private readonly newness = 1e5 + Math.floor(Math.random() * 9e5);

  constructor(wish: Wish, served: Served | null, folder: string, tell: (step: Step) => void) {
    this.wish = wish;
    this.isOurs = served !== null;
    if (served) this.served = served;
    this.folder = folder;
    this.tell = tell;
    this.keys = KEYS[/(^|&)ui=edges/.test(wish.query) ? 'edges' : 'sheet'];
    this.nameOf = namerFor(join(wish.build, wish.at ?? ''));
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
    if (!this.isOurs) this.served = countAt(wish.address!, this.context);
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
    if (wish.query.includes('slowly'))
      await this.page.addInitScript(() => {
        const p = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
        const w = window as unknown as { slowly: boolean; slow: string[] };
        w.slowly = false;
        w.slow = [];
        const error = p.getError!;
        let program: object | null = null;
        const sources = new WeakMap<object, string>();
        const texts = new WeakMap<object, string>();
        const own = { ...{ use: p.useProgram!, attach: p.attachShader!, source: p.shaderSource! } };
        p.shaderSource = function (...a) { texts.set(a[0] as object, String(a[1])); return own.source.apply(this, a); };
        p.attachShader = function (...a) { const t = texts.get(a[1] as object) ?? ''; sources.set(a[0] as object, `${sources.get(a[0] as object) ?? ''} ${t.length}:${(t.match(/#define [A-Z_]+/g) ?? []).slice(0, 12).join(' ').replaceAll('#define ', '')}`); return own.attach.apply(this, a); };
        p.useProgram = function (...a) { program = a[0] as object; return own.use.apply(this, a); };
        const tried = new WeakMap<object, string>();
        const state = (gl: WebGL2RenderingContext): string => {
          const g = gl as unknown as Record<string, number>;
          const names = ['CULL_FACE', 'CULL_FACE_MODE', 'FRONT_FACE', 'SAMPLE_ALPHA_TO_COVERAGE', 'SAMPLE_COVERAGE', 'POLYGON_OFFSET_FILL', 'DEPTH_TEST', 'DEPTH_FUNC', 'DEPTH_WRITEMASK', 'STENCIL_TEST', 'BLEND', 'BLEND_SRC_RGB', 'BLEND_DST_RGB', 'BLEND_SRC_ALPHA', 'BLEND_DST_ALPHA', 'BLEND_EQUATION_RGB', 'RASTERIZER_DISCARD', 'SCISSOR_TEST', 'DITHER', 'DRAW_BUFFER0', 'DRAW_BUFFER1', 'SAMPLES', 'DEPTH_BITS', 'STENCIL_BITS', 'RED_BITS', 'COLOR_WRITEMASK', 'ELEMENT_ARRAY_BUFFER_BINDING'];
          const words = names.map((one) => { const v = gl.getParameter(g[one]!) as unknown; return `${one}=${v !== null && typeof v === 'object' ? (Array.isArray(v) ? v.join('') : 'there') : String(v)}`; });
          for (let i = 0; i < 16; i += 1) {
            const on = gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED) as boolean;
            words.push(`a${i}=${on ? [gl.VERTEX_ATTRIB_ARRAY_SIZE, gl.VERTEX_ATTRIB_ARRAY_TYPE, gl.VERTEX_ATTRIB_ARRAY_NORMALIZED, gl.VERTEX_ATTRIB_ARRAY_STRIDE, gl.VERTEX_ATTRIB_ARRAY_DIVISOR, gl.VERTEX_ATTRIB_ARRAY_INTEGER].map((k) => String(gl.getVertexAttrib(i, k))).join('/') + '/' + String(gl.getVertexAttribOffset(i, gl.VERTEX_ATTRIB_ARRAY_POINTER)) : 'off'}`);
          }
          return words.join(' ');
        };
        (window as unknown as { tellTried: unknown }).tellTried = 0;
        for (const name of ['drawElementsInstanced', 'drawElements']) {
          const was = p[name]!;
          p[name] = function (...a) {
            const gl = this as unknown as WebGL2RenderingContext;
            const box = gl.getParameter(gl.VIEWPORT) as Int32Array;
            if (box[2] === 8 && program) { const t = performance.now(); const out = was.apply(this, a); error.call(this); tried.set(program, `${name} ${a.join()} took ${(performance.now() - t).toFixed(0)} ${state(gl)}`); return out; }
            return was.apply(this, a);
          };
        }
        for (const name of ['clear', 'drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'texStorage2D', 'texStorage3D', 'generateMipmap', 'blitFramebuffer', 'bufferData', 'bufferSubData', 'texSubImage2D', 'texSubImage3D', 'texImage2D', 'renderbufferStorageMultisample', 'invalidateFramebuffer', 'useProgram', 'checkFramebufferStatus', 'getProgramParameter', 'clearBufferfv', 'framebufferTexture2D']) {
          const was = p[name]!;
          p[name] = function (...a) {
            if (!w.slowly) return was.apply(this, a);
            error.call(this);
            const t = performance.now();
            const out = was.apply(this, a);
            error.call(this);
            const ms = performance.now() - t;
            if (ms > 25 && name.startsWith('draw') && program) {
              const [now, before] = [state(this as unknown as WebGL2RenderingContext), tried.get(program) ?? 'NEVER TRIED'];
              const had = new Set(before.split(' '));
              w.slow.push(`   differs: ${now.split(' ').filter((one) => !had.has(one)).join(' ')} || tried: ${before.slice(0, before === 'NEVER TRIED' ? 20 : 60)} || ${before.split(' ').filter((one) => !now.split(' ').includes(one)).join(' ').slice(0, 500)}`);
            }
            if (ms > 6) w.slow.push(`${Math.round(t)} ${ms.toFixed(0)} ms ${name} ${a.map((one) => (typeof one === 'object' ? '' : String(one))).join(',')} ${program ? sources.get(program) : ''}`.slice(0, 330));
            return out;
          };
        }
      });
    await this.page.addInitScript(hideProbe, probeFor(wish.isBlind, wish.profiles, this.newness));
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
    { isWorld = false, opens = false, lands = false } = {},
  ): Promise<void> {
    const { wish, devtools, result } = this;
    const before = { ...this.served.sent };
    const isProfiled = wish.profiles && devtools !== null;
    if (isProfiled) await devtools.send('Profiler.start');
    const asked = /trace=([\w-]+)/.exec(wish.query)?.[1]?.split('-') ?? [];
    const traces = asked.includes(name.split(' ').pop()!);
    const browser = this.page.context().browser()!;
    if (traces)
      await browser.startTracing(this.page, {
        path: '/tmp/flow-trace.json',
        categories: ['gpu', 'gpu.angle', 'viz', 'disabled-by-default-gpu.service', 'disabled-by-default-gpu.decoder', 'disabled-by-default-gpu.angle', '__metadata'],
      } as never);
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
    if (traces) {
      await browser.stopTracing();
      try {
        tellTrace('/tmp/flow-trace.json', name);
      } catch (error) {
        console.log(`TRACE failed: ${String(error)}`);
      }
    }
    let profile: Profile | null = null;
    let synced = 0;
    if (isProfiled) {
      synced = await this.page.evaluate(() => (window as never as FlowWindow).flow.flowSync());
      ({ profile } = (await devtools.send('Profiler.stop')) as { profile: Profile });
    }
    const made = this.stepFrom(name, noted, before, await this.heap(), isWorld || opens, lands);
    if (result.steps.every(({ cardMegabytes }) => cardMegabytes < made.cardMegabytes))
      result.largest = noted.largest;
    result.steps.push(made);
    result.answers.push(...noted.answers);
    if (wish.profiles)
      result.uses = [
        ...(result.uses ?? []),
        ...noted.uses.map((one) => ({ ...one, step: name, at: one.at - noted.began })),
      ];
    for (const gap of noted.gaps) {
      const freeze: Freeze = {
        ...{ step: name, after: Math.max(0, gap.at - noted.began), ms: gap.ms },
        isBehind: gap.isBehind ?? false,
        causes: causesOf(gap, noted.tasks),
        ...(noted.uses.length > 0 && { uses: usesIn(gap, noted.uses) }),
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
    lands: boolean,
  ): Step {
    const { sent } = this.served;
    const { began, first, complete, still, arrived, origin } = noted;
    // A world is whole once its last file has come, if that is later than its last program.
    const loaded = sent.requests > before.requests ? sent.last - origin : 0;
    const whole = complete === null ? null : Math.max(complete, loaded);
    const answers = noted.answers.map(({ ms }) => ms);
    // The last click before the town is the wish for it.
    const wished = noted.answers.filter(({ kind, at }) => kind === 'click' && at < (arrived ?? 0));
    return {
      name,
      firstSeconds: isWorld && first !== null ? (first - began) / 1000 : null,
      completeSeconds: isWorld && whole !== null ? (whole - began) / 1000 : null,
      still: isWorld && first !== null ? Math.min(still ?? first, first) - began : null,
      silent: isWorld && first !== null ? silentIn(began, noted.signs, first) : null,
      arrives: lands && arrived !== null ? arrived - (wished.at(-1)?.at ?? began) : null,
      answer: answers.length > 0 ? Math.max(...answers) : null,
      behind: Math.max(0, ...noted.behind),
      ...paceOf(noted.frames, GAP_MS),
      sharpness: quantile(noted.sharpness, 0.5),
      coarsest: noted.sharpness.length > 0 ? Math.min(...noted.sharpness) : 0,
      megabytes: (sent.bytes - before.bytes) / 1e6,
      requests: sent.requests - before.requests,
      heapMegabytes,
      cardMegabytes: (noted.textures + noted.buffers) / 1e6,
    };
  }

  /**
   * What the page holds in memory, with the arrays that lie beside its objects. Whatever nobody needs any more
   * is thrown away first. Workers are not in it.
   */
  private async heap(): Promise<number | null> {
    if (!this.devtools) return null;
    await this.devtools.send('HeapProfiler.collectGarbage');
    const { usedSize, backingStorageSize = 0 } = (await this.devtools.send(
      'Runtime.getHeapUsage',
    )) as { usedSize: number; backingStorageSize?: number };
    return (usedSize + backingStorageSize) / 1e6;
  }

  // -------------------------------------------------------------------------
  // What a visitor waits for, and does

  private untilComplete(): Promise<unknown> {
    return this.page.waitForFunction(
      () => (window as never as FlowWindow).flow.isComplete(),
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
  private async press(selector: string, heldMs = 0): Promise<void> {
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
    if (!place) {
      await key.evaluate((node) => (node as HTMLElement).click());
      return;
    }
    const { mouse } = this.page;
    await mouse.move(place.x, place.y);
    await this.page.waitForTimeout(RESTS);
    await mouse.click(place.x, place.y, { delay: heldMs });
  }

  /** Waits until a colony has landed that was not there before. */
  private async untilLanded(): Promise<void> {
    // The page needs a moment to say that it is under way.
    await this.page.waitForTimeout(100);
    await this.until(
      () => window.page.visit.run !== null && !window.page.visit.running,
      PATIENCE.colony,
    );
    await this.untilThere();
  }

  /** Waits until the eye has come to where it was going. */
  private untilThere(): Promise<unknown> {
    return this.until(() => !window.page.visit.isTravelling, PATIENCE.way);
  }

  /** Puts another page in front, or takes it away. */
  private cover(isCovered: boolean): Promise<void> {
    return this.page.evaluate(
      (wanted) => (window as never as FlowWindow).flow.cover(wanted),
      isCovered,
    );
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

  /** The visit before, in which the card learns what this walk will draw with. Nobody measures it. */
  private async comeBefore(address: string): Promise<void> {
    await this.enter();
    const { page } = this;
    await page.goto(address);
    const arrives = async (): Promise<void> => {
      await this.untilComplete();
      await this.until(
        () => !document.documentElement.classList.contains('arriving'),
        PATIENCE.world,
      );
      await page.waitForTimeout(LOOKS);
    };
    await arrives();
    for (const name of ['Mars', 'Titan']) {
      await page.evaluate(() => (window as never as FlowWindow).flow.begin('before', true));
      await this.press(this.keys.world(name));
      await arrives();
    }
    await this.leave();
  }

  async visit(): Promise<Visited> {
    const { keys, wish, result } = this;
    // One luck for all, so that two builds show the same colony.
    const address = new URL(wish.at ?? '', this.isOurs ? this.served.url : wish.address);
    address.search = `seed=7${wish.query && `&${wish.query}`}`;
    if (wish.visitor === 'comes back') await this.comeBefore(address.href);
    await this.enter();
    const { page } = this;
    await this.step('open', () => page.goto(address.href), { opens: true });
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
    const { eyes, hands } = keys;
    const { width, height, touch } = DEVICES[wish.device];
    // A tablet is turned, and a window on a laptop is made narrower.
    const turned = touch ? { width: height, height: width } : { width: 900, height };
    const later: [string, () => Promise<unknown>, { isWorld?: boolean; lands?: boolean }?][] = [
      [
        'land on Maren',
        async () => {
          await this.press(keys.main);
          await this.untilLanded();
        },
        { lands: true },
      ],
      [
        'another luck',
        async () => {
          await this.letYearsPass(false);
          for (const key of keys.luck) {
            await this.press(key);
            await page.waitForTimeout(300);
          }
          await this.untilLanded();
        },
        { lands: true },
      ],
      ...(hands
        ? [
            [
              'a deed',
              async () => {
                await this.letYearsPass(false);
                await this.toYear(0.2);
                await page.waitForTimeout(1500);
                const before = await page.evaluate(() => window.page.visit.run!.deeds.length);
                await this.press(hands);
                await page.waitForTimeout(800);
                await this.press(`button[data-tool="${DEED}"]`, HELD);
                await page.waitForFunction(
                  (count) => window.page.visit.run!.deeds.length > count,
                  before,
                  { timeout: PATIENCE.colony, polling: 100 },
                );
                await this.letYearsPass(true);
                await page.waitForTimeout(3000);
              },
            ] as [string, () => Promise<unknown>],
          ]
        : []),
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
        { lands: true },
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
          await this.untilThere();
        },
      ],
      [
        'down to a window',
        async () => {
          await this.press(keys.down);
          await this.untilThere();
        },
      ],
      ...(eyes
        ? [
            [
              'each eye',
              async () => {
                for (const eye of EYES) {
                  await this.press(eyes);
                  await page.waitForTimeout(600);
                  await page.evaluate(() => ((window as unknown as { slowly: boolean }).slowly = true));
                  await this.press(`button[data-tool="${eye}"]`);
                  await page.waitForTimeout(2500);
                  const slow = await page.evaluate(() => { const w = window as unknown as { slowly: boolean; slow: string[] }; w.slowly = false; return w.slow.splice(0); });
                  console.log(`TRACE eye ${eye}: ${slow.length}`);
                  for (const one of slow.slice(0, 60)) console.log(`TRACE   ${one}`);
                }
              },
            ] as [string, () => Promise<unknown>],
          ]
        : []),
      [
        'panels',
        async () => {
          for (const panel of [...keys.panels, ...keys.panels]) {
            await this.press(panel);
            await page.waitForTimeout(500);
          }
        },
      ],
      [
        'turn the page',
        async () => {
          await page.setViewportSize(turned);
          await page.waitForTimeout(2000);
          await page.setViewportSize({ width, height });
        },
      ],
      [
        'away and back',
        async () => {
          await this.cover(true);
          await page.waitForTimeout(AWAY);
          await this.cover(false);
          await page.waitForTimeout(1500);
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
      await this.step('second visit', () => this.page.goto(address.href), { opens: true });
    }
    for (const name of new Set(this.served.sent.missing))
      this.complain(`not in the build: ${name}`);
    return result;
  }
}
