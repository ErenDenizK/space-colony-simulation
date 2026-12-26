/**
 * Lets something come and go on the clock of the springs. A fade of the browser runs on a clock of
 * its own, so it could not keep step with the glass around it.
 */

import { smoothstep } from '../../core/math.ts';
import { Spring, type Feel } from './spring.ts';

/** What takes the place of something else comes up while that is still going. */
const COMING: Feel = { seconds: 0.24, damping: 1 };
const GOING: Feel = { seconds: 0.16, damping: 1 };
/** A share of the way of which nobody sees anything. */
const LATE = 0.1;

export class Fade {
  private readonly node: HTMLElement;
  private readonly way: Spring;
  /** Share of the way at which it begins to be seen when it comes. */
  private readonly late: number;
  private whenGone: (() => void) | null = null;

  constructor(node: HTMLElement, isShown: boolean, late = LATE) {
    this.node = node;
    this.late = late;
    this.way = new Spring(isShown ? 1 : 0);
    this.draw();
  }

  come(): void {
    this.whenGone = null;
    this.way.aim(1, COMING);
  }

  go(whenGone: (() => void) | null = null, feel = GOING): void {
    this.way.aim(0, feel);
    // What nobody sees any more has no way to go.
    if (this.way.rests) whenGone?.();
    else this.whenGone = whenGone;
  }

  /** How much of it is seen now, from 0 to 1. */
  get opacity(): number {
    return smoothstep(this.late, 1, this.way.value);
  }

  /** Lets time pass. Returns whether it still changes. */
  advance(seconds: number): boolean {
    const { way, whenGone } = this;
    if (!way.advance(seconds, 0.01)) return false;
    this.draw();
    if (way.rests && way.goal === 0 && whenGone) {
      this.whenGone = null;
      whenGone();
    }
    return true;
  }

  private draw(): void {
    this.node.style.opacity = this.opacity.toFixed(3);
  }
}
