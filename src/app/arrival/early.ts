/**
 * The first thing that runs. `tools/arrival/plugin.ts` writes it into the page file itself, with the
 * style and the list of still pictures, so it has to stay small and may import nothing large.
 */

import { freeAspect, onCanvas, orbitLens, placeOf, type Margins } from '../../view/orbit-view.ts';
import { faceIn } from '../faces.ts';
import type { Arrival } from './arrival.ts';
import { REACH, stillFor, type Still } from './stills.ts';

/** Filled in by the plugin. */
declare const STILLS: Record<string, Still>;
declare const FIRST: string;
/** Files that each face needs, by its name in the address. */
declare const AHEAD: Record<string, string[]>;

/** After so many seconds in one step, the line says that it takes long. */
const LONG_SECONDS = 8;
/** Milliseconds that the large scripts wait for the still picture at most. */
const MOST_FOR_PICTURE = 700;
/** Milliseconds in which the live picture fades in. The style knows the same number. */
const FADE_MS = 600;
const LOADING = 'Loading the simulation';
const NOT_LOADED =
  'The simulation could not be loaded. Check the connection and open the page again.';

const find = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

class Early implements Arrival {
  isUp = true;
  private still: Still | null = null;
  private margins: Margins = guessMargins();
  private readonly root = document.documentElement;
  readonly picture = find<HTMLImageElement>('first-picture');
  private readonly line = find('first-words');
  private readonly step = this.line.querySelector('b')!;
  private readonly after = this.line.querySelector('i')!;
  private promised = '';
  private note = '';
  private isLong = false;
  private hasFailed = false;
  private timer = 0;

  constructor() {
    addEventListener('resize', () => this.place());
  }

  /** Resolves when the still picture is there, if one belongs here, or after `most` milliseconds. */
  async firstPicture(most: number): Promise<void> {
    if (!this.still) return;
    const late = new Promise((done) => setTimeout(done, most));
    await Promise.race([this.picture.decode().catch(() => {}), late]);
  }

  /** Whether the first world is on its way, so that the visit itself says what goes wrong. */
  get hasBegun(): boolean {
    return this.step.textContent !== LOADING;
  }

  cover(world: string | null, slides = false): boolean {
    const { root, picture } = this;
    const wasUp = this.isUp;
    this.isUp = true;
    this.still = (world !== null && STILLS[world]) || null;
    root.classList.add('arriving');
    // The picture of a world that nobody waits for any more fades out below the words for the next one.
    const fades = wasUp && !this.still && !picture.hidden;
    picture.classList.toggle('goes', fades);
    if (!fades) picture.hidden = !this.still;
    if (this.still) {
      if (picture.getAttribute('src') !== this.still.url) picture.src = this.still.url;
      picture.classList.toggle('slides', slides);
    }
    // The words need their place without a picture as well.
    this.place();
    return this.still !== null;
  }

  hasStill(world: string): boolean {
    return world in STILLS;
  }

  say(step: string): void {
    if (!this.isUp || this.hasFailed || this.step.textContent === step) return;
    this.step.textContent = step;
    this.isLong = false;
    this.note = '';
    this.line.classList.remove('counts');
    this.write();
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.isLong = true;
      this.write();
    }, LONG_SECONDS * 1000);
  }

  count(step: string, { done, all }: { done: number; all: number | null }, note: string): void {
    this.say(step);
    if (this.hasFailed) return;
    this.note = note;
    this.line.style.setProperty('--done', `${all === null ? 0 : done / all}`);
    this.line.classList.add('counts');
    this.write();
  }

  fail(words: string): void {
    this.say(words);
    this.hasFailed = true;
    clearTimeout(this.timer);
    this.line.classList.add('failed');
    this.promise(null);
  }

  promise(words: string | null): void {
    this.promised = words ?? '';
    this.write();
  }

  private write(): void {
    const { isLong, promised, note, after } = this;
    const words = [note || (isLong && 'This machine needs longer for it.'), promised];
    after.textContent = words.filter(Boolean).join(' ');
  }

  fit(margins: Margins): void {
    const { margins: old } = this;
    if (
      old.left === margins.left &&
      old.right === margins.right &&
      old.top === margins.top &&
      old.bottom === margins.bottom
    )
      return;
    this.margins = { ...margins };
    this.place();
  }

  private place(): void {
    const { still, margins, picture, line } = this;
    const [wide, high] = [innerWidth, innerHeight];
    line.style.left = `${margins.left * 100}%`;
    line.style.right = `${margins.right * 100}%`;
    // The words stand in the dark: over the planet, or between it and the giant that rises there.
    const down = !still ? 0.42 : still.rising === null ? 0.08 : 0.37;
    line.style.top = `${(margins.top + (1 - margins.top - margins.bottom) * down) * 100}%`;
    if (!still) return;
    const lens = onCanvas(orbitLens(freeAspect(wide / high, margins), still.rising), margins);
    const { x, y, width, height } = placeOf(REACH, lens, wide, high);
    picture.style.cssText = `left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
  }

  leave(): Promise<void> {
    if (!this.isUp) return Promise.resolve();
    this.isUp = false;
    clearTimeout(this.timer);
    this.root.classList.remove('arriving');
    this.root.classList.add('arrived');
    setTimeout(() => {
      // Another world may have been chosen in the meantime.
      if (!this.isUp) this.picture.hidden = true;
      if (!this.isUp) this.promise(null);
    }, FADE_MS + 100);
    // Two pictures of the page later, the browser fades by itself, whatever the page does.
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  }

  give(): void {
    void this.leave();
  }
}

/** What the old face covers, and the others cover nothing. Its own numbers follow as soon as it is there. */
function guessMargins(): Margins {
  const none = { left: 0, right: 0, top: 0, bottom: 0 };
  if (faceIn(new URLSearchParams(location.search)) !== 'old') return none;
  if (matchMedia('(max-width: 760px) and (max-aspect-ratio: 1)').matches)
    return { ...none, bottom: 0.58 };
  const isLow = matchMedia('(max-height: 560px) and (min-aspect-ratio: 1)').matches;
  const sheet = isLow ? Math.min(376, Math.max(324, innerWidth * 0.44)) : 376;
  return { ...none, left: Math.min(0.6, sheet / innerWidth) };
}

const options = new URLSearchParams(location.search);
const arrival = new Early();
arrival.cover(stillFor(options, FIRST));
arrival.say(LOADING);
window.arrival = arrival;

const askAhead = (): void => {
  for (const file of AHEAD[faceIn(options)] ?? AHEAD.others ?? []) {
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    // The scripts that import them ask without a cookie of another site, and so must this.
    link.crossOrigin = '';
    link.href = file;
    document.head.append(link);
  }
};
// On a slow line, the scripts would push the small picture back by seconds.
void arrival.firstPicture(MOST_FOR_PICTURE).then(askAhead);

// Without its scripts, the page would stand there for ever and say that it is loading. `main.ts` says what
// it knows itself. This is the net below it, until the first world is on its way.
addEventListener(
  'error',
  ({ target }) => {
    const isScript = target instanceof HTMLScriptElement;
    if (arrival.isUp && (isScript || (target === window && !arrival.hasBegun)))
      arrival.fail(NOT_LOADED);
  },
  true,
);
addEventListener('unhandledrejection', () => {
  if (arrival.isUp && !arrival.hasBegun) arrival.fail(NOT_LOADED);
});
