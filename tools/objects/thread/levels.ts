/** Simpler versions of a mesh, each with a known greatest distance from the first one. */

import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { Matrix4 } from 'three';
import { posed } from './joints.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** How much a change of direction, color, light, or surface counts, next to a change of place. */
const WEIGHTS = { facing: 0.16, color: 0.3, open: 0.12, spill: 0.1 };

const LOOKS = 8;
/** How much a change of place in another pose counts, and in how many poses at most. */
const POSED_WEIGHT = 0.7;
const MOST_POSES = 4;

/** Joins corners that are the same in everything. The simplifier needs that to see surfaces. */
export function welded({ corners, indices }: RawMesh): RawMesh {
  const found = new Map<string, number>();
  const kept: number[] = [];
  const renamed = new Uint32Array(indices.length);
  const names = new Map<number, number>();
  indices.forEach((corner, i) => {
    let name = names.get(corner);
    if (name === undefined) {
      const at = corner * STRIDE;
      const key = Array.from(corners.subarray(at, at + STRIDE), (value, k) =>
        Math.round(value * (k < AT.facing ? 20000 : k < AT.color ? 60 : 400)),
      ).join();
      name = found.get(key);
      if (name === undefined) {
        name = kept.length;
        kept.push(corner);
        found.set(key, name);
      }
      names.set(corner, name);
    }
    renamed[i] = name;
  });
  return { corners: pick(corners, kept), indices: withoutSlivers(renamed) };
}

function pick(corners: Float32Array, kept: readonly number[]): Float32Array {
  const out = new Float32Array(kept.length * STRIDE);
  kept.forEach((corner, i) =>
    out.set(corners.subarray(corner * STRIDE, (corner + 1) * STRIDE), i * STRIDE),
  );
  return out;
}

function withoutSlivers(indices: Uint32Array): Uint32Array {
  const out: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i]!, indices[i + 1]!, indices[i + 2]!];
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return Uint32Array.from(out);
}

/** Drops corners that no triangle uses, and puts the others in the order of their use. */
export function compacted({ corners, indices }: RawMesh): RawMesh {
  const names = new Map<number, number>();
  const kept: number[] = [];
  const renamed = indices.map((corner) => {
    let name = names.get(corner);
    if (name === undefined) {
      name = kept.length;
      names.set(corner, name);
      kept.push(corner);
    }
    return name;
  });
  return { corners: pick(corners, kept), indices: renamed };
}

export function joined(meshes: readonly RawMesh[]): RawMesh {
  const corners = new Float32Array(meshes.reduce((sum, mesh) => sum + mesh.corners.length, 0));
  const indices = new Uint32Array(meshes.reduce((sum, mesh) => sum + mesh.indices.length, 0));
  let corner = 0;
  let index = 0;
  for (const mesh of meshes) {
    corners.set(mesh.corners, corner);
    const first = corner / STRIDE;
    mesh.indices.forEach((value, i) => (indices[index + i] = value + first));
    corner += mesh.corners.length;
    index += mesh.indices.length;
  }
  return { corners, indices };
}

/**
 * Leaves out all that would change the outline by less than `error` meters. A skin that bends keeps
 * its outline in `poses` too.
 */
export function simplified(
  mesh: RawMesh,
  error: number,
  poses: readonly (readonly Matrix4[])[] = [],
): RawMesh {
  const count = mesh.corners.length / STRIDE;
  const places = new Float32Array(count * 3);
  const bent = poses.slice(0, MOST_POSES).map((matrices) => posed(mesh, matrices).corners);
  const width = LOOKS + bent.length * 3;
  const looks = new Float32Array(count * width);
  for (let i = 0; i < count; i += 1) {
    const at = i * STRIDE;
    places.set(mesh.corners.subarray(at, at + 3), i * 3);
    looks.set(mesh.corners.subarray(at + AT.facing, at + AT.facing + 3), i * width);
    for (let c = 0; c < 3; c += 1)
      looks[i * width + 3 + c] = Math.sqrt(Math.max(0, mesh.corners[at + AT.color + c]!));
    looks[i * width + 6] = mesh.corners[at + AT.open]!;
    looks[i * width + 7] = Math.sqrt(mesh.corners[at + AT.spill]!);
    bent.forEach((corners, k) =>
      looks.set(corners.subarray(at, at + 3), i * width + LOOKS + k * 3),
    );
  }
  // The simplifier measures places against the size of the mesh, and all else as it is.
  const poseWeight = bent.length > 0 ? POSED_WEIGHT / Math.max(1e-6, sizeOf(mesh)) : 0;
  const { facing, color, open, spill } = WEIGHTS;
  const [indices] = MeshoptSimplifier.simplifyWithAttributes(
    mesh.indices,
    places,
    3,
    looks,
    width,
    [
      ...[facing, facing, facing, color, color, color, open, spill],
      ...new Array<number>(bent.length * 3).fill(poseWeight),
    ],
    null,
    0,
    error,
    // From afar, hard edges may be rounded off, or thousands of small boxes would stay as they are.
    error < 0.01 ? ['ErrorAbsolute', 'Prune'] : ['ErrorAbsolute', 'Prune', 'Permissive'],
  );
  return compacted({ corners: mesh.corners, indices });
}

/** Longest side of the box around a mesh, in meters. */
export function sizeOf({ corners }: RawMesh): number {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < corners.length; i += STRIDE)
    for (let k = 0; k < 3; k += 1) {
      low[k] = Math.min(low[k]!, corners[i + k]!);
      high[k] = Math.max(high[k]!, corners[i + k]!);
    }
  return Math.max(...low.map((value, k) => high[k]! - value));
}

/** Tells which corners of `fine` are still there in `coarse`. */
export function survivors(fine: RawMesh, coarse: RawMesh): (corner: number) => boolean {
  const keyAt = ({ corners }: RawMesh, corner: number): string =>
    corners.subarray(corner * STRIDE, corner * STRIDE + AT.color).join();
  const left = new Set<string>();
  for (let i = 0; i < coarse.corners.length / STRIDE; i += 1) left.add(keyAt(coarse, i));
  const stays = Uint8Array.from({ length: fine.corners.length / STRIDE }, (_, i) =>
    left.has(keyAt(fine, i)) ? 1 : 0,
  );
  return (corner) => stays[corner] === 1;
}

export const ready = MeshoptSimplifier.ready;
