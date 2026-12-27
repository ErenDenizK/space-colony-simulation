import { Vector3 } from 'three';

/**
 * The crate of the house (CRATE in house/crate.ts), in meters: what the ship carries is what the
 * colony opens. Copied, not imported, so that a scene with a ship does not load the whole house.
 */
export const BOX = {
  width: 2.58,
  height: 2.92,
  depth: 3.96,
  radius: 0.34,
  wall: 0.13,
};
export const HOOP = { at: 0.825, half: 0.06 };

/** Half of the slot between the two stacks. The spine, its tanks, and the locks stand in it. */
export const GAP_HALF = 0.55;
/** Middle of a stack, and its outer wall. */
export const STACK_X = GAP_HALF + BOX.width / 2;
export const OUTER_X = GAP_HALF + BOX.width;
export const FRONT_Z = BOX.depth / 2;

/** The thrust frame lies between these heights, and the crates stand on it. */
export const FRAME = { bottom: 2.06, top: 2.44, halfX: 3.02, halfZ: 1.86 };
export const LOWER_BOTTOM = 2.5;
export const UPPER_BOTTOM = LOWER_BOTTOM + BOX.height + 0.16;
export const LOWER_MIDDLE = LOWER_BOTTOM + BOX.height / 2;
export const UPPER_MIDDLE = UPPER_BOTTOM + BOX.height / 2;
export const STACK_TOP = UPPER_BOTTOM + BOX.height;

export const POST = { z: 1.72, width: 0.42, depth: 0.3, top: STACK_TOP + 0.42 };
export const MAST = { width: 0.34, top: 12.95 };

/** The clamp that holds the neck of the cloak on the mast. */
export const COLLAR = { y: 12.3, height: 0.17, half: 0.275 };

/** Where the crane swings to: far enough out that air stays between load, window, and rear leg. */
export const HOOK = new Vector3(6.3, 0, -3.5);
export const BOOM_Y = STACK_TOP + 1.3;

export interface Leg {
  hip: Vector3;
  foot: Vector3;
}

/**
 * The front feet stand out to the sides, because the lid of the cabin swings down between them: 35 cm
 * of air stay between lid and leg on the whole way. The
 * rear feet reach backward, where the load on the crane pulls.
 */
const FEET = {
  front: { hipZ: 1.4, x: 5.1, z: 2.4 },
  rear: { hipZ: -1.7, x: 4.0, z: -3.95 },
};
export const LEGS: readonly Leg[] = [FEET.front, FEET.rear].flatMap(({ hipZ, x, z }) =>
  [1, -1].map((side) => ({
    hip: new Vector3(side * 2.86, 2.3, hipZ),
    foot: new Vector3(side * x, 0, z),
  })),
);

export const at3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** A curve through [key, value] pairs, smooth at every pair and flat beyond the ends. */
export function curve(points: readonly (readonly [number, number])[], key: number): number {
  const last = points.length - 1;
  if (key <= points[0]![0]) return points[0]![1];
  if (key >= points[last]![0]) return points[last]![1];
  let i = 0;
  while (key > points[i + 1]![0]) i += 1;
  const slope = (n: number): number => {
    const a = points[Math.max(0, n - 1)]!;
    const b = points[Math.min(last, n + 1)]!;
    return (b[1] - a[1]) / (b[0] - a[0]);
  };
  const [k0, p0] = points[i]!;
  const [k1, p1] = points[i + 1]!;
  const span = k1 - k0;
  const u = (key - k0) / span;
  const [u2, u3] = [u * u, u * u * u];
  return (
    (2 * u3 - 3 * u2 + 1) * p0 +
    (u3 - 2 * u2 + u) * slope(i) * span +
    (3 * u2 - 2 * u3) * p1 +
    (u3 - u2) * slope(i + 1) * span
  );
}
