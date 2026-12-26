/**
 * Notices when days fly by.
 *
 * Whoever watches live sees the shade of a cloud wander over the town for minutes. When a day passes
 * within seconds, the same shade crosses it between two pictures, and the light flashes. An eye could
 * not follow that, so the town then gets the light that its clouds let through on average.
 */

import { smoothstep } from '../core/math.ts';

/** Days there in a second. Live, it is below 0.001, and in the film of two days about 0.05. */
const FLIES = { from: 0.015, whole: 0.035 };
/** A larger step between two pictures is somebody who chose another hour, and nothing flies. */
const JUMP_DAYS = 0.05;
/** Seconds over which the speed is known. The light moves in small steps, and one is no speed. */
const MEMORY_SECONDS = 0.5;
/** Seconds in which the shade of single clouds comes and goes. */
const FADE_SECONDS = 0.4;

export class FlyingStar {
  /** How much of the shade is that of all clouds, from 0 to 1. */
  blurred = 0;
  private clock: number | null = null;
  /** Days that the star has turned lately. */
  private turned = 0;

  /** Lets seconds pass until the hour `clock`, in days. Returns whether the light has changed. */
  advance(clock: number, seconds: number): boolean {
    if (seconds <= 0) return false;
    const way = Math.abs(clock - (this.clock ?? clock));
    const step = Math.min(way, 1 - way);
    this.clock = clock;
    this.turned = this.turned * Math.exp(-seconds / MEMORY_SECONDS) + (step < JUMP_DAYS ? step : 0);
    const wanted = smoothstep(FLIES.from, FLIES.whole, this.turned / MEMORY_SECONDS);
    const before = this.blurred;
    const next = before + (wanted - before) * (1 - Math.exp(-seconds / FADE_SECONDS));
    this.blurred = Math.abs(next - wanted) < 0.004 ? wanted : next;
    return this.blurred !== before;
  }
}
