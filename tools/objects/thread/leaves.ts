/**
 * Beds of plants, as one even surface each.
 *
 * Thousands of leaves are smaller than a pixel from a few hundred meters. If they only got fewer,
 * the bare beds would show between them, and a whole greenhouse would turn from green to brown.
 * So from afar, a surface takes their place that is as high, as wide, and as green as they are.
 */

import { FINISH } from '../../../src/view/objects/model.ts';
import { areaOf, compacted, joined } from './levels.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

/** Nothing else in a room is as green as leaves. The shader tells them the same way. */
const GREEN = 1.25;
/** With fewer square meters of leaves, a mesh has a pot on a shelf, and no beds. */
const LEAST_LEAVES = 10;
/** Square meters of leaves above each square meter of a bed, from which on it looks covered. */
const LEAST_COVER = 0.35;
/** Share of the leaves that lie below the surface, and below its lower edge. */
const TOP = 0.75;
const FOOT = 0.08;
/**
 * The leaves on top of a bed see more of the sky than the mean of all of them, and turned to all
 * sides, they catch less light of a lamp than a level surface. Found by drawing both.
 */
const OPENER = 1.2;
const DIMMER = 0.8;

/** What all leaves of a cell have in common. */
interface Cell {
  area: number;
  top: number;
  foot: number;
  /** Sums of the numbers of all corners, each as often as its leaf has square meters. */
  sums: Float64Array;
}

function isLeaf(corners: Float32Array, corner: number): boolean {
  const at = corner * STRIDE;
  const [red, green, blue] = [0, 1, 2].map((k) => corners[at + AT.color + k]!) as [
    number,
    number,
    number,
  ];
  return corners[at + AT.finish] === FINISH.room && green > GREEN * Math.max(red, blue);
}

/** Puts one surface over each bed, out of cells of `size` meters. Leaves other meshes as they are. */
export function withBeds(mesh: RawMesh, size: number): RawMesh {
  const { corners, indices } = mesh;
  const rest: number[] = [];
  const rooms = new Map<number, { i: number; area: number }[]>();
  let all = 0;
  for (let i = 0; i < indices.length; i += 3) {
    if (!isLeaf(corners, indices[i]!)) {
      rest.push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
      continue;
    }
    const area = areaOf({ corners, indices: indices.subarray(i, i + 3) });
    const room = corners[indices[i]! * STRIDE + AT.slot]!;
    const known = rooms.get(room);
    if (known) known.push({ i, area });
    else rooms.set(room, [{ i, area }]);
    all += area;
  }
  if (all < LEAST_LEAVES) return mesh;
  const beds = [...rooms.values()].map((leaves) => bedOf(mesh, leaves, size));
  return joined([compacted({ corners, indices: Uint32Array.from(rest) }), ...beds]);
}

function bedOf(
  { corners, indices }: RawMesh,
  leaves: readonly { i: number; area: number }[],
  size: number,
): RawMesh {
  const middle = (i: number, k: number): number =>
    [0, 1, 2].reduce((sum, c) => sum + corners[indices[i + c]! * STRIDE + k]!, 0) / 3;
  const low = [0, 2].map((k) => leaves.reduce((least, { i }) => Math.min(least, middle(i, k)), Infinity)) as [
    number,
    number,
  ];
  const found = new Map<string, { i: number; area: number }[]>();
  for (const leaf of leaves) {
    const key = `${Math.floor((middle(leaf.i, 0) - low[0]) / size)} ${Math.floor((middle(leaf.i, 2) - low[1]) / size)}`;
    const cell = found.get(key);
    if (cell) cell.push(leaf);
    else found.set(key, [leaf]);
  }
  const cells = new Map<string, Cell>();
  for (const [key, own] of found) {
    const area = own.reduce((sum, leaf) => sum + leaf.area, 0);
    if (area < LEAST_COVER * size ** 2) continue;
    const heights = own
      .map((leaf) => ({ y: middle(leaf.i, 1), area: leaf.area }))
      .sort((a, b) => a.y - b.y);
    const heightAt = (share: number): number => {
      let below = 0;
      return heights.find((one) => (below += one.area) >= share * area)!.y;
    };
    const sums = new Float64Array(STRIDE);
    for (const leaf of own)
      for (let k = 0; k < STRIDE; k += 1) sums[k]! += middle(leaf.i, k) * leaf.area;
    cells.set(key, { area, top: heightAt(TOP), foot: heightAt(FOOT), sums });
  }

  const out: number[] = [];
  const triangles: number[] = [];
  const cellAt = (x: number, z: number): Cell | undefined => cells.get(`${x} ${z}`);
  /** The cells that share a corner of the grid. */
  const around = (x: number, z: number): Cell[] =>
    [cellAt(x, z), cellAt(x - 1, z), cellAt(x, z - 1), cellAt(x - 1, z - 1)].filter(
      (cell) => cell !== undefined,
    );
  const heightOf = (x: number, z: number, key: 'top' | 'foot'): number => {
    const near = around(x, z);
    return near.reduce((sum, cell) => sum + cell[key], 0) / near.length;
  };
  const corner = (x: number, z: number, key: 'top' | 'foot', facing: readonly number[]): number => {
    const near = around(x, z);
    const area = near.reduce((sum, cell) => sum + cell.area, 0);
    const at = out.length;
    for (let k = 0; k < STRIDE; k += 1)
      out.push(near.reduce((sum, cell) => sum + cell.sums[k]!, 0) / area);
    out[at] = low[0] + x * size;
    out[at + 1] = heightOf(x, z, key);
    out[at + 2] = low[1] + z * size;
    out[at + AT.open] = Math.min(1, out[at + AT.open]! * OPENER);
    out[at + AT.gloss]! *= DIMMER;
    const long = Math.hypot(...facing);
    facing.forEach((value, k) => (out[at + AT.facing + k] = value / long));
    return at / STRIDE;
  };
  const face = (a: number, b: number, c: number, d: number): void => {
    triangles.push(a, b, c, a, c, d);
  };
  for (const key of cells.keys()) {
    const [x, z] = key.split(' ').map(Number) as [number, number];
    const top = (i: number, j: number): number => {
      const known = (one: number, other: number): number =>
        around(one, other).length > 0 ? heightOf(one, other, 'top') : heightOf(i, j, 'top');
      return corner(i, j, 'top', [
        known(i - 1, j) - known(i + 1, j),
        2 * size,
        known(i, j - 1) - known(i, j + 1),
      ]);
    };
    face(top(x, z), top(x, z + 1), top(x + 1, z + 1), top(x + 1, z));
    // Where a bed ends, its side goes down to the lowest leaves.
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      if (cellAt(x + dx, z + dz)) continue;
      // Both ends of that side, so that it looks outward.
      const [from, to] = [
        [x + (dx + dz + 1) / 2, z + (dz - dx + 1) / 2],
        [x + (dx - dz + 1) / 2, z + (dz + dx + 1) / 2],
      ] as [[number, number], [number, number]];
      const out_ = [dx, 0.5, dz];
      face(
        corner(...from, 'top', out_),
        corner(...from, 'foot', out_),
        corner(...to, 'foot', out_),
        corner(...to, 'top', out_),
      );
    }
  }
  return { corners: Float32Array.from(out), indices: Uint32Array.from(triangles) };
}
