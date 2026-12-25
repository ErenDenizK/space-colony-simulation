/** Writes a mesh the way the page reads it. */

import { gzipSync } from 'node:zlib';
import {
  encodeCorners,
  normalBytes,
  paintBytes,
  spillByte,
  traitBytes,
  type Corners,
} from '../../../src/view/objects/corners.ts';
import { FINISH } from '../../../src/view/objects/model.ts';
import { compacted } from './levels.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/**
 * Sorts triangles into solid parts, thin bars, and films, because each is drawn in its own
 * way. With `moves`, corners also say which joints carry them.
 */
export function toCorners(mesh: RawMesh, moves = false): Corners {
  const groups: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const corner = mesh.indices[i]! * STRIDE;
    const film = mesh.corners[corner + AT.finish] === FINISH.film;
    const group = film ? 2 : mesh.corners[corner + AT.bar]! > 0 ? 1 : 0;
    groups[group]!.push(mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!);
  }
  const { corners, indices } = compacted({
    corners: mesh.corners,
    indices: Uint32Array.from(groups.flat()),
  });
  const count = corners.length / STRIDE;
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  const paint = new Uint8Array(count * 4);
  const trait = new Uint8Array(count * 4);
  const joint = new Uint8Array(count * 4);
  for (let i = 0; i < count; i += 1) {
    const c = corners.subarray(i * STRIDE, (i + 1) * STRIDE);
    position.set(c.subarray(0, 3), i * 3);
    normal.set(normalBytes(c[AT.facing]!, c[AT.facing + 1]!, c[AT.facing + 2]!, c[AT.open]!), i * 4);
    paint.set(paintBytes(c[AT.color]!, c[AT.color + 1]!, c[AT.color + 2]!, c[AT.finish]!), i * 4);
    const outside = c[AT.finish] === FINISH.solid || c[AT.finish] === FINISH.soil;
    const slot = outside ? spillByte(c[AT.spill]!) : c[AT.slot]!;
    trait.set(traitBytes(c[AT.gloss]!, slot, c[AT.soiled]!, c[AT.bar]!), i * 4);
    joint.set([c[AT.joint]!, c[AT.second]!, Math.round(c[AT.share]! * 255)], i * 4);
  }
  const parts = [groups[0].length, groups[1].length, groups[2].length] as const;
  const packed = { position, normal, paint, trait, index: indices, parts };
  return moves ? { ...packed, joint } : packed;
}

export function packed(mesh: RawMesh, moves = false): Uint8Array {
  return gzipSync(encodeCorners(toCorners(mesh, moves)), { level: 9 });
}
