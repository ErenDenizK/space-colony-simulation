/**
 * Paths that feet and wheels wear into the ground.
 *
 * Every door leads to the square by the easiest way. Ways that many people
 * share become wide, as on any campus lawn, so the pattern grows by itself.
 */

import { RandomStream } from '../core/random.ts';
import { doorstepOf } from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import { Plot } from './plot.ts';
import type { Placement } from './settlement.ts';
import { atOnce } from './work.ts';

export interface WornPath {
  /** Row of the placement that this path serves. */
  placement: number;
  /** x and z of its corners, in meters, from the door to the square. */
  points: Float32Array;
  /** Width of a single track, in meters. */
  width: number;
}

const CELL = 5;
const HALF = 78;
const SIZE = HALF * 2 + 1;

/** Nobody walks to these, or they are too far out, or they are pieces of a ship with a door. */
const SKIPPED = new Set([
  ...['lifting-envelope', 'platform', 'mast', 'boulder', 'landing-ship'],
  ...['home-ship-cabins', 'home-ship-load'],
]);

/** So many cells of the ground are searched before there is room for a picture. */
const CELLS_AT_ONCE = 2000;

export const planPaths = (placements: readonly Placement[], key: string): WornPath[] =>
  atOnce(planPathsInSteps(placements, key));

/** The same, with room for a picture between its steps. */
export function* planPathsInSteps(
  placements: readonly Placement[],
  key: string,
): Generator<void, WornPath[]> {
  const cost = new Float32Array(SIZE * SIZE);
  const random = new RandomStream(key, 'paths');
  for (let i = 0; i < cost.length; i += 1) cost[i] = 1 + random.uniform() * 0.7;
  const cellOf = (x: number, z: number): number => {
    const i = Math.round(x / CELL) + HALF;
    const k = Math.round(z / CELL) + HALF;
    return i < 1 || k < 1 || i >= SIZE - 1 || k >= SIZE - 1 ? -1 : k * SIZE + i;
  };
  for (const p of placements) {
    if (p.kind === 'mast' || p.kind === 'boulder' || p.kind === 'landing-ship') continue;
    const model = objectModel(p.kind, p.variant);
    const halfWidth = (model.width / 2) * p.scale + 1.5;
    const halfDepth = (model.depth / 2) * p.scale + 1.5;
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    for (let a = -halfWidth; a <= halfWidth; a += CELL / 2)
      for (let b = -halfDepth; b <= halfDepth; b += CELL / 2) {
        const cell = cellOf(p.x + c * a + s * b, p.z - s * a + c * b);
        if (cell >= 0) cost[cell] = 60;
      }
  }

  // One search outward from the square finds the way from everywhere.
  const from = new Int32Array(SIZE * SIZE).fill(-1);
  // As exact as the sums it is compared with. Rounded sums would drop cells and cut ways short.
  const total = new Float64Array(SIZE * SIZE).fill(Infinity);
  const start = cellOf(0, 0);
  total[start] = 0;
  const heap: [number, number][] = [[0, start]];
  const push = (value: number, cell: number): void => {
    let i = heap.length;
    heap.push([value, cell]);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (heap[parent]![0] <= heap[i]![0]) break;
      [heap[parent], heap[i]] = [heap[i]!, heap[parent]!];
      i = parent;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let least = i;
        if (left < heap.length && heap[left]![0] < heap[least]![0]) least = left;
        if (right < heap.length && heap[right]![0] < heap[least]![0]) least = right;
        if (least === i) break;
        [heap[least], heap[i]] = [heap[i]!, heap[least]!];
        i = least;
      }
    }
    return top;
  };
  for (let count = 1; heap.length > 0; count += 1) {
    if (count % CELLS_AT_ONCE === 0) yield;
    const [value, cell] = pop();
    if (value > total[cell]!) continue;
    const i = cell % SIZE;
    const k = (cell - i) / SIZE;
    if (i < 1 || k < 1 || i >= SIZE - 1 || k >= SIZE - 1) continue;
    for (let dk = -1; dk <= 1; dk += 1)
      for (let di = -1; di <= 1; di += 1) {
        if (di === 0 && dk === 0) continue;
        const next = cell + dk * SIZE + di;
        const length = di !== 0 && dk !== 0 ? 1.41421 : 1;
        const sum = value + length * 0.5 * (cost[cell]! + cost[next]!);
        if (sum < total[next]!) {
          total[next] = sum;
          from[next] = cell;
          push(sum, next);
        }
      }
  }

  const paths: WornPath[] = [];
  for (const [row, p] of placements.entries()) {
    if (SKIPPED.has(p.kind)) continue;
    // One way leads to a group of things that belong together.
    const before = placements[row - 1];
    if (p.structure !== null && before?.structure === p.structure) continue;
    if (p.kind === 'stone' && before?.kind === 'stone') continue;
    const model = objectModel(p.kind, p.variant);
    const field = p.kind === 'solar-field';
    // Fields and wells are visited at their side.
    // Rovers climb the heap from behind.
    const heap = p.kind === 'spoil-heap';
    const front = heap ? -(model.depth / 2) * p.scale : model.depth / 2 + 1.2;
    const s = Math.sin(p.heading);
    const c = Math.cos(p.heading);
    // Where a door is known, the path ends in front of it.
    const { x, z, heading } = doorstepOf(p) ?? {
      x: p.x + s * front,
      z: p.z + c * front,
      heading: heap ? p.heading + Math.PI : p.heading,
    };
    // Walls beside a door are narrower than a cell, so a way leads straight on until it has passed them.
    const plot = new Plot(p);
    const off = plot.leftFrom([x, z], heading);
    let cell = cellOf(off[0] + 1.5 * Math.sin(heading), off[1] + 1.5 * Math.cos(heading));
    if (cell < 0) continue;
    const straight: [number, number][] = off[0] === x && off[1] === z ? [] : [[x, z]];
    const points: [number, number][] = [off];
    for (let guard = 0; cell >= 0 && guard < 600; guard += 1) {
      const i = cell % SIZE;
      const k = (cell - i) / SIZE;
      points.push([(i - HALF) * CELL, (k - HALF) * CELL]);
      cell = from[cell]!;
    }
    paths.push({
      placement: row,
      points: Float32Array.from([...straight, ...plot.around(smooth(points))].flat()),
      width: field || heap || p.kind === 'landing-pad' ? 2.6 : 1.5,
    });
    yield;
  }
  return paths;
}

/** Rounds the corners of a path. */
function smooth(points: [number, number][]): [number, number][] {
  let line = points;
  for (let round = 0; round < 3; round += 1) {
    // First relax the zigzag of the grid, then cut the corners.
    line = line.map((p, i) => {
      const a = line[i - 1];
      const b = line[i + 1];
      return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p;
    });
  }
  const out: [number, number][] = [];
  line.forEach((p, i) => {
    const next = line[i + 1];
    if (i === 0) out.push(p);
    if (next) out.push([(p[0] + next[0]) / 2, (p[1] + next[1]) / 2]);
    else out.push(p);
  });
  return out;
}
