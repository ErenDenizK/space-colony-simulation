/**
 * Where the eye goes once the world is small: from the world to its giant, and on to its star.
 *
 * Close to the world, the eye turns around the place that it looks at, then around the middle of
 * the world. Farther out, it rises over the plane of the orbits, and what it turns around moves on
 * to whatever has come into view. All of it follows from the size of the picture alone, so the way
 * back is the same.
 */

import { Vector3 } from 'three';
import { clamp } from '../../core/math.ts';
import type { OutwardPath } from '../outward.ts';
import { between, type Eye, type Orbit } from './orbit.ts';

/** Height of the eye over the plane of the orbits, as at the end of the film. */
const LOOK_DOWN = (50 * Math.PI) / 180;
/** Height of the picture without a star, in radii of the world, beyond which nothing is left to see. */
const LONELY = 3000;

/** Height of the largest picture, in meters. */
export function widest({
  star,
  reach,
  radius,
}: Pick<OutwardPath, 'star' | 'reach' | 'radius'>): number {
  return star ? 2.9 * reach : LONELY * radius;
}

/** Part of a turn from one direction to another, both of length one. */
export function swing(from: Vector3, to: Vector3, share: number): Vector3 {
  const angle = Math.acos(clamp(from.dot(to), -1, 1));
  const sin = Math.sin(angle);
  if (sin < 1e-6) return share < 0.5 ? from.clone() : to.clone();
  return from
    .clone()
    .multiplyScalar(Math.sin((1 - share) * angle) / sin)
    .addScaledVector(to, Math.sin(share * angle) / sin)
    .normalize();
}

/** 0 while the picture is far smaller than a distance, and 1 where it is far larger. */
const holds = (distance: number, size: number): number => size ** 3 / (size ** 3 + distance ** 3);

/** How far the eye has left the world for the system, from 0 to 1. */
export function outsideShare(path: OutwardPath, size: number): number {
  const next = path.giant?.length() ?? path.star?.length() ?? 60 * path.radius;
  const from = 5 * path.radius;
  return between(from, Math.max(from * 6, 0.9 * next), size);
}

/** Brings the eye from its place over the world to its place over the system. */
export function beyond(near: Eye, orbit: Orbit, path: OutwardPath): Eye {
  const { center, plane, star, giant, radius } = path;
  const { size } = orbit;
  // Straight above the ground, the eye looks at the middle of the world already.
  const toMiddle = between(1.6 * radius, 5 * radius, size);
  if (toMiddle <= 0) return near;
  const place = near.position.clone().addScaledVector(near.look, near.distance);
  const pivot = place.lerp(center, toMiddle);
  const share = outsideShare(path, size);
  const out = near.look.clone().negate();
  let up = near.up;
  if (share > 0) {
    const level = orbit.up.clone().addScaledVector(plane, -orbit.up.dot(plane));
    if (level.lengthSq() < 1e-4)
      level.copy(orbit.ahead).addScaledVector(plane, -orbit.ahead.dot(plane));
    level.normalize().applyAxisAngle(plane, orbit.round);
    const high = clamp(LOOK_DOWN + orbit.over, -1.35, 1.5);
    const over = level
      .clone()
      .multiplyScalar(Math.cos(high))
      .addScaledVector(plane, Math.sin(high));
    // The upper edge of the picture: over the plane, at a right angle to the line of sight.
    const edge = level.multiplyScalar(-Math.sin(high)).addScaledVector(plane, Math.cos(high));
    out.copy(swing(out, over, share));
    up = swing(up, edge, share);
    if (giant) pivot.addScaledVector(giant, holds(1.7 * giant.length(), size) * share);
    if (star) {
      const toStar = Math.min(1, 1.06 * holds(1.5 * star.length(), size)) * share;
      pivot.lerp(center.clone().add(star), toStar);
    }
  }
  const look = out.clone().negate();
  return { ...near, look, up, position: pivot.addScaledVector(look, -near.distance) };
}
