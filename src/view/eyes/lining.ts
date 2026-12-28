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
const SHARES = 8;
/** Numbers of corners that one piece of the work looks at. Three of them are a triangle. */
const TRIANGLES_IN_PIECE = 3 * 400;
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
  /** What the skin lets out in `SHARES` parts of equal size, from the tightest on, over its mean. */
  spread: readonly number[];
  /** Whether it has heavy walls of earth or ice. */
  isEarthen: boolean;
}

type Mesh = Pick<BufferGeometry, 'attributes' | 'index'>;

const isSkin = (finish: number): boolean =>
  finish === FINISH.solid || finish === FINISH.earth || finish === FINISH.membrane;

/** Numbers of the rooms that are heated. The lock behind the front door and cupboards are too small. */
function heatedRooms(
  position: Float32Array,
  paint: Uint8Array,
  trait: Uint8Array,
  coldRoom: number | null,
): Set<number> {
  const rooms = new Map<number, [number, number, number, number]>();
  for (let i = 0; i < position.length / 3; i += 1) {
    const room = trait[i * 4 + 1]!;
    if (paint[i * 4 + 3] !== FINISH.room || room === coldRoom) continue;
    const [x, z] = [position[i * 3]!, position[i * 3 + 2]!];
    const floor = rooms.get(room) ?? [x, x, z, z];
    rooms.set(room, [
      Math.min(floor[0], x),
      Math.max(floor[1], x),
      Math.min(floor[2], z),
      Math.max(floor[3], z),
    ]);
  }
  const large = [...rooms].filter(([, [w, e, n, s]]) => (e - w) * (s - n) >= SMALLEST_ROOM);
  return new Set(large.map(([room]) => room));
}
/** Floor of the smallest room that has a heater of its own, in square meters (assumed). */
const SMALLEST_ROOM = 3.5;

