/**
 * From how loud something is to how loud it is played.
 *
 * A storm over a shore and a fan in a suit are 40 decibels apart, and no loudspeaker in a living
 * room can show both. An ear gets used to quiet as an eye does to the dark, and the picture already
 * does the same with light. So quiet worlds are played louder than they are, but still quieter than
 * loud ones, and inside of one scene most of the difference stays.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';

/**
 * Decibels of a scene, and how loud it is played: 0 is the loudest that a speaker can do. Radio and
 * television stay near -23 as well (EBU R 128), so that a door can still be louder than a storm.
 */
const LOUD = { scene: 85, played: -27 };
/**
 * Decibels played for each one of a scene. An ear gets used to almost everything, but only down to
 * a quiet room. What is quieter stays quiet, or nobody would notice that a hum has stopped.
 */
const BETWEEN_SCENES = 0.04;
const QUIET = { scene: 24, slope: 0.9 };
/** Decibels played for each one between two things in a scene (invented). */
const WITHIN_SCENE = 0.75;
/** Share of its depth by which a deep sound is played louder than it seems (invented). */
const DEEP = 0.5;
/** Decibels by which something sudden may be louder than after an ear got used to it (invented). */
const SUDDEN = 9;
/** Below the first level nobody hears anything, and above the second one all of it (invented). */
const FADES = [-18, 4] as const;
/** Seconds in which an ear takes on a louder scene, and in which it opens again to a quiet one. */
const CLOSES_SECONDS = 4;
const OPENS_SECONDS = 9;

/** How loud a whole scene is played. */
export function playedAt(decibels: number): number {
  const level = clamp(decibels, 0, 100);
  return (
    LOUD.played -
    BETWEEN_SCENES * (LOUD.scene - level) -
    QUIET.slope * Math.max(0, QUIET.scene - level)
  );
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

/** What is clearly above the threshold of hearing may stand out of a silence by so much (invented). */
const PLAINLY = { from: 10, to: 40, decibels: 14 };

/** How loud something of this level may be played next to a silence, as a factor. */
export const alone = (decibels: number, loud = decibels): number =>
  10 **
    ((playedAt(lerp(loud, decibels, DEEP)) +
      PLAINLY.decibels * smoothstep(PLAINLY.from, PLAINLY.to, loud)) /
      20) *
  smoothstep(FADES[0], FADES[1], loud);

/** An ear that gets used to what it hears. */
export class Adapting {
  private level: number | null = null;
  /** Decibels of the scene that no ear gets used to. */
  private raised = 0;

  /** Takes in a scene for some seconds. So many decibels of it are more than the ear will take on. */
  take(decibels: number, seconds: number, raised = 0): void {
    const scene = clamp(decibels, 0, 100);
    if (this.level === null) this.level = scene;
    const slow = scene > this.level ? CLOSES_SECONDS : OPENS_SECONDS;
    const share = 1 - Math.exp(-seconds / slow);
    this.level += (scene - this.level) * share;
    this.raised += (raised - this.raised) * share;
  }

  /**
   * How something of this level is played, as a factor. 0 for what nobody can hear, where `loud`
   * says how loud it seems if that is less, as for deep tones.
   */
  gainOf(decibels: number, loud = decibels): number {
    if (loud <= FADES[0]) return 0;
    const level = this.level ?? 0;
    // What is far louder than all the rest is not played as if the ear had never heard it.
    const seems = lerp(loud, decibels, DEEP);
    const played = Math.min(
      playedAt(level) + WITHIN_SCENE * (seems - level + this.raised),
      playedAt(seems) + SUDDEN,
    );
    return 10 ** (played / 20) * smoothstep(FADES[0], FADES[1], loud);
  }
}
