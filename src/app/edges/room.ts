/**
 * The room in which all pieces of glass stand. It makes them, and it lets time pass for all of
 * them, so that every movement of the page follows one clock.
 */

import { isHeld } from '../fingers.ts';
import { Fade } from '../frost/fade.ts';
import { Pane } from '../frost/pane.ts';
import { advancePresses } from '../frost/press.ts';

/** Whether fingers press the keys. Then the keys are larger, and their signs stay as they are. */
export const HAS_FINGERS = isHeld();
/** Height and width of a key, in pixels. The style knows both. */
export const KEY = HAS_FINGERS ? 44 : 28;
/** Height of a piece at an edge. */
export const BAR = KEY + 2;
/** What the keys of time are wider where fingers press them. The style knows it as well. */
export const LONGER = HAS_FINGERS ? 108 : 0;
/** Distance between a piece and what opens out of it. */
export const GAP = 6;
/** Distance of the pieces from the edges of the window. */
const EDGE = 14;
/**
 * The same on each side. A tablet may have a bar of its own at an edge, or the line by which one goes
 * home, and nothing that can be pressed lies under them.
 */
export const edge = { left: EDGE, top: EDGE, right: EDGE, bottom: EDGE };
/** Distance to what belongs to the tablet. */
const BESIDE = 4;

/** Asks the browser again which parts of the window belong to the tablet. */
export function measureEdges(): void {
  const { style } = document.documentElement;
  const known = getComputedStyle(document.documentElement);
  for (const side of ['left', 'top', 'right', 'bottom'] as const) {
    const taken = parseFloat(known.getPropertyValue(`scroll-padding-${side}`)) || 0;
    edge[side] = Math.max(EDGE, taken > 0 ? taken + BESIDE : 0);
    style.setProperty(`--edge-${side}`, `${edge[side]}px`);
  }
}

/** What the pieces at an edge take away from the middle. */
export const inset = {
  top: (): number => edge.top + BAR + GAP,
  right: (): number => edge.right + BAR + GAP,
  bottom: (): number => edge.bottom + BAR + GAP,
};

/** Whether a phone lies on its side. It has no height for a column of keys, but width for a row. */
export const isLying = (): boolean => HAS_FINGERS && innerHeight < 460;
/** Whether there is little width, whatever the height is. */
export const isSlim = (): boolean => innerWidth < 760;
/** Whether the pieces of one edge do not fit beside each other, as on a phone held upright. */
export const isNarrow = (): boolean => isSlim() && !isLying();
/** Whether the tools stand over the line of the years, because there is no room beside it. */
export const isStacked = (): boolean => innerWidth < (HAS_FINGERS ? 1100 : 760);
/** Whether what stands at the lower edge needs two whole rows, as on a phone held upright. */
export const isTwoRows = (): boolean => HAS_FINGERS && isNarrow();
/** What the pieces at the lower edge take away, in one row or in two. */
export const aboveBottom = (): number => inset.bottom() + (isStacked() ? BAR + GAP : 0);
/**
 * Where the distances end. On a phone held upright, the worlds or the years need the whole width, and
 * so do the tools with what is in the hand.
 */
export const aboveTime = (): number => edge.bottom + (isTwoRows() ? 2 * (BAR + GAP) : 0);
/** Where the news stands in a narrow window: under the state of the world. */
export const newsRow = (): number => inset.top();
/** Where a pane begins that opens from the upper edge. */
export const underTop = (): number => inset.top() + 1 + (isNarrow() ? BAR + 4 * GAP : 0);

/** The upper left corner of a piece of glass, in pixels. */
export interface Corner {
  readonly left: number;
  readonly top: number;
}

export class Room {
  private readonly panes: Pane[] = [];
  private readonly flyouts: Pane[] = [];
  /** What somebody has called to read it. Nothing that moves with the land may lie on it. */
  private readonly read: Pane[] = [];
  private readonly calm: boolean;
  private readonly fades = new Set<Fade>();
  private waiting: (() => void)[] = [];
  /** What a key has called last. */
  private called: { close(): void } | null = null;
  private last = performance.now();

