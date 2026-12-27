import { Vector3 } from 'three';
import { crateSolid, type Solid } from '../../kit/hall/trim';
import type { Taut } from '../../kit/hall/skin';
import { v } from '../../../../buildings/power-kit/plain';

/** The furnace house: one crate that stands on end and is heavier than any other in the town. */
export const TOWER = {
  x: -1.9,
  z: -0.35,
  width: 5.6,
  depth: 5.4,
  bottom: 0.26,
  top: 7.7,
  radius: 0.55,
} as const;
export const FRONT = TOWER.z + TOWER.depth / 2;

/** The one opening through which one sees the fire. */
export const MOUTH = { x: -1.9, y: 2.06, width: 4.0, height: 2.92, radius: 0.62 } as const;

/** Plates hang from this rail. It runs from the casting box through the hall into the open. */
export const RAIL = { y: 3.14, z: 0.85, from: -1.5, to: 11.8 } as const;

/** The hall in which plates cool falls away from the furnace house like a tail. */
export const TAIL = { from: 0.55, to: 9.2, z: -0.45 } as const;

const shareOf = (x: number): number => (x - TAIL.from) / (TAIL.to - TAIL.from);
export const ridgeAt = (x: number): number => 3.95 + 1.75 * Math.max(0, 1 - shareOf(x)) ** 1.9;
const halfAt = (x: number): number => 2.95 + 0.25 * (1 - shareOf(x));

/** A place on the taut skin: `t` runs from the tower to the right, `s` from the front over to the back. */
export function pointAt(t: number, s: number): Vector3 {
  const x = TAIL.from + t * (TAIL.to - TAIL.from);
  const angle = s * Math.PI;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const round = (value: number, power: number): number =>
    Math.sign(value) * Math.abs(value) ** power;
  return v(x, ridgeAt(x) * round(sin, 0.62), TAIL.z + halfAt(x) * round(cos, 0.66));
}

export const taut: Taut = (t, s) => {
  const e = 0.002;
  const along = pointAt(Math.min(1, t + e), s).sub(pointAt(Math.max(0, t - e), s));
  const over = pointAt(t, Math.min(1, s + e)).sub(pointAt(t, Math.max(0, s - e)));
  const point = pointAt(t, s);
  const normal = along.cross(over).normalize();
  if (normal.dot(v(0, point.y - 1, point.z - TAIL.z)) < 0) normal.negate();
  return { point, normal };
};

/** Share of the way over the hall at which the front wall reaches a height. */
export function shareAtHeight(x: number, y: number): number {
  let [low, high] = [0, 0.5];
  for (let i = 0; i < 24; i += 1) {
    const middle = (low + high) / 2;
    if (pointAt(shareOf(x), middle).y < y) low = middle;
    else high = middle;
  }
  return low;
}
export const placeOf = shareOf;

export const DOOR = {
  x: 5.75,
  front: 4.55,
  depth: 2.9,
  width: 2.5,
  bottom: 0.18,
  top: 2.95,
} as const;
export const DOOR_SOLID: Solid = crateSolid(
  [DOOR.x, (DOOR.bottom + DOOR.top) / 2 - 0.6],
  [DOOR.width + 0.1, DOOR.top - DOOR.bottom + 1.3],
  0.39,
  [DOOR.front - DOOR.depth, DOOR.front + 0.05],
);

/** Ore rides up this way, from the bin on the ground over the edge of the tower. */
export const HOIST = {
  foot: v(-10.35, 0.5, -0.35),
  head: v(-4.35, 9.0, -0.35),
  gauge: 1.5,
} as const;

/** The spine with the radiators. */
export const SPINE = { from: v(0.6, 6.05, -0.75), to: v(9.35, 4.45, -0.75) } as const;
