/** Takes the parts of a moving object apart, and looks at them in more than one pose. */

import type { Matrix4 } from 'three';
import { isIndoors } from '../../../src/view/objects/model.ts';
import { posed } from './joints.ts';
import { compacted } from './levels.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';
import { shade, treeOf, type Surroundings } from './shade.ts';

/** Whether a mesh bends between bones. All corners of one body agree about that. */
export const isSkin = ({ corners, indices }: RawMesh): boolean =>
  indices.length > 0 && corners[indices[0]! * STRIDE + AT.skin] === 1;

/** One mesh for what stands still, one for every joint that moves as a whole, and one for skins. */
export function bodiesOf({ corners, indices }: RawMesh): RawMesh[] {
  const bodies = new Map<number, number[]>();
  for (let i = 0; i < indices.length; i += 3) {
    const at = indices[i]! * STRIDE;
    const body = corners[at + AT.skin] === 1 ? -1 : corners[at + AT.joint]!;
    const list = bodies.get(body);
    if (list) list.push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
    else bodies.set(body, [indices[i]!, indices[i + 1]!, indices[i + 2]!]);
  }
  return [...bodies.values()].map((list) => compacted({ corners, indices: Uint32Array.from(list) }));
}

/**
 * Lets the parts that move as a whole have the light of the pose in which they see most of the sky.
 * The back of a door is black while it is closed, and that is when nobody sees it.
 */
export function brightened(
  mesh: RawMesh,
  hiding: RawMesh,
  poses: readonly (readonly Matrix4[])[],
  around: Surroundings,
): void {
  const rows: number[] = [];
  for (let i = 0; i < mesh.corners.length; i += STRIDE)
    if (mesh.corners[i + AT.joint]! > 0 && mesh.corners[i + AT.skin] === 0) rows.push(i);
  if (rows.length === 0) return;
  for (const matrices of poses) {
    const corners = new Float32Array(rows.length * STRIDE);
    rows.forEach((at, i) => corners.set(mesh.corners.subarray(at, at + STRIDE), i * STRIDE));
    const there = posed({ corners, indices: new Uint32Array(0) }, matrices);
    shade(there, treeOf(posed(hiding, matrices)), () => true, around);
    rows.forEach((at, i) => {
      const other = there.corners.subarray(i * STRIDE, (i + 1) * STRIDE);
      const keep = (k: number): void => {
        mesh.corners[at + k] = Math.max(mesh.corners[at + k]!, other[k]!);
      };
      keep(AT.open);
      if (isIndoors(other[AT.finish]!)) keep(AT.gloss);
    });
  }
}
