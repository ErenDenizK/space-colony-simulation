/**
 * Whoever comes for the first time cannot know that the eye is theirs. A small mouse low in the
 * middle, where the land is and a hand comes by, shows one thing at a time: to drag, to turn, and to
 * come nearer. Each is gone as soon as it has been done, in whatever order, and the last one for
 * good. It keeps silent while something else asks for an answer.
 *
 * Fingers know all of it from their maps, so nothing is said to them.
 */

import { make, svg } from '../dom.ts';
import type { Pane, Place } from '../frost/pane.ts';
import { BAR, GAP, INSET, isNarrow, type Room } from './room.ts';

type Step = 'moved' | 'turned' | 'nearer';

const WORDS: Record<Step, string> = {
  moved: 'Drag',
  turned: 'Turn',
  nearer: 'Come nearer',
};
const STEPS = Object.keys(WORDS) as Step[];
const KEYS: Readonly<Record<string, Step>> = {
  ...{ KeyW: 'moved', KeyA: 'moved', KeyS: 'moved', KeyD: 'moved' },
  ...{ KeyQ: 'turned', KeyE: 'turned' },
  ...{ Equal: 'nearer', Minus: 'nearer', NumpadAdd: 'nearer', NumpadSubtract: 'nearer' },
};

/** Where this device remembers what its visitor has done already. */
const MEMORY = 'eye-steps';
/** Way of the pointer that counts as a drag, in pixels. */
const DRAGGED = 24;
/** Milliseconds that the land has for itself before anything is said, and between two hints. */
const PATIENCE = 1600;
const BREATH = 500;

export class FirstSteps {
  private readonly pane: Pane;
  private readonly known: Set<Step>;
  private readonly listening = new AbortController();
  private shown: Step | null = null;
  /** From when on something may be said. */
  private from = Infinity;

  constructor(room: Room, canvas: HTMLElement) {
    this.pane = room.pane('piece');
    this.pane.node.setAttribute('role', 'status');
    this.known = matchMedia('(pointer: coarse)').matches ? new Set(STEPS) : remembered();
    if (this.isDone) return;
    this.watch(canvas);
  }

  private get isDone(): boolean {
    return this.known.size === STEPS.length;
  }

  private watch(canvas: HTMLElement): void {
    const { signal } = this.listening;
    const options = { signal, passive: true };
    let from: { x: number; y: number; step: Step } | null = null;
    canvas.addEventListener(
      'pointerdown',
      ({ button, shiftKey, ctrlKey, clientX: x, clientY: y }) => {
        const turns = button === 2 || shiftKey || ctrlKey;
        from = { x, y, step: turns ? 'turned' : 'moved' };
      },
      options,
    );
    // A hand that still holds the land is not told about the next thing.
    canvas.addEventListener(
      'pointerup',
      ({ clientX, clientY }) => {
        if (from && Math.hypot(clientX - from.x, clientY - from.y) > DRAGGED) this.learn(from.step);
        from = null;
      },
      options,
    );
    canvas.addEventListener('wheel', () => this.learn('nearer'), options);
    addEventListener(
      'keyup',
      ({ code, target }) => {
        const isWriting = target instanceof HTMLInputElement;
        if (KEYS[code] && !isWriting) this.learn(KEYS[code]);
      },
      options,
    );
  }

  private learn(step: Step): void {
    if (this.known.has(step)) return;
    this.known.add(step);
    remember(this.known);
    if (this.isDone) this.listening.abort();
  }

  /** Over the tools, and in a narrow window over the line of years as well. */
  private get place(): Place {
    const top = innerHeight - INSET - GAP - (isNarrow() ? BAR + GAP : 0);
    return { left: Math.round(innerWidth / 2), top, x: 0.5, y: 1 };
  }

  settle(): void {
    if (this.pane.isOpen) this.pane.follow(this.place);
  }

  /** Runs for every picture. `isQuiet` while the land is all that there is to look at. */
  advance(now: number, isQuiet: boolean): void {
    const { pane, shown } = this;
    if (this.isDone && !shown) return;
    if (!isQuiet || this.isDone) {
      if (shown) pane.vanish();
      this.shown = null;
      this.from = Infinity;
      return;
    }
    if (shown && !this.known.has(shown)) return;
    // The first one waits until the land has been seen, and each next one for a breath.
    if (this.from === Infinity) this.from = now + (shown ? BREATH : PATIENCE);
    if (now < this.from) return;
    this.from = Infinity;
    const next = STEPS.find((step) => !this.known.has(step))!;
    this.shown = next;
    pane.fill(
      make(
        'p',
        { class: `bar first-step ${next}` },
        mouse(next),
        make('span', { text: WORDS[next] }),
      ),
    );
    pane.stand(this.place);
  }
}

/** A mouse, with the part of it that does the thing in full white. */
function mouse(step: Step): SVGSVGElement {
  const node = svg('svg', { width: 18, height: 18, viewBox: '0 0 20 20', 'aria-hidden': 'true' });
  node.append(
    svg('path', {
      class: 'mouse',
      d: 'M10 2.6A4.4 4.4 0 0 1 14.4 7v6a4.4 4.4 0 0 1-8.8 0V7A4.4 4.4 0 0 1 10 2.6Z',
    }),
    svg('path', {
      class: `part ${step}`,
      d: {
        moved: 'M9.4 2.6V8.4H5.6V7A4.2 4.2 0 0 1 9.4 2.6Z',
        turned: 'M10.6 2.6V8.4H14.4V7A4.2 4.2 0 0 0 10.6 2.6Z',
        nearer: 'M9.2 5.2h1.6v4H9.2Z',
      }[step],
    }),
  );
  return node;
}

/** What is remembered here, or nothing where the browser keeps nothing. */
function remembered(): Set<Step> {
  try {
    const words = (localStorage.getItem(MEMORY) ?? '').split(' ');
    return new Set(STEPS.filter((step) => words.includes(step)));
  } catch {
    return new Set();
  }
}

function remember(known: ReadonlySet<Step>): void {
  try {
    localStorage.setItem(MEMORY, [...known].join(' '));
  } catch {
    // Full or refused. The next visit then begins with the same hints.
  }
}