  constructor(calm: boolean) {
    this.calm = calm;
  }

  pane(className: string): Pane {
    const pane = new Pane(className, this.calm);
    document.body.append(pane.node);
    this.panes.push(pane);
    return pane;
  }

  /** A pane that a key calls. */
  flyout(className: string): Pane {
    const pane = this.page(`flyout ${className}`);
    this.flyouts.push(pane);
    return pane;
  }

  /** A pane that cards keep off. */
  page(className: string): Pane {
    const pane = this.pane(className);
    this.read.push(pane);
    return pane;
  }

  /**
   * The nearest place where glass of a size lies on nothing that is open to be read. `aside` says
   * which way it had to give, so that whoever stands there can tell a step from a walk.
   */
  beside(at: Corner, width: number, height: number): Corner & { readonly aside: number } {
    const open = this.read
      .filter(({ isOpen }) => isOpen)
      .map(({ itself: { x, y, width: w = 0, height: h = 0 } }) => ({
        left: x - w / 2 - GAP,
        right: x + w / 2 + GAP,
        top: y - h / 2 - GAP,
        bottom: y + h / 2 + GAP,
      }));
    const isFree = ({ left, top }: Corner): boolean =>
      open.every(
        (one) =>
          left >= one.right ||
          left + width <= one.left ||
          top >= one.bottom ||
          top + height <= one.top,
      );
    if (isFree(at)) return { ...at, aside: -1 };
    const awayTo = ({ left, top }: Corner): number => Math.hypot(left - at.left, top - at.top);
    const [best] = open
      .flatMap(({ left, right, top, bottom }) => [
        { left: right, top: at.top },
        { left: left - width, top: at.top },
        { left: at.left, top: bottom },
        { left: at.left, top: top - height },
      ])
      .map((corner, aside) => ({ ...corner, aside }))
      .filter(
        (one) =>
          one.left >= edge.left &&
          one.left + width <= innerWidth - edge.right &&
          one.top >= inset.top() &&
          one.top + height <= innerHeight - inset.bottom() &&
          isFree(one),
      )
      .sort((a, b) => awayTo(a) - awayTo(b));
    // In a window full of glass, it stays with its thing.
    return best ?? { ...at, aside: -1 };
  }

  /** Whether a key has called something that is still open. */
  get isAsked(): boolean {
    return this.asked > 0;
  }

  /** How many things that keys have called are still open. */
  get asked(): number {
    return this.flyouts.filter(({ isOpen }) => isOpen).length;
  }

  /** A phone, however it is held, has room for one thing that a key has called, and not for two. */
  call(one: { close(): void }): void {
    if ((isNarrow() || isLying()) && this.called !== one) this.called?.close();
    this.called = one;
  }

  /** Something that comes and goes by itself inside of a pane. */
  fade(node: HTMLElement, late?: number): Fade {
    const fade = new Fade(node, false, late);
    this.fades.add(fade);
    return fade;
  }

  /** Lets something go for good. */
  dismiss(node: HTMLElement, fade: Fade): void {
    fade.go(() => {
      node.remove();
      this.fades.delete(fade);
    });
  }

  /** Runs something once everything has moved, such as moving the focus into a pane that opens. */
  afterwards(act: () => void): void {
    this.waiting.push(act);
  }

  /** Seconds since the last picture. A page that has slept goes on where it was. */
  secondsTo(now: number): number {
    const seconds = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    return seconds;
  }

  /** Lets time pass for everything in it. */
  advance(seconds: number): void {
    // Where one pane takes the place of another, both move as one.
    if (this.panes.some(({ isNew }) => isNew)) for (const pane of this.panes) pane.yield();
    for (const pane of this.panes) pane.advance(seconds);
    for (const fade of this.fades) fade.advance(seconds);
    advancePresses(seconds);
    const { waiting } = this;
    if (waiting.length === 0) return;
    this.waiting = [];
    for (const act of waiting) act();
  }
}
