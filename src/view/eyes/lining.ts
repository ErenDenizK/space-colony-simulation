/**
 * How far it is from any place in a wall to the lining of the warm rooms behind it.
 *
 * The simulation knows one number for the heat of a whole house. Where that heat comes out depends
 * on how thick the wall is, and that is in the design: a window frame sits close to the room, and a
 * canopy has no room behind it at all. So the way from the outer skin to the room is measured, once
 * for each design, when somebody first opens the eye. That a filling lets through the same
 * everywhere is an assumption.
 */

import type { BufferGeometry } from 'three';
import { FINISH } from '../objects/model.ts';

/** Walls that are farther from a room than this count as having none behind them, in meters. */
export const DEEPEST = 2;
/** Meters of filling that skin and lining themselves are worth (assumed). */
export const SKIN_WORTH = 0.15;
/** What still arrives where no room lies behind, as for a wall so far from one. */
const LEAKS = 0.05;
/** Least size of a cell, in meters, and most cells of a design. */
const FINEST = 0.125;
const MOST_CELLS = 80_000;
/** Part of the view that a corner needs to count as skin. The rest is inside of folds. */
const IS_SKIN = 0.12;

/** How easily heat gets out where the lining lies so deep: 1 at a depth of 0.85 meters. */
export function letsOut(depthMeters: number): number {
  if (depthMeters >= DEEPEST) return LEAKS;
  const share = Math.min(1, (DEEPEST - depthMeters) / 0.3);
  return LEAKS + share * (1 / (depthMeters + SKIN_WORTH) - LEAKS);
}

export interface Lining {
  /** Lowest corner of the space, its size, and the number of cells along each side. */
  low: readonly [number, number, number];
  size: readonly [number, number, number];
  cells: readonly [number, number, number];
  /** Depths from 0 to `DEEPEST`, as 0 to 255. */
  depths: Uint8Array;
  /** Skin of the building in square meters, each part of it times how easily heat gets out there, and without. */
  letsOutAll: number;
  area: number;
  /** Tenth, middle, and nine tenths of what the skin lets out, over its mean. */
  spread: readonly [number, number, number];
  /** Whether it has heavy walls of earth or ice. */
  isEarthen: boolean;
}

type Mesh = Pick<BufferGeometry, 'attributes' | 'index'>;

const isSkin = (finish: number): boolean =>
  finish === FINISH.solid || finish === FINISH.earth || finish === FINISH.membrane;