/** `coldRoom` is one that nobody heats: the porch in front of a door. */
export function* liningOf(mesh: Mesh, coldRoom: number | null): Generator<void, Lining | null> {
  const position = mesh.attributes.position!.array as Float32Array;
  const paint = mesh.attributes.paint!.array as Uint8Array;
  const trait = mesh.attributes.trait!.array as Uint8Array;
  const normal = mesh.attributes.normal!.array as Int8Array;
  const index = mesh.index!.array;
  const finishAt = (corner: number): number => paint[corner * 4 + 3]!;
  const heated = heatedRooms(position, paint, trait, coldRoom);
  const isLining = (corner: number): boolean =>
    finishAt(corner) === FINISH.room && heated.has(trait[corner * 4 + 1]!);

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
  yield;
  if (!hasRoom) return null;
  const wide = low.map((value, axis) => Math.max(high[axis]! - value, FINEST));
  const cell = Math.max(FINEST, Math.cbrt((wide[0]! * wide[1]! * wide[2]!) / MOST_CELLS));
  // An empty layer of cells around everything spares the sweeps below a look at every border.
  const [nx, ny, nz] = wide.map((value) => Math.ceil(value / cell) + 3) as [number, number, number];
  low.forEach((value, axis) => (low[axis] = value - cell));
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
    if (i % TRIANGLES_IN_PIECE === 0) yield;
    if (!isLining(index[i]!)) continue;
    const [ax, ay, az] = [corner(i, 0), corner(i, 1), corner(i, 2)];
    const [bx, by, bz] = [corner(i + 1, 0) - ax, corner(i + 1, 1) - ay, corner(i + 1, 2) - az];
    const [cx, cy, cz] = [corner(i + 2, 0) - ax, corner(i + 2, 1) - ay, corner(i + 2, 2) - az];
    const longest = Math.max(
      Math.hypot(bx, by, bz),
      Math.hypot(cx, cy, cz),
      Math.hypot(bx - cx, by - cy, bz - cz),
    );
    const steps = Math.max(1, Math.ceil(longest / (0.7 * cell)));
    for (let u = 0; u <= steps; u += 1)
      for (let v = 0; u + v <= steps; v += 1) {
        const px = ax + (bx * u + cx * v) / steps;
        const py = ay + (by * u + cy * v) / steps;
        const pz = az + (bz * u + cz * v) / steps;
        const x = Math.round((px - low[0]!) / cell);
        const y = Math.round((py - low[1]!) / cell);
        const z = Math.round((pz - low[2]!) / cell);
        points.push(px, py, pz);
        if (!offer((z * ny + y) * nx + x, x, y, z, points.length - 3)) points.length -= 3;
      }
  }
  // Two sweeps carry that through the whole space, as one does for a map of distances.
  const around: number[] = [];
  for (let z = -1; z <= 0; z += 1)
    for (let y = -1; y <= 1; y += 1)
      for (let x = -1; x <= 1; x += 1)
        if ((z * 3 + y) * 3 + x < 0) around.push((z * ny + y) * nx + x);
  for (const way of [1, -1])
    for (let c = 1; c < nz - 1; c += 1) {
      yield;
      for (let b = 1; b < ny - 1; b += 1)
        for (let a = 1; a < nx - 1; a += 1) {
          const [x, y, z] = way > 0 ? [a, b, c] : [nx - 1 - a, ny - 1 - b, nz - 1 - c];
          const at = (z * ny + y) * nx + x;
          let last = near[at]!;
          for (let k = 0; k < around.length; k += 1) {
            const point = near[at + way * around[k]!]!;
            if (point < 0 || point === last) continue;
            last = point;
            offer(at, x, y, z, point);
          }
        }
    }
  const depths = Uint8Array.from(least, (away) =>
    Math.round((Math.min(Math.sqrt(away), DEEPEST) / DEEPEST) * 255),
  );

  const last = [nx - 2, ny - 2, nz - 2] as const;
  const depthAt = (x: number, y: number, z: number): number => {
    const [p, q, r] = [(x - low[0]!) / cell, (y - low[1]!) / cell, (z - low[2]!) / cell];
    const [i, j, l] = [Math.floor(p), Math.floor(q), Math.floor(r)];
    if (i < 0 || j < 0 || l < 0 || i > last[0] || j > last[1] || l > last[2]) return DEEPEST;
    const [u, v, w] = [p - i, q - j, r - l];
    const at = (l * ny + j) * nx + i;
    const layer = (from: number): number =>
      (depths[from]! * (1 - u) + depths[from + 1]! * u) * (1 - v) +
      (depths[from + nx]! * (1 - u) + depths[from + nx + 1]! * u) * v;
    return ((layer(at) * (1 - w) + layer(at + nx * ny) * w) / 255) * DEEPEST;
  };
  const skin: { area: number; out: number }[] = [];
  const freedom = (k: number): number => Math.max(0, normal[index[k]! * 4 + 3]!);
  for (let i = 0; i < index.length; i += 3) {
    if (i % TRIANGLES_IN_PIECE === 0) yield;
    if (!isSkin(finishAt(index[i]!))) continue;
    if (freedom(i) + freedom(i + 1) + freedom(i + 2) < 3 * 127 * IS_SKIN) continue;
    const [ax, ay, az] = [corner(i, 0), corner(i, 1), corner(i, 2)];
    const [bx, by, bz] = [corner(i + 1, 0) - ax, corner(i + 1, 1) - ay, corner(i + 1, 2) - az];
    const [cx, cy, cz] = [corner(i + 2, 0) - ax, corner(i + 2, 1) - ay, corner(i + 2, 2) - az];
    const area = 0.5 * Math.hypot(by * cz - bz * cy, bz * cx - bx * cz, bx * cy - by * cx);
    const depth = depthAt(ax + (bx + cx) / 3, ay + (by + cy) / 3, az + (bz + cz) / 3);
    skin.push({ area, out: letsOut(depth) });
  }
  yield;
  const area = skin.reduce((sum, one) => sum + one.area, 0);
  const letsOutAll = skin.reduce((sum, one) => sum + one.area * one.out, 0);
  if (letsOutAll <= 0) return null;
  skin.sort((a, b) => a.out - b.out);
  const spread = Array.from({ length: SHARES }, (_, i) => {
    const share = (i + 0.5) / SHARES;
    let sum = 0;
    const found = skin.find((one) => (sum += one.area) >= share * area)!;
    return (found.out * area) / letsOutAll;
  });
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
