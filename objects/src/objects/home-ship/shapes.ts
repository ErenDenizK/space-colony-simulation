import { type BufferGeometry, Vector3 } from 'three';
import { gridSurface, orientOutward } from '../../kit/shapes';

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