/** `coldRoom` is one that nobody heats, such as the lock behind the front door. */
export function liningOf(mesh: Mesh, coldRoom: number | null): Lining | null {
  const position = mesh.attributes.position!.array as Float32Array;
  const paint = mesh.attributes.paint!.array as Uint8Array;
  const trait = mesh.attributes.trait!.array as Uint8Array;
  const normal = mesh.attributes.normal!.array as Int8Array;
  const index = mesh.index!.array;
  const finishAt = (corner: number): number => paint[corner * 4 + 3]!;
  const isLining = (corner: number): boolean =>
    finishAt(corner) === FINISH.room && trait[corner * 4 + 1] !== coldRoom;

  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  let hasRoom = false;
  for (let i = 0; i < position.length / 3; i += 1) {
    hasRoom ||= isLining(i);
    if (!isSkin(finishAt(i)) && !isLining(i)) continue;
    for (let axis = 0; axis < 3; axis += 1) {
      low[axis] = Math.min(low[axis]!, position[i * 3 + axis]!);
      high[axis] = Math.max(high[axis]!, position[i * 3 + axis]!);
    }
  }
  if (!hasRoom) return null;
  const wide = low.map((value, axis) => Math.max(high[axis]! - value, FINEST));
  const cell = Math.max(FINEST, Math.cbrt((wide[0]! * wide[1]! * wide[2]!) / MOST_CELLS));
  const [nx, ny, nz] = wide.map((value) => Math.ceil(value / cell) + 1) as [number, number, number];
  const count = nx * ny * nz;

  // Each cell remembers the nearest point of a lining that anybody has told it of.
  const near = new Int32Array(count).fill(-1);
  const least = new Float32Array(count).fill(Infinity);
  const points: number[] = [];
  const farthest = (DEEPEST + cell) ** 2;
  const offer = (at: number, x: number, y: number, z: number, point: number): boolean => {
    const dx = low[0]! + x * cell - points[point]!;
    const dy = low[1]! + y * cell - points[point + 1]!;
    const dz = low[2]! + z * cell - points[point + 2]!;
    const away = dx * dx + dy * dy + dz * dz;
    if (away >= least[at]! || away > farthest) return false;
    least[at] = away;
    near[at] = point;
    return true;
  };
  const corner = (i: number, axis: number): number => position[index[i]! * 3 + axis]!;
  for (let i = 0; i < index.length; i += 3) {
    if (!isLining(index[i]!)) continue;
    const a = [0, 1, 2].map((axis) => corner(i, axis));
    const b = [0, 1, 2].map((axis) => corner(i + 1, axis) - a[axis]!);
    const c = [0, 1, 2].map((axis) => corner(i + 2, axis) - a[axis]!);
    const longest = Math.max(
      Math.hypot(...b),
      Math.hypot(...c),
      Math.hypot(...b.map((v, k) => v - c[k]!)),
    );
    const steps = Math.max(1, Math.ceil(longest / (0.7 * cell)));
    for (let u = 0; u <= steps; u += 1)
      for (let v = 0; u + v <= steps; v += 1) {
        const p = a.map((value, axis) => value + (b[axis]! * u + c[axis]! * v) / steps);
        const [x, y, z] = p.map((value, axis) => Math.round((value - low[axis]!) / cell));
        const at = (z! * ny + y!) * nx + x!;
        points.push(...p);
        if (!offer(at, x!, y!, z!, points.length - 3)) points.length -= 3;
      }
  }
  // Two sweeps carry that through the whole space, as one does for a map of distances.
  const around: [number, number, number][] = [];
  for (let z = -1; z <= 0; z += 1)
    for (let y = -1; y <= 1; y += 1)
      for (let x = -1; x <= 1; x += 1) if ((z * 3 + y) * 3 + x < 0) around.push([x, y, z]);
  for (const way of [1, -1])
    for (let n = 0; n < count; n += 1) {
      const at = way > 0 ? n : count - 1 - n;
      const x = at % nx;
      const y = ((at - x) / nx) % ny;
      const z = (at - x - y * nx) / (nx * ny);
      for (let k = 0; k < around.length; k += 1) {
        const [dx, dy, dz] = around[k]!;
        const [i, j, l] = [x + dx * way, y + dy * way, z + dz * way];
        if (i < 0 || j < 0 || l < 0 || i >= nx || j >= ny || l >= nz) continue;
        const point = near[(l * ny + j) * nx + i]!;
        if (point >= 0 && point !== near[at]) offer(at, x, y, z, point);
      }
    }
  const depths = Uint8Array.from(least, (away) =>
    Math.round((Math.min(Math.sqrt(away), DEEPEST) / DEEPEST) * 255),
  );

  const depthAt = (x: number, y: number, z: number): number => {
    const q = [x, y, z].map((value, axis) => (value - low[axis]!) / cell);
    const [i, j, l] = q.map((value, axis) =>
      Math.min(Math.max(Math.floor(value), 0), [nx, ny, nz][axis]! - 2),
    ) as [number, number, number];
    const [u, v, w] = [q[0]! - i, q[1]! - j, q[2]! - l];
    let sum = 0;
    for (let k = 0; k < 8; k += 1)
      sum +=
        depths[((l + (k >> 2)) * ny + j + ((k >> 1) & 1)) * nx + i + (k & 1)]! *
        (k & 1 ? u : 1 - u) *
        (k & 2 ? v : 1 - v) *
        (k & 4 ? w : 1 - w);
    return (sum / 255) * DEEPEST;
  };
  const skin: { area: number; out: number }[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const own = [index[i]!, index[i + 1]!, index[i + 2]!];
    if (!isSkin(finishAt(own[0]!))) continue;
    if (own.reduce((sum, one) => sum + Math.max(0, normal[one * 4 + 3]!), 0) < 3 * 127 * IS_SKIN)
      continue;
    const [ax, ay, az, bx, by, bz] = [1, 2].flatMap((k) =>
      [0, 1, 2].map((axis) => corner(i + k, axis) - corner(i, axis)),
    ) as [number, number, number, number, number, number];
    const area = 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
    const [x, y, z] = [0, 1, 2].map(
      (axis) => (corner(i, axis) + corner(i + 1, axis) + corner(i + 2, axis)) / 3,
    ) as [number, number, number];
    skin.push({ area, out: letsOut(depthAt(x, y, z)) });
  }
  const area = skin.reduce((sum, one) => sum + one.area, 0);
  const letsOutAll = skin.reduce((sum, one) => sum + one.area * one.out, 0);
  if (letsOutAll <= 0) return null;
  skin.sort((a, b) => a.out - b.out);
  const spread = [0.1, 0.5, 0.9].map((share) => {
    let sum = 0;
    const found = skin.find((one) => (sum += one.area) >= share * area)!;
    return (found.out * area) / letsOutAll;
  }) as [number, number, number];
  return {
    low: low as [number, number, number],
    size: [nx - 1, ny - 1, nz - 1].map((n) => n * cell) as [number, number, number],
    cells: [nx, ny, nz],
    depths,
    letsOutAll,
    area,
    spread,
    isEarthen: paint.some((value, i) => i % 4 === 3 && value === FINISH.earth),
  };
}
