/** A bed that the tide bares, as a map of heights. The picture lays it, and the ground reads it. */

import { clamp, lerp } from '../math.ts';

export interface TideBed {
  size: number;
  /** The middle of the map lies out on the flat and not at the town. */
  middle: readonly [x: number, z: number];
  half: number;
  /** Height of the bed above high water, below 0 almost everywhere. */
  heights: Float32Array;
  /** How far the sea stands below high water now. */
  ebb: number;
  /** Whether the sea reaches a cell at this level. Hollows behind a bar hold water of their own. */
  isSea: Uint8Array;
}

/** Four numbers, read between the cells of a square map. */
export function between(values: Float32Array, size: number, u: number, v: number): number {
  const i = clamp(Math.floor(u), 0, size - 2);
  const k = clamp(Math.floor(v), 0, size - 2);
  const a = clamp(u - i, 0, 1);
  const b = clamp(v - k, 0, 1);
  const at = k * size + i;
  return lerp(
    lerp(values[at]!, values[at + 1]!, a),
    lerp(values[at + size]!, values[at + size + 1]!, a),
    b,
  );
}

/**
 * Height of the bed above high water at a place, or null beyond the map. A hollow that lies below the
 * sea without being a part of it counts as high as the sea. Its water comes from the map.
 */
export function bedAt(
  { heights, size, half, middle, isSea, ebb }: TideBed,
  x: number,
  z: number,
): number | null {
  const [u, v] = [(x - middle[0]) / half, (z - middle[1]) / half];
  if (Math.max(Math.abs(u), Math.abs(v)) > 0.985) return null;
  const [i, k] = [(u * 0.5 + 0.5) * size - 0.5, (v * 0.5 + 0.5) * size - 0.5];
  const own = between(heights, size, i, k);
  const least = 0.06 - ebb;
  if (own >= least) return own;
  const isOpen =
    isSea[clamp(Math.round(k), 0, size - 1) * size + clamp(Math.round(i), 0, size - 1)];
  return isOpen ? own : least;
}
