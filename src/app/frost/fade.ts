/**
 * Lets something come and go on the clock of the springs. A fade of the browser runs on a clock of
 * its own, so it could not keep step with the glass around it.
 */

import { smoothstep } from '../../core/math.ts';
import { Spring, type Feel } from './spring.ts';

/** Words come a little after the glass that carries them, and are gone before it is. */
const COMING: Feel = { seconds: 0.3, damping: 1 };
const GOING: Feel = { seconds: 0.15, damping: 1 };
/** What a fade waits for its glass if nobody asks for less, as a share of its way. */
const LATE = 0.72;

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

  go(whenGone: (() => void) | null = null): void {
    this.whenGone = whenGone;
    this.way.aim(0, GOING);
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
