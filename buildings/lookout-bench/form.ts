import { lerp, roundedRectangle } from '../../objects/src/kit/shapes';
import type { Spot } from '../../objects/src/kit/soft-parts';
import { v } from '../power-kit/plain';

/**
 * A spar that once held a tank of the first ship. It is deep where it was pinned to the ship and
 * thin where somebody sawed it off, and its top lies level.
 */
export const SPAR = {
  left: -1.17,
  right: 1.17,
  top: 0.445,
  half: 0.21,
  deepest: 0.19,
  thinnest: 0.1,
  sheet: 0.014,
} as const;

/** Middles of the two things that the spar lies on. */
export const SUPPORTS = { crate: -0.7, bag: 0.78 } as const;

/** Where the spar broke and was bound up again. */
export const MEND = 0.42;

/** Two cushions, one for each of the places that are used every evening, tied down at `ties`. */
export const PAD = {
  left: -1.07,
  right: 0.24,
  seams: [-1.07, -0.99, -0.4, 0.17, 0.24],
  ties: [-0.99, -0.4, 0.17],
} as const;
export const PLACES = [-0.7, -0.1] as const;

/** Lower face of the spar. */
export const bottomAt = (x: number): number => {
  const share = (x - SPAR.left) / (SPAR.right - SPAR.left);
  return SPAR.top - lerp(SPAR.deepest, SPAR.thinnest, share);
};

/** The way of a strap once around the spar, from below in front, up, back over, and down behind. */
export function aroundSpar(x: number, grow: number, slant = 0): Spot[] {
  const [low, high] = [bottomAt(x) - grow, SPAR.top + grow];
  const width = (SPAR.half + grow) * 2;
  const outline = roundedRectangle(width, high - low, 0.016 + grow, 3, 4);
  const count = outline.length;
  const start = Math.round(count * 0.8);
  return Array.from({ length: count + 1 }, (_, i) => {
    const p = outline[(start + i) % count]!;
    const before = outline[(start + i + count - 1) % count]!;
    const after = outline[(start + i + 1) % count]!;
    return {
      point: v(x + slant * (i / count - 0.5), (low + high) / 2 + p.y, p.x),
      normal: v(0, before.x - after.x, after.y - before.y).normalize(),
    };
  });
}
