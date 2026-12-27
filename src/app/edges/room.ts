/**
 * The room in which all pieces of glass stand. It makes them, and it lets time pass for all of
 * them, so that every movement of the page follows one clock.
 */

import { Fade } from '../frost/fade.ts';
import { Pane } from '../frost/pane.ts';
import { advancePresses } from '../frost/press.ts';

/** Distance of the pieces from the edges of the window, in pixels. */
export const EDGE = 14;
/** Height of a piece at an edge. */
export const BAR = 30;
/** Distance between a piece and what opens out of it. */
export const GAP = 6;
/** What the pieces at the edges take away from the middle. */
export const INSET = EDGE + BAR + GAP;

/** Whether the pieces of one edge do not fit beside each other, as on a phone held upright. */
export const isNarrow = (): boolean => innerWidth < 760;
/** Where the news stands in a narrow window: under the state of the world. */
export const NEWS_ROW = INSET;
/** Where a pane begins that opens from the upper edge. */
export const underTop = (): number => INSET + 1 + (isNarrow() ? BAR + 4 * GAP : 0);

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
          one.left >= EDGE &&
          one.left + width <= innerWidth - EDGE &&
          one.top >= INSET &&
          one.top + height <= innerHeight - INSET &&
          isFree(one),
      )
      .sort((a, b) => awayTo(a) - awayTo(b));
    // In a window full of glass, it stays with its thing.
    return best ?? { ...at, aside: -1 };
  }

  /** Whether a key has called something that is still open. */
  get isAsked(): boolean {
    return this.flyouts.some(({ isOpen }) => isOpen);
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
