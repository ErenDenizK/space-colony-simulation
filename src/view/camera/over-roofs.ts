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
const AT_ENDS = { from: 5, to: 16 } as const;
/** It rises by no more than this for each meter that it has come from there, and falls as gently. */
const CLIMB = 1.2;
/** Steps into which a way is cut, and over how many of them on each side a rise is spread. */
export const STEPS = 96;
const SPREAD = 18;

/** How far a place is from the walls of a building, seen from above, in meters. */
export function besideWall({ x, z, heading, width, depth }: Wall, at: Vector3): number {
  const [dx, dz] = [at.x - x, at.z - z];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return Math.hypot(
    Math.max(0, Math.abs(cos * dx - sin * dz) - width / 2),
    Math.max(0, Math.abs(sin * dx + cos * dz) - depth / 2),
  );
}

/** What else there is to know about a way over a town. */
export interface Below {
  /** Height of the ground, where it is more than the plain that a town stands on. */
  floorAt?: (x: number, z: number) => number;
  /** Whether the eye also goes over what hangs in the air, as in a town that floats. */
  isOverAll?: boolean;
  /** Whether the way begins over the roofs, and not before a window. */
  isUpAlready?: boolean;
}

/**
 * The rise in meters at each of `STEPS + 1` places that lie evenly along a way, or null if it passes
 * over nothing. It is zero at both ends.
 */
export function riseOver(
  way: readonly Vector3[],
  walls: readonly Wall[],
  { floorAt, isOverAll = false, isUpAlready = false }: Below = {},
): Float32Array | null {
  const [first, last] = [way[0]!, way.at(-1)!];
  const away = way.map((at) =>
    Math.min(isUpAlready ? Infinity : at.distanceTo(first), at.distanceTo(last)),
  );
  // Most of a town lies nowhere near the way, and this is looked for between two pictures.
  const [xs, zs] = [way.map(({ x }) => x), way.map(({ z }) => z)];
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [north, south] = [Math.min(...zs), Math.max(...zs)];
  const near = walls.filter(({ x, z, width, depth, hangs }) => {
    const reach = BESIDE + Math.hypot(width, depth) / 2;
    const isBeside =
      x + reach < left || x - reach > right || z + reach < north || z - reach > south;
    // The eye may pass below what hangs in the air.
    return !isBeside && (!hangs || isOverAll);
  });
  const need = way.map((at, k) => {
    const free = smoothstep(AT_ENDS.from, AT_ENDS.to, away[k]!);
    if (free === 0) return 0;
    let most = floorAt ? Math.max(0, floorAt(at.x, at.z) + ROOM - at.y) : 0;
    for (const wall of near) {
      const missing = wall.y + wall.height + ROOM - at.y;
      if (missing <= most) continue;
      most = Math.max(most, missing * smoothstep(BESIDE, BESIDE / 4, besideWall(wall, at)));
    }
    return most * free;
  });
  if (Math.max(...need) <= 0) return null;
  const gentle = spread(need, SPREAD).map((rise, k) => {
    const most = CLIMB * Math.max(0, away[k]! - AT_ENDS.from);
    // The lesser of both, without a corner where one takes over from the other.
    return rise * most === 0 ? 0 : rise / Math.pow(1 + Math.pow(rise / most, 4), 1 / 4);
  });
  const ends = (k: number): number =>
    smoothstep(0, SPREAD, k) * smoothstep(0, SPREAD, way.length - 1 - k);
  return soften(gentle, SPREAD / 3).map((rise, k) => rise * ends(k));
}

/** First the most of all steps around, then their mean, so that it is never less than needed. */
export function spread(need: readonly number[], reach: number): Float32Array {
  return soften(
    need.map((_, k) => Math.max(...need.slice(Math.max(0, k - reach), k + reach + 1))),
    reach,
  );
}

/** The mean of all steps around each, where the nearest ones count most. */
export function soften(steps: ArrayLike<number>, reach: number): Float32Array {
  return Float32Array.from(steps, (_, k) => {
    let [sum, weights] = [0, 0];
    for (let i = -reach; i <= reach; i += 1) {
      const weight = 1 + Math.cos((Math.PI * i) / (reach + 1));
      sum += weight * steps[clamp(k + i, 0, steps.length - 1)]!;
      weights += weight;
    }
    return sum / weights;
  });
}

/** The rise at a share of the way, from 0 to 1. */
export const riseAt = (rise: Float32Array | null, share: number): number =>
  Math.max(0, stepAt(rise, share));

/** A value between the steps of a way, at a share of it. */
export function stepAt(steps: Float32Array | null, share: number): number {
  if (!steps) return 0;
  const at = clamp(share, 0, 1) * (steps.length - 1);
  const k = Math.min(Math.floor(at), steps.length - 2);
  const t = at - k;
  // A curve through all of them, so that the eye neither jolts nor bobs between two.
  const [a, b, c, d] = [k - 1, k, k + 1, k + 2].map(
    (i) => steps[clamp(i, 0, steps.length - 1)]!,
  ) as [number, number, number, number];
  const bent = 2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a);
  return b + 0.5 * t * (c - a + t * bent);
}
