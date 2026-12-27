/**
 * Chance and rhythm as pure functions of time. Nothing here remembers anything, so any moment can be
 * drawn again, and nothing repeats, because every stretch of time asks for its own numbers.
 */

import { clamp } from './math.ts';

/** A number from 0 to 1 that belongs to a pair of whole numbers. */
export function chance(seed: number, index: number): number {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(index + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Starts and ends without a jolt: speed and force are zero at both ends, as in a calm reach. */
export function ease(share: number): number {
  const t = clamp(share, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** How far a hand leaves the straight line between two places: 1 halfway, and nothing at both ends. */
export function detour(share: number): number {
  const t = clamp(share, 0, 1);
  return 16 * t * t * (1 - t) * (1 - t);
}

/** Rises from `from` on, and is back at 0 at `to`. Both ways are hurried if the time is short. */
export function during(time: number, from: number, to: number, rise: number, fall: number): number {
  if (time <= from || time >= to) return 0;
  const hurry = Math.min(1, (to - from) / (rise + fall));
  return ease((time - from) / (rise * hurry)) - ease((time - to + fall * hurry) / (fall * hurry));
}

/** Wanders between -1 and 1, and changes its mind once per unit of `time`. */
export function wander(time: number, seed: number): number {
  const at = Math.floor(time);
  const from = chance(seed, at);
  return (from + (chance(seed, at + 1) - from) * ease(time - at)) * 2 - 1;
}

/** A stretch of time in which one thing is done. */
export interface Slot {
  index: number;
  start: number;
  seconds: number;
  /** Seconds since its start. */
  into: number;
}

/** How far a border can move from an even beat, as a share of the beat. */
const LOOSE = 0.27;
const border = (index: number, beat: number, seed: number): number =>
  (index + (chance(seed, index) * 2 - 1) * LOOSE) * beat;

/** Cuts time into stretches of uneven length, `beat` seconds on average. */
export function slotAt(time: number, beat: number, seed: number): Slot {
  let index = Math.floor(time / beat);
  let start = border(index, beat, seed);
  if (time < start) {
    index -= 1;
    start = border(index, beat, seed);
  } else {
    const next = border(index + 1, beat, seed);
    if (time >= next) {
      index += 1;
      start = next;
    }
  }
  return { index, start, seconds: border(index + 1, beat, seed) - start, into: time - start };
}

/**
 * Whatever hangs swings on after a push, in the beat that the weight gives it. The push itself takes
 * a third of a beat, for nothing starts at full speed.
 */
export function swing(since: number, beatSeconds: number, damping = 0.16): number {
  if (since <= 0) return 0;
  const angle = (since / beatSeconds) * Math.PI * 2;
  if (angle * damping > 9) return 0;
  return Math.exp(-damping * angle) * Math.sin(angle) * ease(since / (0.35 * beatSeconds));
}
