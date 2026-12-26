/**
 * The room in which all pieces of glass stand. It makes them, and it lets time pass for all of
 * them, so that every movement of the page follows one clock.
 */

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

export class Room {
  private readonly panes: Pane[] = [];
  private readonly calm: boolean;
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

  /** Runs something once everything has moved, such as moving the focus into a pane that opens. */
  afterwards(act: () => void): void {
    this.waiting.push(act);
  }

  /** Lets time pass up to a moment. Returns the seconds that have passed. */
  advance(now: number): number {
    const seconds = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    for (const pane of this.panes) pane.advance(seconds);
    advancePresses(seconds);
    const { waiting } = this;
    if (waiting.length > 0) {
      this.waiting = [];
      for (const act of waiting) act();
    }
    return seconds;
  }
}
