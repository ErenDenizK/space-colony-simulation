/**
 * Turns sound on in the built page as a visitor would, measures what that costs the pictures, and
 * checks that it plays only when it should.
 *
 *   node tools/listen-page.ts                     builds the page and visits Maren
 *   node tools/listen-page.ts --build <folder>    the same with a build that is there, and its maps
 *   node tools/listen-page.ts --planet titan      another world
 *   node tools/listen-page.ts --still 60          the town in another year
 *   node tools/listen-page.ts --at window         somebody's window, instead of over the town
 *
 * Three visits look at the same seconds of the same town: one that stays silent, one that turns
 * sound on, and one that does so under a profile. Nothing is drawn, because without a card the
 * processor would do that work and hide the rest. So the times are those of the main thread alone.
 * Whether a tab is hidden is only told to the page, as in `tools/flow.ts`.
 *
 * It needs two to three minutes after the build, and says how far it is. It ends with an error if a
 * check fails, or if turning sound on makes a picture wait for longer than 50 ms.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium, type Browser, type Page } from 'playwright';
import { build } from 'vite';
import type {} from '../src/app/main.ts';
import { causesOf } from './flow/numbers.ts';
import { hideProbe, probeFor, type Flow, type Noted } from './flow/probe.ts';
import { namerFor, type Profile } from './flow/profile.ts';
import { serveBuild } from './flow/serve.ts';
import { spansOf } from './listen-page/spans.ts';

const LIMIT_MS = 50;
/** How long the page settles before anything is pressed, and how long it is watched after that. */
const SETTLES_MS = 8_000;
const WATCHED_MS = 12_000;
/** Longer than sound takes to fade out and go to sleep. */
const FADES_MS = 1_200;
/** The quietest peak that counts as sound. -80 dB of full scale. */
const AUDIBLE = 1e-4;
const PATIENCE = 150_000;
const KEY = '.sound-key';

/** What the page tells about its own sound. */
interface Heard {
  contexts: AudioContext[];
  analysers: AnalyserNode[];
  /** Milliseconds of every call, by its name, with the moment at which it began. */
  calls: { name: string; at: number; ms: number }[];
}
type Watched = Window & { flow: Flow; heardOf: Heard };

/** Runs in the page before anything else, so it can use nothing from outside of itself. */
function listenIn(): void {
  const heardOf: Heard = { contexts: [], analysers: [], calls: [] };
  (window as never as Watched).heardOf = heardOf;
  const Context = window.AudioContext;
  const timed = <T>(name: string, does: () => T): T => {
    const at = performance.now();
    const result = does();
    heardOf.calls.push({ name, at, ms: performance.now() - at });
    return result;
  };
  window.AudioContext = class extends Context {
    constructor(options?: AudioContextOptions) {
      const at = performance.now();
      super(options);
      heardOf.calls.push({ name: 'new AudioContext', at, ms: performance.now() - at });
      heardOf.contexts.push(this);
    }
  };
  const { copyToChannel } = AudioBuffer.prototype;
  AudioBuffer.prototype.copyToChannel = function (...all) {
    timed('copyToChannel', () => copyToChannel.apply(this, all));
  };
  const connect = AudioNode.prototype.connect as (this: AudioNode, to: AudioNode) => AudioNode;
  AudioNode.prototype.connect = function (this: AudioNode, to: AudioNode) {
    if (to instanceof AudioDestinationNode) {
      const analyser = new AnalyserNode(to.context, { fftSize: 32_768 });
      connect.call(this, analyser);
      heardOf.analysers.push(analyser);
    }
    return connect.call(this, to);
  } as AudioNode['connect'];
}

const { values: words } = parseArgs({
  options: {
    build: { type: 'string' },
    planet: { type: 'string', default: 'maren' },
    still: { type: 'string', default: '30' },
    at: { type: 'string', default: 'town' },
  },
});
const address = `?ui=edges&planet=${words.planet}&settle=1&seed=1&still=${words.still}&hour=20`;
let failed = false;
function check(what: string, isTrue: boolean): void {
  failed ||= !isTrue;
  console.log(`${isTrue ? 'ok  ' : 'FAIL'} ${what}`);
}

const at: 'window' | 'town' = words.at === 'window' ? 'window' : 'town';

