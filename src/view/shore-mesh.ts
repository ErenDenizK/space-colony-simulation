/**
 * Smaller triangles where waves arrive.
 *
 * The ground of a plain needs no triangle smaller than some meters, but the front of a breaking wave
 * is one or two meters wide. So the triangles in the surf are cut in half until they are small
 * enough. Neighbors share every new corner, and no gap can open.
 */

import type { Lay } from './shore.ts';
import { coastAt } from './shore.ts';
import type { TerrainMeshData } from './terrain-mesh.ts';

/** Longest side of a triangle in the surf: at least so many meters, and this share of the way to it. */
export const SURF_STEP = { least: 1.3, ratio: 0.0065 };
/** Between these heights above the sea, waves break and run up, in meters. */
const SURF_ZONE = { from: -9, to: 1.8 };
/** Rounds of cutting. Each one halves the longest sides. */
const ROUNDS = 4;

/** Returns the mesh with small triangles in the surf around the town. */
export function refineSurf(
  mesh: TerrainMeshData,
  lay: Lay,
  /** How far the tide has fallen, how far out it bares the ground, and how high that lies. */
  bared?: {
    ebb: number;
    reach: number;
    at: (x: number, z: number) => { y: number; sea: number } | null;
  },
): TerrainMeshData {
  const positions = Array.from(mesh.positions);
  const normals = Array.from(mesh.normals);
  const ground = Array.from(mesh.ground);
  const cover = Array.from(mesh.cover);
  const holes = Array.from(mesh.holes);
  const sea = Array.from(mesh.sea);
  const reach = Math.max(lay.half * 0.8, bared?.reach ?? 0);
  const to = SURF_ZONE.to + (bared?.ebb ?? 0);

  const inSurf = (at: number): boolean => {
    const height = sea[at]!;
    return (
      height > SURF_ZONE.from &&
      height < to &&
      Math.max(Math.abs(positions[at * 3]!), Math.abs(positions[at * 3 + 2]!)) < reach
    );
  };
  const long = (a: number, b: number): boolean => {
    const [ax, az] = [positions[a * 3]!, positions[a * 3 + 2]!];
    const [bx, bz] = [positions[b * 3]!, positions[b * 3 + 2]!];
    const away = Math.hypot(ax + bx, az + bz) / 2;
    return (
      Math.hypot(ax - bx, az - bz) > Math.max(SURF_STEP.least, SURF_STEP.ratio * away) * 1.5 &&
      (inSurf(a) || inSurf(b))
    );
  };

  /** The corner in the middle of a side. Both triangles beside it get the same one. */
  const middles = new Map<number, number>();
  const middleOf = (a: number, b: number): number => {
    const key = a < b ? a * 2 ** 26 + b : b * 2 ** 26 + a;
    const known = middles.get(key);
    if (known !== undefined) return known;
    const at = sea.length;
    const mean = (values: number[], size: number): void => {
      for (let i = 0; i < size; i += 1)
        values.push((values[a * size + i]! + values[b * size + i]!) / 2);
    };
    mean(positions, 3);
    mean(normals, 3);
    mean(ground, 4);
    mean(cover, 4);
    mean(holes, 1);
    mean(sea, 1);
    const coast = coastAt(lay, positions[at * 3]!, positions[at * 3 + 2]!);
    if (coast) sea[at] = Math.min(coast.sea, 100);
    const own = bared?.at(positions[at * 3]!, positions[at * 3 + 2]!);
    if (own) {
      positions[at * 3 + 1] = own.y;
      sea[at] = own.sea;
    }
    middles.set(key, at);
    return at;
  };

  let patches = mesh.patches.map(({ start, count }) => mesh.indices.subarray(start, start + count));
  const levels: Uint32Array[][] = [];
  for (let round = 0; round < ROUNDS; round += 1) {
    let cut = 0;
    levels.push(patches);
    patches = patches.map((triangles) => {
      const next: number[] = [];
      for (let i = 0; i < triangles.length; i += 3) {
        let [a, b, c] = [triangles[i]!, triangles[i + 1]!, triangles[i + 2]!];
        let sides = [long(a, b), long(b, c), long(c, a)];
        const count = sides.filter(Boolean).length;
        if (count === 0) {
          next.push(a, b, c);
          continue;
        }
        cut += 1;
        if (count === 3) {
          const [ab, bc, ca] = [middleOf(a, b), middleOf(b, c), middleOf(c, a)];
          next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
          continue;
        }
        // Turned so that the first side is cut, and with two of them, the last one is not.
        while (!sides[0] || (count === 2 && sides[2])) {
          [a, b, c] = [b, c, a];
          sides = [sides[1]!, sides[2]!, sides[0]!];
        }
        const ab = middleOf(a, b);
        if (count === 1) next.push(a, ab, c, ab, b, c);
        else {
          const bc = middleOf(b, c);
          next.push(ab, b, bc, a, ab, bc, a, bc, c);
        }
      }
      return Uint32Array.from(next);
    });
    if (cut === 0) break;
  }

  const indices = new Uint32Array(patches.reduce((sum, { length }) => sum + length, 0));
  let start = 0;
  const ranges = patches.map((triangles, i) => {
    const patch = { ...mesh.patches[i]!, start, count: triangles.length };
    indices.set(triangles, start);
    start += triangles.length;
    return patch;
  });
  return {
    segments: mesh.segments,
    rings: mesh.rings,
    positions: Float32Array.from(positions),
    normals: Int16Array.from(normals),
    ground: Uint8Array.from(ground),
    cover: Uint8Array.from(cover),
    holes: Float32Array.from(holes),
    sea: Float32Array.from(sea),
    indices,
    patches: ranges,
    blocks: mesh.blocks,
    ...({ levels } as object),
  };
}
