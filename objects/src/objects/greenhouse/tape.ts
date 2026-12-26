import type { BufferGeometry, Vector3 } from 'three';
import { gridSurface } from '../../kit/shapes';
import { type Spot, tangentsOf } from '../../kit/soft-strap';

/**
 * Webbing seen from the outside: one face that stands on the film by its own thickness. There are
 * two straps in every bay of every greenhouse, so it has no edges of its own.
 */
export function tape(path: readonly Spot[], width: number, thickness: number): BufferGeometry {
  const tangents = tangentsOf(path.map(({ point }) => point));
  const row = (side: number): Vector3[] =>
    path.map(({ point, normal }, i) =>
      point
        .clone()
        .addScaledVector(tangents[i]!.clone().cross(normal).normalize(), (side * width) / 2)
        .addScaledVector(normal, thickness),
    );
  return gridSurface([row(-1), row(1)]);
}