const made = words.build ? null : mkdtempSync(join(tmpdir(), 'listen-'));
const folder = resolve(words.build ?? made!);
if (made) {
  console.log('Building the page.');
  await build({
    root: resolve(import.meta.dirname, '..'),
    logLevel: 'error',
    build: { outDir: made, emptyOutDir: true, sourcemap: 'hidden' },
  });
}
const served = await serveBuild(folder);
const nameOf = namerFor(folder);
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});

/** Opens the town, and lets it settle until nothing of it is left to be made. */
async function arrive(from: Browser): Promise<Page> {
  const start = Date.now();
  const page = await from.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(PATIENCE);
  page.on('pageerror', ({ message }) => check(`the page complains: ${message}`, false));
  await page.addInitScript(hideProbe, probeFor(true, false, null));
  await page.addInitScript(listenIn);
  await page.goto(served.url + address);
  await page.waitForFunction(
    () => (window as Partial<Window>).page?.ready() && window.page.visit.run !== null,
    null,
    { timeout: PATIENCE, polling: 500 },
  );
  // An address like this one opens far above, where there is no air and nothing to hear.
  await page.evaluate((place) => window.page.visit.goTo(place), at);
  await page.waitForFunction(() => !window.page.visit.isTravelling, null, { polling: 500 });
  await page.waitForTimeout(SETTLES_MS);
  console.log(`\nThe town stood after ${((Date.now() - start) / 1000).toFixed(0)} s.`);
  await page.evaluate(() => {
    const { view } = window.page;
    const { calls } = (window as never as Watched).heardOf;
    const heard = view.heard.bind(view);
    view.heard = () => {
      const at = performance.now();
      const moment = heard();
      calls.push({ name: 'view.heard', at, ms: performance.now() - at });
      return moment;
    };
  });
  return page;
}

const contextOf = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => (window as never as Watched).heardOf.contexts.at(-1)?.state);
const pressed = (page: Page): Promise<string | null> =>
  page.locator(KEY).getAttribute('aria-pressed');
const callsOf = (page: Page): Promise<Heard['calls']> =>
  page.evaluate(() => (window as never as Watched).heardOf.calls);
const looks = async (page: Page): Promise<number> =>
  (await callsOf(page)).filter(({ name }) => name === 'view.heard').length;
/** Whether any file of sound has been asked for. */
const hasLoaded = (page: Page): Promise<boolean> =>
  page.evaluate(() =>
    performance.getEntriesByType('resource').some(({ name }) => /\/(sound|maker)-/.test(name)),
  );

/** Watches the page for some seconds, after the letter of sound or without it. */
async function watch(page: Page, turnsOn: boolean): Promise<Noted> {
  await page.evaluate(() => (window as never as Watched).flow.begin('sound'));
  if (turnsOn) await page.keyboard.press('m');
  await page.waitForTimeout(WATCHED_MS);
  return page.evaluate(() => (window as never as Watched).flow.noted());
}

function tell(name: string, { frames, tasks, gaps, began }: Noted): number {
  const after = (at: number): string => `${((at - began) / 1000).toFixed(1)} s`;
  const longest = Math.max(0, ...frames);
  const busy = loadavg()[0]!.toFixed(1);
  console.log(
    `\n${name}, with ${busy} jobs on ${availableParallelism()} cores: ${frames.length} pictures, the longest wait ${longest.toFixed(0)} ms, ` +
      `${tasks.length} long tasks` +
      tasks.map(({ at, ms }) => `, ${ms.toFixed(0)} ms after ${after(at)}`).join(''),
  );
  for (const gap of gaps)
    console.log(
      `  ${gap.ms.toFixed(0)} ms after ${after(gap.at)}: ` +
        causesOf(gap, tasks)
          .slice(0, 3)
          .map((cause) => `${cause.name} ${cause.ms.toFixed(0)}`)
          .join(', '),
    );
  return longest;
}

/** The loudest sample of the next seconds. */
const peakOf = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    const analyser = (window as never as Watched).heardOf.analysers.at(-1);
    if (!analyser) return 0;
    const samples = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let i = 0; i < 6; i += 1) {
      await new Promise((done) => setTimeout(done, 500));
      analyser.getFloatTimeDomainData(samples);
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    }
    return peak;
  });

