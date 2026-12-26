import { Mesh, type Object3D, Vector3 } from 'three';
import type { HomeDescription, Point } from '../../homes/description';

type Stand = HomeDescription['stands'][number];

/** Where the eye ends, seen from the middle of the glass, in meters. */
const EYE = new Vector3(0.88, 0.15, 3.7);
/** Points of a face around its middle, and how many of them must be in sight. */
const FACE = [
  [0, 0],
  [-0.07, 0],
  [0.07, 0],
  [0, -0.08],
  [0, 0.08],
] as const;
const ENOUGH_OF_FACE = 4;
/** Shoulders need this much air to each side. */
const ELBOW_METERS = 0.17;

/** Triangles as nine numbers each. */
type Triangles = readonly number[];

/** All triangles of what hides or touches a person. */
function gather(root: Object3D): number[] {
  const found: number[] = [];
  const p = new Vector3();
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    if (
      !(child instanceof Mesh) ||
      !['shell', 'wall', 'room', 'hard', 'lantern'].includes(child.name)
    )
      return;
    const { position } = child.geometry.attributes;
    const index = child.geometry.index!;
    for (let i = 0; i < index.count; i += 1)
      found.push(
        ...p.fromBufferAttribute(position, index.getX(i)).applyMatrix4(child.matrixWorld).toArray(),
      );
  });
  return found;
}

/** Only the triangles that reach into a box. */
function within(all: Triangles, low: Vector3, high: Vector3): number[] {
  const [least, most] = [low.toArray(), high.toArray()];
  const kept: number[] = [];
  for (let i = 0; i < all.length; i += 9) {
    let isIn = true;
    for (let axis = 0; isIn && axis < 3; axis += 1) {
      const [a, b, c] = [all[i + axis]!, all[i + 3 + axis]!, all[i + 6 + axis]!];
      isIn = Math.min(a, b, c) <= most[axis]! && Math.max(a, b, c) >= least[axis]!;
    }
    if (isIn) for (let k = 0; k < 9; k += 1) kept.push(all[i + k]!);
  }
  return kept;
}

/** True if nothing crosses the line between two points. */
function isOpen(triangles: Triangles, from: Vector3, to: Vector3): boolean {
  const way = to.clone().sub(from);
  const [a, ab, ac, across, away, turned] = Array.from({ length: 6 }, () => new Vector3());
  for (let i = 0; i < triangles.length; i += 9) {
    a!.fromArray(triangles, i);
    ab!.fromArray(triangles, i + 3).sub(a!);
    ac!.fromArray(triangles, i + 6).sub(a!);
    across!.crossVectors(way, ac!);
    const size = ab!.dot(across!);
    if (Math.abs(size) < 1e-12) continue;
    away!.subVectors(from, a!);
    const u = away!.dot(across!) / size;
    if (u < 0 || u > 1) continue;
    turned!.crossVectors(away!, ab!);
    const v = way.dot(turned!) / size;
    if (v < 0 || u + v > 1) continue;
    const t = ac!.dot(turned!) / size;
    if (t > 0 && t < 1) return false;
  }
  return true;
}

/**
 * The places from which a face looks out at whoever arrives. A leaf or a post may hide somebody in
 * one plan and not in the next, or leave no room for shoulders, so this is measured on what was
 * built and not foreseen.
 */
export function seenFrom(root: Object3D, middle: Point, stands: readonly Stand[]): Stand[] {
  const eye = new Vector3(...middle).add(EYE);
  const all = gather(root);
  return stands.filter(({ at: [x, y, z], seated, low }) => {
    const face = new Vector3(x, y + (low ? 1 : seated ? 1.16 : 1.6), z);
    const about = new Vector3(0.1, 0.1, 0.1);
    const between = within(all, face.clone().min(eye).sub(about), face.clone().max(eye).add(about));
    const seen = FACE.filter(([dx, dy]) => {
      const point = face.clone().add(new Vector3(dx, dy, 0));
      // The front of the face, not its middle.
      return isOpen(between, eye, point.lerp(eye, 0.13 / point.distanceTo(eye)));
    });
    if (seen.length < ENOUGH_OF_FACE) return false;
    const heights = low ? [0.5, 0.8] : seated ? [0.75, 0.95, 1.15] : [0.95, 1.3, 1.55];
    const reach = new Vector3(ELBOW_METERS, 0, ELBOW_METERS);
    const near = within(
      all,
      new Vector3(x, y, z).sub(reach),
      new Vector3(x, y + 1.8, z).add(reach),
    );
    return heights.every((h) =>
      Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2).every((angle) => {
        const from = new Vector3(x, y + h, z);
        const side = new Vector3(Math.cos(angle), 0, Math.sin(angle));
        return isOpen(near, from, side.multiplyScalar(ELBOW_METERS).add(from));
      }),
    );
  });
}
