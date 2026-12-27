/**
 * The ground as the mesh of the planet draws it. Its triangles grow with the distance from the town,
 * and whatever lies on them has to stand on the triangles, not on the ground that they stand for.
 */

import type { TerrainMeshData } from './terrain-mesh.ts';

type Drawn = Pick<TerrainMeshData, 'positions' | 'segments'>;

/** Distance of each ring of corners from the middle of the town, up to `farthest` meters. */
export function ringsOf({ positions, segments }: Drawn, farthest: number): Float64Array {
  const rings: number[] = [];
  for (let i = 1; i + segments < positions.length / 3; i += segments) {
    const far = Math.hypot(positions[i * 3]!, positions[i * 3 + 2]!);
    if (far > farthest) break;
    rings.push(far);
  }
  return Float64Array.from(rings);
}

/**
 * Height of the ground as the mesh of the planet draws it, for places up to `farthest` meters from
 * the town. Far out, its triangles are larger than small craters and cut off their rims.
 */
export function drawnGround(mesh: Drawn, farthest: number): (x: number, z: number) => number {
  const rings = ringsOf(mesh, farthest * 1.1);
  const height = (corner: number): number => mesh.positions[corner * 3 + 1]!;
  return (x, z) => {
    const [a, b, c, u, v, w] = triangleAt(x, z, mesh.segments, rings);
    return height(a) * u + height(b) * v + height(c) * w;
  };
}

/** The triangle of the planet's mesh that a place lies in: its corners, and the share of each. */
export function triangleAt(
  x: number,
  z: number,
  segments: number,
  rings: Float64Array,
): [a: number, b: number, c: number, u: number, v: number, w: number] {
  const far = Math.hypot(x, z);
  let low = 0;
  let high = rings.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (rings[middle]! <= far) low = middle;
    else high = middle;
  }
  const out = Math.min(Math.max((far - rings[low]!) / (rings[high]! - rings[low]!), 0), 1);
  const around = (Math.atan2(z, x) / (Math.PI * 2)) * segments;
  // Every other ring is turned by half a step.
  const isEven = low % 2 === 0;
  const skewed = isEven ? around - 0.5 * out : around - 0.5 + 0.5 * out;
  const j = Math.floor(skewed);
  const f = skewed - j;
  const corner = (ring: number, k: number): number =>
    1 + ring * segments + ((((j + k) % segments) + segments) % segments);
  const [a, b, c, d] = [corner(low, 0), corner(low, 1), corner(high, 0), corner(high, 1)];
  if (isEven)
    return f + out <= 1 ? [a, b, c, 1 - f - out, f, out] : [b, c, d, 1 - out, 1 - f, f + out - 1];
  return f >= out ? [a, b, d, 1 - f, f - out, out] : [a, d, c, 1 - out, f, out - f];
}