async function visitInSilence(): Promise<number> {
  const page = await arrive(browser);
  check('off at first', (await pressed(page)) === 'false');
  const longest = tell('Without sound', await watch(page, false));
  const hasNone = (await contextOf(page)) === undefined && !(await hasLoaded(page));
  check('costs nothing before: no context, no file, no look', hasNone && !(await looks(page)));
  await page.evaluate((key) => {
    const node = document.querySelector<HTMLElement>(key)!;
    node.click();
    node.click();
  }, KEY);
  await page.waitForTimeout(FADES_MS * 2);
  check(
    'turned off while it loads: it loads, sleeps, and looks at nothing',
    (await hasLoaded(page)) &&
      (await contextOf(page)) === 'suspended' &&
      (await pressed(page)) === 'false' &&
      (await looks(page)) === 0,
  );
  await page.close();
  return longest;
}

async function visitWithSound(): Promise<number> {
  const page = await arrive(browser);
  const noted = await watch(page, true);
  const longest = tell('Turning sound on', noted);
  const calls = await callsOf(page);
  for (const name of new Set(calls.map((one) => one.name))) {
    const all = calls.filter((one) => one.name === name).map(({ ms }) => ms);
    const sum = all.reduce((total, ms) => total + ms, 0);
    const [first, ...others] = all;
    console.log(
      `  ${name}: ${all.length} times, ${sum.toFixed(1)} ms together, the first ` +
        `${first!.toFixed(1)}, the longest of the others ${Math.max(0, ...others).toFixed(1)}`,
    );
  }
  check('the letter M turns it on', (await pressed(page)) === 'true');
  check('the context runs', (await contextOf(page)) === 'running');
  const peak = await peakOf(page);
  check(`something is heard, up to ${(20 * Math.log10(peak)).toFixed(0)} dB`, peak > AUDIBLE);

  const cover = (isCovered: boolean): Promise<void> =>
    page.evaluate((is) => (window as never as Watched).flow.cover(is), isCovered);
  await cover(true);
  await page.waitForTimeout(FADES_MS);
  const before = await looks(page);
  check('hidden, it sleeps', (await contextOf(page)) === 'suspended');
  await page.waitForTimeout(FADES_MS);
  check('and looks at nothing', (await looks(page)) === before);
  await cover(false);
  await page.waitForTimeout(FADES_MS);
  check('seen again, it goes on', (await contextOf(page)) === 'running');
  check('and looks again', (await looks(page)) > before);

  await page.locator(KEY).click();
  await page.waitForTimeout(FADES_MS);
  const last = await looks(page);
  check('a click turns it off', (await pressed(page)) === 'false');
  check('then it sleeps', (await contextOf(page)) === 'suspended');
  await page.waitForTimeout(FADES_MS);
  check('and looks at nothing', (await looks(page)) === last);
  await page.close();
  return longest;
}

async function visitUnderProfile(): Promise<number> {
  const page = await arrive(browser);
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Profiler.enable');
  await devtools.send('Profiler.setSamplingInterval', { interval: 200 });
  await devtools.send('Profiler.start');
  await watch(page, true);
  const { profile } = (await devtools.send('Profiler.stop')) as { profile: Profile };
  const spans = spansOf(profile, nameOf);
  const sum = spans.reduce((total, { ms }) => total + ms, 0);
  console.log(`\nUnder a profile: ${sum.toFixed(0)} ms in the code of sound. The longest spans:`);
  const longest = [...spans].sort((a, b) => b.ms - a.ms);
  for (const { ms, parts } of longest.slice(0, 4))
    console.log(
      `  ${ms.toFixed(1)} ms: ` +
        parts
          .filter((part) => part.ms >= Math.max(0.5, ms / 20))
          .map((part) => `${part.name} ${part.ms.toFixed(1)}`)
          .join(', '),
    );
  await page.close();
  return longest[0]?.ms ?? 0;
}

try {
  const silent = await visitInSilence();
  const on = await visitWithSound();
  const own = await visitUnderProfile();
  console.log('');
  // A machine that is slow in silence says nothing about sound. Its own code then has the last word.
  check(
    `no picture waits for more than ${LIMIT_MS} ms: ${on.toFixed(0)}, and ${silent.toFixed(0)} in silence`,
    on <= Math.max(LIMIT_MS, silent),
  );
  check(`the code of sound never runs for so long: ${own.toFixed(0)} ms`, own <= LIMIT_MS);
} finally {
  await browser.close();
  served.close();
  if (made) rmSync(made, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
