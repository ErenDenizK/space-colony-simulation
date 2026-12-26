import type { BufferGeometry, Mesh, Object3D, Vector3 } from 'three';
import type { HomeDescription } from '../../homes/description';
import { mirrorDoorway } from '../../homes/doorway';

/**
 * The same plan with its sides changed. A house turns its closed end to the wind and its open one to
 * the neighbor, and on the other side of the lane that is the other way around.
 */

/** Changes the sides of everything below a node that has not been turned yet. */
export function mirrorObject(root: Object3D): void {
  root.traverse((child) => {
    child.position.x *= -1;
    const { geometry } = child as Partial<Mesh>;
    if (geometry) mirrorGeometry(geometry);
  });
}

function mirrorGeometry(geometry: BufferGeometry): void {
  for (const name of ['position', 'normal']) {
    const attribute = geometry.getAttribute(name);
    for (let i = 0; i < attribute.count; i += 1) attribute.setX(i, -attribute.getX(i));
  }
  // A mirrored triangle shows its back, so its corners change places as well.
  const { count } = geometry.getAttribute('position');
  const index = geometry.index?.array ?? Array.from({ length: count }, (_, i) => i);
  geometry.setIndex(
    Array.from(index, (_, i) => index[i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1]!),
  );
}

export const mirrorPoint = (point: Vector3): Vector3 => point.setX(-point.x);

type Point = readonly [number, number, number];
const flipped = ([x, y, z]: Point): Point => [-x, y, z];

export const mirrorDescription = (about: HomeDescription): HomeDescription => ({
  ...about,
  lamps: about.lamps.map((lamp) => ({ ...lamp, at: flipped(lamp.at) })),
  windows: about.windows.map((o) => ({ ...o, center: flipped(o.center), heading: -o.heading })),
  stands: about.stands.map((s) => ({ ...s, at: flipped(s.at), heading: -s.heading })),
  ...(about.door && { door: mirrorDoorway(about.door) }),
});
