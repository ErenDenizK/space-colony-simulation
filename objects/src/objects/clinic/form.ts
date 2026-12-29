import { Vector3 } from 'three';
import type { Spot } from '../../kit/soft-parts';
import { LongHall } from '../../kit/hall/ends';
import { smoothstep } from '../../kit/shapes';
import type { Taut } from '../../kit/hall/skin';
import { crateSolid, type Solid } from '../../kit/hall/trim';

/** The ward lies along x. Its middle is straight, and both ends are rounded. */
export const WARD = { x: 0.9, straight: 8, cap: 2.2, foot: 4.25 } as const;
/** Two rails as long as the house carry the skin, like the poles of a stretcher. */
export const RAIL = { y: 3.86, z: 3.1 } as const;
const CROWN_METERS = 0.72;
/** Shares of the way over the house at which the two rails lie. */
export const FRONT = 0.28;
export const BACK = 1 - FRONT;
/** Light passes through the skin from here up to the front rail. */
export const LIT_FROM = 0.236;
export const FLOOR_METERS = 0.36;

const HALL = new LongHall(WARD.x, { straight: WARD.straight, cap: WARD.cap, turn: 2.9 });
export const placeOf = (x: number): number => HALL.placeOf(x);
/** Size of the section at a place, as a share of the section in the middle. */
export const sizeAt = (x: number): number => HALL.sizeAt(x);

const wallAt = (q: number): number =>
  WARD.foot - (WARD.foot - RAIL.z) * q ** 2.3 + 0.07 * Math.sin(Math.PI * q);

/** A place on the taut skin: `t` runs from left to right, `s` from the front over to the back. */
export function pointAt(t: number, s: number): Vector3 {
  const x = HALL.acrossAt(t);
  const size = sizeAt(x);
  if (s > FRONT && s < BACK) {
    const across = 1 - (2 * (s - FRONT)) / (BACK - FRONT);
    return new Vector3(
      x,
      size * (RAIL.y + CROWN_METERS * (1 - across ** 2)),
      size * RAIL.z * across,
    );
  }
  const q = (s <= FRONT ? s : 1 - s) / FRONT;
  return new Vector3(x, size * RAIL.y * q, size * wallAt(q) * (s <= FRONT ? 1 : -1));
}

export const taut: Taut = (t, s) => {
  const e = 0.001;
  const [t0, t1] = [Math.max(0.0002, t - e), Math.min(0.9998, t + e)];
  const [s0, s1] = [Math.max(0, s - e), Math.min(1, s + e)];
  const point = pointAt(t, s);
  const along = pointAt(t1, s).sub(pointAt(t0, s));
  // At its very ends the house is a point, so the way across is measured a little before them.
  const near = Math.min(0.996, Math.max(0.004, t));
  const over = pointAt(near, s1).sub(pointAt(near, s0));
  const normal = along.cross(over).normalize();
  if (normal.dot(new Vector3((point.x - WARD.x) * 0.3, point.y - 0.6, point.z)) < 0)
    normal.negate();
  return { point, normal };
};

/**
 * Where ropes draw the storm cloth of the back out to the ground. Cloth that hangs free would beat
 * itself to pieces in the wind.
 */
export const PULLS = [
  { x: -5.5, y: 2.3, reach: 0.62 },
  { x: -7.1, y: 1.8, reach: 0.45 },
] as const;

/** The back between the ropes: it rises to a peak at each, and folds run away from there. */
export const drawn: Taut = (t, s) => {
  const { point, normal } = taut(t, s);
  if (point.z > 0) return { point, normal };
  for (const { x, y, reach } of PULLS) {
    const [dx, dy] = [point.x - x, point.y - y];
    const far = Math.hypot(dx, dy);
    const folds = 0.05 * Math.sin(Math.atan2(dy, dx) * 7 + x) * smoothstep(0.15, 0.7, far);
    const out = (reach + folds * 2) * Math.exp(-far / 0.62) + folds * Math.exp(-far / 1.6);
    point.addScaledVector(normal, out);
  }
  return { point, normal };
};

/** The peak of the cloth at a rope. */
export function pointOfPull({ x, y }: { x: number; y: number }): Vector3 {
  return drawn(placeOf(x), 1 - (y / RAIL.y) * FRONT).point.add(new Vector3(0, 0, -0.05));
}

/** The place on the front wall behind a point of the elevation. */
export function frontAt(x: number, y: number): Spot {
  const q = Math.min(1, y / (RAIL.y * sizeAt(x)));
  return taut(placeOf(x), q * FRONT);
}

/** Two long, low windows, at the height of somebody who sits up in bed. */
export const BAYS = [
  { x: -0.95, width: 5.0 },
  { x: 4.95, width: 5.4 },
] as const;
export const BAY = { y: 1.6, height: 1.66, radius: 0.32, front: 4.72, back: 3.1 } as const;

/** The crate with the wide door. */
export const DOOR = {
  x: -6.35,
  front: 5.05,
  depth: 3.3,
  width: 3.7,
  bottom: 0.14,
  top: 3.12,
  floor: 0.34,
} as const;

export const SOLIDS: readonly Solid[] = [
  ...BAYS.map(({ x, width }) =>
    crateSolid([x, BAY.y], [width + 0.1, BAY.height + 0.1], BAY.radius + 0.05, [
      BAY.back,
      BAY.front,
    ]),
  ),
  crateSolid(
    [DOOR.x, (DOOR.bottom + DOOR.top) / 2 - 0.6],
    [DOOR.width + 0.1, DOOR.top - DOOR.bottom + 1.3],
    0.39,
    [DOOR.front - DOOR.depth, DOOR.front],
  ),
];

/** The lamp of the clinic hangs above the ramp, from the end of the front rail. */
export const BEACON = new Vector3(DOOR.x - 0.1, 4.42, 6.02);
