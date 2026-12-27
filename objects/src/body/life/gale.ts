/**
 * What the wind outside does to people inside. Nobody feels it, but walls and roof carry its pressure
 * into the room. Pressure is half the density times the square of the speed: 7 m/s on Mars weigh less
 * than half a pascal, and nobody ever looks up there.
 */

import { type Wind, windOn } from '../gusts.ts';
import type { BodyWorld } from '../traits.ts';
import { clamp } from './math.ts';
import { chance, during, ease, slotAt } from './time.ts';

export interface Gust {
  /** How much people give their mind to it at this moment, from 0 to 1. */
  share: number;
  /** Seconds by which hands have fallen behind their work, because they stopped. */
  behind: number;
  /** How hard walls and cups tremble, from 0 to 1. */
  rattle: number;
}
const SILENT: Gust = { share: 0, behind: 0, rattle: 0 };

/**
 * Pressures in pascals at which a house first creaks, and at which nobody thinks of anything else.
 * About a strong breeze and a storm of 40 m/s in the air of Earth. Our own estimate.
 */
const [CREAKS, ROARS] = [110, 1000];
const loudness = (pascals: number): number => ease((pascals - CREAKS) / (ROARS - CREAKS));

/** The wind around one home, as everybody in it hears it. */
export class Gale {
  private readonly wind: Wind;
  private readonly seed: number;
  private readonly isHeard: boolean;
  /** How tense a storm keeps them between its gusts, from 0 to 1. */
  readonly tension: number;

  constructor(world: BodyWorld, seed: number) {
    this.seed = seed;
    this.wind = windOn(world, 1, 75, seed);
    const { density, speed } = this.wind;
    const mean = 0.5 * density * speed * speed;
    this.tension = 0.8 * loudness(1.2 * mean);
    // No gust is more than twice as fast as the mean.
    this.isHeard = 4 * mean > CREAKS;
  }

  /** `late` is how many seconds somebody needs to notice. */
  at(time: number, late = 0): Gust {
    if (!this.isHeard) return SILENT;
    const { index, into, seconds, start } = slotAt(time, 9, this.seed ^ 0x9a1);
    let [peak, from] = [0, 0];
    for (let i = 0; i < 9; i += 1) {
      const at = seconds * (0.16 + 0.045 * i);
      const pascals = this.wind.felt(start + at);
      if (pascals > peak) [peak, from] = [pascals, at];
    }
    const rattle = loudness(1.3 * this.wind.felt(time));
    // One gets used to what does not stop, but never quite.
    const strength = loudness(peak) * (0.6 + 0.4 * chance(this.seed ^ 0x9a2, index));
    if (strength < 0.02) return { ...SILENT, rattle };
    const begins = from - 0.35 + late;
    // All of it has to be over when the next stretch begins.
    const lasts = Math.min(1 + 1.6 * strength, seconds - begins - 1.3);
    const stop = clamp(strength * 1.4, 0, 1) * 0.5 * lasts;
    return {
      share: strength * during(into, begins, begins + 1.1 + lasts, 0.35, 1),
      behind:
        stop *
        (ease((into - begins) / lasts) -
          ease((into - begins - lasts) / (seconds - begins - lasts))),
      rattle,
    };
  }
}
