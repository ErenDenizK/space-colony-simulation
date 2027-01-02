/**
 * How light goes on while somebody only looks.
 *
 * A colony that lives by the real clock has its hour from there. Any other used to stand in one dusk for
 * ever. Now its star goes on, on a calm clock of its own: dawn and dusk linger, and the night is short,
 * because nobody sees much in it. The calendar does not follow it, so no pause gives away what comes.
 * Where the star never moves, the neighbors wander through the sky instead.
 */

import { clamp, smoothstep } from '../core/math.ts';
import { lightOver } from './recap.ts';

/**
 * Seconds for one whole day there, chosen by eye. One of 24 hours takes `usual`. A world that spins fast is
 * seen to do so, but a day of 16 of ours may not take a whole evening of the visitor.
 */
const DAY_SECONDS = { usual: 720, least: 540, most: 1500, power: 0.25 } as const;
/** Seconds in which all neighbors in the sky of a locked world come by. */
export const SKY_SECONDS = 900;
/** How long a moment stays: in the night, by day, and how much longer while the star stands low. */
const STAYS = { night: 0.25, day: 0.6, low: 2.4 } as const;
/** Heights of the star, as sines, between which these go over into each other. */
const NIGHT = { dark: -0.3, light: -0.12 } as const;
const LOW = { night: -0.3, from: -0.14, to: 0.1, day: 0.3 } as const;

/** Seconds that a whole day takes, by its hours. */
export const daySeconds = (dayHours: number): number =>
  clamp(
    DAY_SECONDS.usual * (dayHours / 24) ** DAY_SECONDS.power,
    DAY_SECONDS.least,
    DAY_SECONDS.most,
  );

/** How long a moment stays under a star of such a height. */
function staysAt(sine: number): number {
  const isDay = smoothstep(NIGHT.dark, NIGHT.light, sine);
  const isLow = smoothstep(LOW.night, LOW.from, sine) * smoothstep(LOW.day, LOW.to, sine);
  return STAYS.night + (STAYS.day - STAYS.night) * isDay + STAYS.low * isLow;
}

/** One day of light that goes on from some hour, again and again. */
export class GoingOn {
  private readonly hourAt: (share: number) => number;
  private readonly seconds: number;
  private passed = 0;
  /** The hour that it has come to. Whoever finds another one begins anew from there. */
  clock: number;

  constructor(clock: number, dayHours: number, sineAt: (clock: number) => number) {
    this.clock = clock;
    this.seconds = daySeconds(dayHours);
    this.hourAt = lightOver(clock, sineAt, staysAt);
  }

  /** Lets seconds pass, and returns the hour after them. */
  advance(seconds: number): number {
    this.passed = (this.passed + seconds) % this.seconds;
    this.clock = this.hourAt(this.passed / this.seconds);
    return this.clock;
  }
}
