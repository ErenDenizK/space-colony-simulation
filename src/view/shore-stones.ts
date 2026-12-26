/** Stones that stand where waves reach them. */

import type { Placement } from './settlement.ts';
import { coastAt, type Lay } from './shore.ts';

/** Number of stones around which the shaders draw foam. Those that look largest get it. */
export const SHORE_STONES = 12;
/** Heights above the still sea between which waves reach a stone, in meters. */
const BAND = { from: -2.5, to: 1.2 };
/** Half the width of a boulder, as a share of its scale. */
const HALF_WIDTH = 0.45;
/** Smaller stones are covered by any wave, in meters. */
const SMALLEST = 0.2;

export interface ShoreStone {
  x: number;
  z: number;
  /** In meters. */
  radius: number;
}

export function stonesAtShore(placements: readonly Placement[], lay: Lay): ShoreStone[] {
  return placements.flatMap(({ kind, x, z, scale }) => {
    const radius = HALF_WIDTH * scale;
    if (kind !== 'boulder' || radius < SMALLEST) return [];
    const coast = coastAt(lay, x, z);
    if (!coast || coast.sea < BAND.from || coast.sea > BAND.to) return [];
    return [{ x, z, radius }];
  });
}

/**
 * Writes x, z, radius, and strength of the stones that look largest from the eye into `out`, and
 * returns how many there are. Their strength falls to 0 before another stone takes their place, so
 * no foam appears at once.
 */
export function pickStones(
  stones: readonly ShoreStone[],
  /** The eye, or a place above what a free eye looks at. */
  eye: { x: number; y: number; z: number },
  out: Float32Array,
): number {
  const sized = stones
    .map((stone) => ({
      stone,
      size: stone.radius / Math.hypot(stone.x - eye.x, eye.y, stone.z - eye.z, 1),
    }))
    .sort((a, b) => b.size - a.size);
  const next = sized[SHORE_STONES]?.size ?? 0;
  const chosen = sized.slice(0, SHORE_STONES);
  chosen.forEach(({ stone, size }, i) => {
    const strength = Math.min((size / Math.max(next, 1e-4) - 1) * 4, 1);
    out.set([stone.x, stone.z, stone.radius, strength], i * 4);
  });
  return chosen.length;
}
