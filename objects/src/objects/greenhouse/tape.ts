import type { BufferGeometry, Vector3 } from 'three';
import { gridSurface } from '../../kit/shapes';
import { type Spot, tangentsOf } from '../../kit/soft-strap';

/**
 * Webbing that nobody can touch: over the blanket or behind. It has a face and two
 * edges, and no underside, because it lies on the film.
 */
export function tape(path: readonly Spot[], width: number, thickness: number): BufferGeometry {
  const tangents = tangentsOf(path.map(({ point }) => point));
  const row = (side: number, up: number): Vector3[] =>
    path.map(({ point, normal }, i) =>
      point
        .clone()
        .addScaledVector(tangents[i]!.clone().cross(normal).normalize(), (side * width) / 2)
        .addScaledVector(normal, up),
    );
  const inset = 1 - (2 * thickness * 0.4) / width;
  return gridSurface([row(-1, 0), row(-inset, thickness), row(inset, thickness), row(1, 0)]);
}
