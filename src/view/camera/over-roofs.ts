/**
 * How far an eye that flies through a town rises above its way, so that no roof fills the picture.
 *
 * All of the way is known before it begins. So the eye rises long before the roof and sinks long
 * after it, and never hops.
 */

import type { Vector3 } from 'three';
import { clamp, smoothstep } from '../../core/math.ts';
import type { Wall } from './camera.ts';

/** Room above a roof that the eye flies over, in meters. */
const ROOM = 6;
/** From so far beside a wall on, the eye may be lower than its roof, in meters. */
const BESIDE = 14;
/** Whoever sets off from a street or comes to a window is there on purpose. In meters. */
const AT_ENDS = { from: 5, to: 26 } as const;
/** Steps into which a way is cut, and over how many of them on each side a rise is spread. */
export const STEPS = 48;
const SPREAD = 9;

/** How far a place is from the walls of a building, seen from above, in meters. */
export function besideWall({ x, z, heading, width, depth }: Wall, at: Vector3): number {
  const [dx, dz] = [at.x - x, at.z - z];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return Math.hypot(
    Math.max(0, Math.abs(cos * dx - sin * dz) - width / 2),
    Math.max(0, Math.abs(sin * dx + cos * dz) - depth / 2),
  );
}

/**
 * The rise in meters at each of `STEPS + 1` places that lie evenly along a way, or null if it passes
 * over nothing. It is zero at both ends.
 */
export function riseOver(way: readonly Vector3[], walls: readonly Wall[]): Float32Array | null {
  const [first, last] = [way[0]!, way.at(-1)!];
  const need = way.map((at) => {
    const free =
      smoothstep(AT_ENDS.from, AT_ENDS.to, at.distanceTo(first)) *
      smoothstep(AT_ENDS.from, AT_ENDS.to, at.distanceTo(last));
    if (free === 0) return 0;
    let most = 0;
    for (const wall of walls) {
      // The eye may pass below what hangs in the air.
      const missing = wall.y + wall.height + ROOM - at.y;
      if (wall.hangs || missing <= most) continue;
      most = Math.max(most, missing * smoothstep(BESIDE, BESIDE / 4, besideWall(wall, at)));
    }
    return most * free;
  });
  if (Math.max(...need) <= 0) return null;
  // First the most of all steps around, then their mean, so that the rise is never less than needed.
  const wide = need.map((_, k) => Math.max(...need.slice(Math.max(0, k - SPREAD), k + SPREAD + 1)));
  return Float32Array.from(wide, (_, k) => {
    let [sum, weights] = [0, 0];
    for (let i = -SPREAD; i <= SPREAD; i += 1) {
      const weight = 1 + Math.cos((Math.PI * i) / (SPREAD + 1));
      sum += weight * wide[clamp(k + i, 0, wide.length - 1)]!;
      weights += weight;
    }
    const ends = smoothstep(0, SPREAD, k) * smoothstep(0, SPREAD, wide.length - 1 - k);
    return (sum / weights) * ends;
  });
}

/** The rise at a share of the way, from 0 to 1. */
export function riseAt(rise: Float32Array | null, share: number): number {
  if (!rise) return 0;
  const at = clamp(share, 0, 1) * (rise.length - 1);
  const k = Math.min(Math.floor(at), rise.length - 2);
  const t = at - k;
  // A curve through all of them, so that the eye neither jolts nor bobs between two.
  const [a, b, c, d] = [k - 1, k, k + 1, k + 2].map((i) => rise[clamp(i, 0, rise.length - 1)]!) as [
    number,
    number,
    number,
    number,
  ];
  const bent = 2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a);
  return Math.max(0, b + 0.5 * t * (c - a + t * bent));
}
