/**
 * From how loud something is to how loud it is played.
 *
 * A storm over a shore and a fan in a suit are 40 decibels apart, and no loudspeaker in a living
 * room can show both. An ear gets used to quiet as an eye does to the dark, and the picture already
 * does the same with light. So quiet worlds are played louder than they are, but still quieter than
 * loud ones, and inside of one scene most of the difference stays.
 */

import { clamp, smoothstep } from '../core/math.ts';

/** Decibels of a scene, and how loud it is played: 0 is the loudest that a speaker can do. */
const LOUD = { scene: 85, played: -17 };
/** Decibels played for each one of a scene, and for each one between two things in it (invented). */
const BETWEEN_SCENES = 0.34;
const WITHIN_SCENE = 0.75;
/** Below the first level nobody hears anything, and above the second one all of it (invented). */
const FADES = [-12, 6] as const;
/** Seconds in which an ear takes on a louder scene, and in which it opens again to a quiet one. */
const CLOSES_SECONDS = 0.5;
const OPENS_SECONDS = 5;

/** How loud a whole scene is played. */
export function playedAt(decibels: number): number {
  return LOUD.played - BETWEEN_SCENES * (LOUD.scene - clamp(decibels, 0, 100));
}

/** Loudness of a tone against one of 1000 Hz with the same pressure, in decibels (A-weighting). */
export function audible(hertz: number): number {
  const f = hertz * hertz;
  const share =
    (12_194 ** 2 * f * f) /
    ((f + 20.6 ** 2) * Math.sqrt((f + 107.7 ** 2) * (f + 737.9 ** 2)) * (f + 12_194 ** 2));
  return 20 * Math.log10(Math.max(share, 1e-6)) + 2;
}

/** Adds up levels of things that have nothing to do with each other. */
export function together(levels: Iterable<number>): number {
  let sum = 0;
  for (const level of levels) sum += 10 ** (level / 10);
  return sum > 0 ? 10 * Math.log10(sum) : -Infinity;
}

/** An ear that gets used to what it hears. */
export class Adapting {
  private level: number | null = null;

  /** Takes in a scene for some seconds. */
  take(decibels: number, seconds: number): void {
    const scene = clamp(decibels, 0, 100);
    if (this.level === null) this.level = scene;
    const slow = scene > this.level ? CLOSES_SECONDS : OPENS_SECONDS;
    this.level += (scene - this.level) * (1 - Math.exp(-seconds / slow));
  }

  /**
   * How something of this level is played, as a factor. 0 for what nobody can hear, where `loud`
   * says how loud it seems if that is less, as for deep tones.
   */
  gainOf(decibels: number, loud = decibels): number {
    if (loud <= FADES[0]) return 0;
    const level = this.level ?? 0;
    // What is far louder than all the rest is not played as if the ear had never heard it.
    const played = Math.min(
      playedAt(level) + WITHIN_SCENE * (decibels - level),
      playedAt(decibels) + 3,
    );
    return 10 ** (played / 20) * smoothstep(FADES[0], FADES[1], loud);
  }
}
