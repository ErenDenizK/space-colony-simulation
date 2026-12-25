/**
 * Paths that feet and wheels wear into the ground.
 *
 * Every door leads to the square by the easiest way. Ways that many people
 * share become wide, as on any campus lawn, so the pattern grows by itself.
 */

import { RandomStream } from '../core/random.ts';
import { doorstepOf } from './doors.ts';
import { objectModel } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';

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

/** Nothing walks to these, or they are too far out. */
const SKIPPED = new Set(['lifting-envelope', 'platform', 'mast', 'boulder', 'landing-ship']);

export function planPaths(placements: readonly Placement[], key: string): WornPath[] {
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
  while (heap.length > 0) {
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
  placements.forEach((p, row) => {
    if (SKIPPED.has(p.kind)) return;
    // One way leads to a group of things that belong together.
    const before = placements[row - 1];
    if (p.structure !== null && before?.structure === p.structure) return;
    if (p.kind === 'stone' && before?.kind === 'stone') return;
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
    const [toX, toZ] = [Math.sin(heading), Math.cos(heading)];
    const clear = metersToEdge(p, x, z, heading);
    let cell = cellOf(x + (clear + 1.5) * toX, z + (clear + 1.5) * toZ);
    if (cell < 0) return;
    // Walls beside a door are narrower than a cell, so a way leads straight on until it has passed them.
    const straight = clear > 0 ? [x, z] : [];
    const points: [number, number][] = [[x + clear * toX, z + clear * toZ]];
    for (let guard = 0; cell >= 0 && guard < 600; guard += 1) {
      const i = cell % SIZE;
      const k = (cell - i) / SIZE;
      points.push([(i - HALF) * CELL, (k - HALF) * CELL]);
      cell = from[cell]!;
    }
    paths.push({
      placement: row,
      points: Float32Array.from([...straight, ...around(p, smooth(points))]),
      width: field || heap || p.kind === 'landing-pad' ? 2.6 : 1.5,
    });
  });
  return paths;
}

/** Room that people leave beside what they walk around, in meters. */
const BESIDE = 0.6;
/** Distance of the corners of a way that leads around a thing, in meters. */
const FINE = 0.5;

/** A place in the space of a thing, and half its size with the room beside it. */
function within(
  p: Placement,
  x: number,
  z: number,
): { at: [number, number]; half: [number, number] } {
  const { width, depth } = objectModel(p.kind, p.variant);
  const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
  const [dx, dz] = [x - p.x, z - p.z];
  return {
    at: [c * dx - s * dz, s * dx + c * dz],
    half: [(width / 2) * p.scale + BESIDE, (depth / 2) * p.scale + BESIDE],
  };
}

const isWithin = ({ at, half }: ReturnType<typeof within>): boolean =>
  Math.abs(at[0]) < half[0] && Math.abs(at[1]) < half[1];

/** The same way, but along the edge of the ground of a thing wherever it would cross that. */
function around(p: Placement, points: Float32Array): number[] {
  const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
  const out: number[] = [];
  const add = (right: number, ahead: number): void => {
    out.push(p.x + c * right + s * ahead, p.z - s * right + c * ahead);
  };
  let along = -1;
  for (let i = 0; i < points.length; i += 2) {
    const [x, z] = [points[i]!, points[i + 1]!];
    const [nextX, nextZ] = [points[i + 2] ?? x, points[i + 3] ?? z];
    const steps = Math.max(1, Math.ceil(Math.hypot(nextX - x, nextZ - z) / FINE));
    for (let step = 0; step < steps; step += 1) {
      const share = step / steps;
      const [px, pz] = [x + share * (nextX - x), z + share * (nextZ - z)];
      const place = within(p, px, pz);
      if (!isWithin(place)) {
        if (step === 0) out.push(px, pz);
        along = -1;
        continue;
      }
      const { at, half } = place;
      const side = half[0] - Math.abs(at[0]) < half[1] - Math.abs(at[1]) ? 0 : 1;
      const corner = half.map((size, k) => (at[k]! < 0 ? -size : size)) as [number, number];
      if (along >= 0 && along !== side) add(...corner);
      along = side;
      at[side] = corner[side]!;
      add(...at);
    }
  }
  return out;
}

/** How far one walks from a place in a direction until one has left the ground of a thing. */
function metersToEdge(p: Placement, x: number, z: number, heading: number): number {
  const place = within(p, x, z);
  if (!isWithin(place)) return 0;
  const { at, half } = place;
  const turn = heading - p.heading;
  return Math.min(
    ...[Math.sin(turn), Math.cos(turn)].map((step, i) =>
      Math.abs(step) < 1e-6 ? Infinity : (half[i]! * Math.sign(step) - at[i]!) / step,
    ),
  );
}

/** Rounds the corners of a path. */
function smooth(points: [number, number][]): Float32Array {
  let line = points;
  for (let round = 0; round < 3; round += 1) {
    // First relax the zigzag of the grid, then cut the corners.
    line = line.map((p, i) => {
      const a = line[i - 1];
      const b = line[i + 1];
      return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p;
    });
  }
  const out: number[] = [];
  line.forEach((p, i) => {
    const next = line[i + 1];
    if (i === 0) out.push(p[0], p[1]);
    if (next) out.push((p[0] + next[0]) / 2, (p[1] + next[1]) / 2);
    else out.push(p[0], p[1]);
  });
  return Float32Array.from(out);
}
