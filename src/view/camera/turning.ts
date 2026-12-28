/**
 * Where an eye looks while it goes over from one sight to another.
 *
 * Between two streets that face each other, the shortest way from one look to the other leads
 * straight down, and there the picture would whirl around. So near the ground, an eye turns around
 * the vertical as somebody on foot does, and raises or lowers its look apart from that.
 */

import { Vector3 } from 'three';
import { clamp, lerp } from '../../core/math.ts';
import { swing } from './beyond.ts';

/** A look steeper than this has no direction on the map that anybody would notice. As a sine. */
const STEEP = 0.85;

/** Which way an eye turns: 1 or -1 around the vertical, or 0 for the shortest way of all. */
export type Side = 1 | -1 | 0;

const headingOf = ({ x, z }: Vector3): number => Math.atan2(x, z);

/** The angle from one heading to another, from -π to π. */
function between(from: Vector3, to: Vector3): number {
  const angle = headingOf(to) - headingOf(from);
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

/** Chooses it once for a whole turn, because both ways are as long between opposite looks. */
export function sideBetween(from: Vector3, to: Vector3): Side {
  if (Math.max(Math.abs(from.y), Math.abs(to.y)) > STEEP) return 0;
  return between(from, to) < 0 ? -1 : 1;
}

/** The look at a share of the turn. Both looks have a length of one. */
export function turnedLook(from: Vector3, to: Vector3, share: number, side: Side): Vector3 {
  if (side === 0) return swing(from, to, share);
  let angle = between(from, to);
  // Both sights still move a little, and must not change the side halfway.
  if (angle * side < 0 && Math.abs(angle) > Math.PI / 2) angle += 2 * Math.PI * side;
  const heading = headingOf(from) + angle * share;
  const steep = lerp(Math.asin(clamp(from.y, -1, 1)), Math.asin(clamp(to.y, -1, 1)), share);
  const flat = Math.cos(steep);
  return new Vector3(Math.sin(heading) * flat, Math.sin(steep), Math.cos(heading) * flat);
}
