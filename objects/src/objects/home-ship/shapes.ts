import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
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
 * The page finds thin rods by what a round one would weigh, and draws them anew so that they never
 * break into dots. A rod with fewer flat sides than this is too far from round to be found.
 */
const FEWEST_SIDES = 6;

/**
 * A rod that ends a little past both places, so that no two rods share a point. The page draws thin
 * rods anew from their middle lines, and it takes rods that share the middle of their ends for one:
 * a stay then ran to the foot of the brace beside it.
 */
export function rod(
  from: Vector3,
  to: Vector3,
  radius: number,
  sides = FEWEST_SIDES,
): BufferGeometry {
  if (sides < FEWEST_SIDES) throw new Error(`A rod with ${sides} sides falls apart from afar`);
  const past = to
    .clone()
    .sub(from)
    .setLength(radius * 0.4);
  return plainRod(from.clone().sub(past), to.clone().add(past), radius, sides);
}

/**
 * A rope along a line that bends gently. Unlike the one of the kit it has closed ends, without which
 * the page would not find it, as it has to: see `rod`.
 */
export function cord(line: readonly Vector3[], radius: number, sides = 7): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const put = (at: Vector3, normal: Vector3): number => {
    positions.push(at.x, at.y, at.z);
    normals.push(normal.x, normal.y, normal.z);
    return positions.length / 3 - 1;
  };
  let side = new Vector3(0.31, 0.2, 0.93);
  const rings = line.map((point, i) => {
    const along = (line[i + 1] ?? point)
      .clone()
      .sub(line[i - 1] ?? point)
      .normalize();
    side = side.clone().addScaledVector(along, -side.dot(along)).normalize();
    const other = along.clone().cross(side);
    const spokes = Array.from({ length: sides }, (_, k) => {
      const angle = (k / sides) * Math.PI * 2;
      return side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
    });
    return { along, point, spokes };
  });
  const round = rings.map(({ point, spokes }) =>
    spokes.map((spoke) => put(point.clone().addScaledVector(spoke, radius), spoke)),
  );
  for (let i = 1; i < round.length; i += 1)
    for (let k = 0; k < sides; k += 1) {
      const next = (k + 1) % sides;
      const [a, b] = [round[i - 1]![k]!, round[i - 1]![next]!];
      const [c, d] = [round[i]![k]!, round[i]![next]!];
      indices.push(a, b, d, a, d, c);
    }
  for (const [ring, sign] of [
    [rings[0]!, -1],
    [rings.at(-1)!, 1],
  ] as const) {
    const facing = ring.along.clone().multiplyScalar(sign);
    const cap = ring.spokes.map((spoke) =>
      put(ring.point.clone().addScaledVector(spoke, radius), facing),
    );
    for (let k = 2; k < sides; k += 1)
      indices.push(cap[0]!, cap[sign > 0 ? k - 1 : k]!, cap[sign > 0 ? k : k - 1]!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(Float32Array.from(normals), 3));
  geometry.setIndex(indices);
  return geometry;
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
