import { type BufferGeometry, Vector3 } from 'three';
import { gridSurface, orientOutward, rod as plainRod } from '../../kit/shapes';

/** An outline turned around an upright axis. Smooth, for tanks, bells, and plates. */
export const upright = (
  outline: readonly (readonly [radius: number, y: number])[],
  [x, y0, z]: readonly [number, number, number],
  sides = 20,
): BufferGeometry =>
  orientOutward(
    gridSurface(
      outline.map(([radius, y]) =>
        Array.from({ length: sides }, (_, i) => {
          const angle = (i / sides) * Math.PI * 2;
          return new Vector3(x + Math.sin(angle) * radius, y0 + y, z + Math.cos(angle) * radius);
        }),
      ),
      { closed: true },
    ),
  );

/**
 * A rod that ends a little past both places, so that no two rods share a point. The page draws thin
 * rods anew from their middle lines, and it takes rods that share the middle of their ends for one:
 * a stay then ran to the foot of the brace beside it.
 */
export function rod(from: Vector3, to: Vector3, radius: number, sides?: number): BufferGeometry {
  const past = to
    .clone()
    .sub(from)
    .setLength(radius * 0.4);
  return plainRod(from.clone().sub(past), to.clone().add(past), radius, sides);
}

/** Light that falls on the ship from outside. */
export interface Beam {
  position: Vector3;
  target: Vector3;
  halfAngle: number;
  intensity: number;
  /** False for what a lit floor throws back. The page has no switch for it. */
  isLamp: boolean;
}

/** Where somebody can be, on the floor below them, and the way they face. */
export interface Spot {
  at: Vector3;
  heading: number;
  seated: boolean;
}
