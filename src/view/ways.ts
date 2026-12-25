/**
 * The net of ways that feet wear into the ground.
 *
 * `planPaths` knows how everybody gets to the square. People also go to work, to the greenhouse,
 * and to the neighbors, and nobody goes by the square for that. Each of these ways is the easiest
 * one from door to door, and ground that others have already trodden is easier. So ways join and
 * part on their own, as on a lawn between houses (Helbing, Keltsch, and Molnár 1997,
 * https://doi.org/10.1038/40353).
 */

import type { WornPath } from './paths.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import type { Placement } from './settlement.ts';
import { doorOf } from './settling.ts';

/** A way between two doors, or from one door to the square. */
export interface Way {
  /** Rows of the placements at its ends. The square has none. */
  ends: readonly number[];
  points: readonly (readonly [number, number])[];
  /** How many people use it, against everybody of one house on the way to the square. */
  used: number;
  /** Half the width that one of them needs, in meters. Rovers need more than feet. */
  half: number;
}

/** A straight piece of a way, as the map draws it. */
export interface Stretch {
  from: readonly [number, number];
  to: readonly [number, number];
  /** Half the width of the pressed ground, in meters. */
  half: number;
  /** How firmly it is pressed, from 0 to 1. */
  pressed: number;
}

const CELL = 3;
const HALF = 110;
const SIZE = HALF * 2 + 1;
/** Trodden ground is this much easier to walk on than open ground. */
const TRODDEN = 0.55;
const BLOCKED = 60;

/** Where people go from home, how many of a house do, and how far they walk for it, in meters. */
const ERRANDS: readonly { to: readonly ObjectKind[]; used: number; farthest: number }[] = [
  {
    to: ['water-plant', 'oxygen-plant', 'foundry', 'workshop', 'staffed-electronics-works'],
    used: 0.8,
    farthest: 260,
  },
  { to: ['greenhouse'], used: 0.5, farthest: 160 },
  { to: ['school', 'clinic'], used: 0.4, farthest: 260 },
];
/** Neighbors that a house visits, and how far away they may be. */
const NEIGHBORS = 2;
const NEIGHBOR_METERS = 48;

const cellOf = (x: number, z: number): number => {
  const i = Math.round(x / CELL) + HALF;
  const k = Math.round(z / CELL) + HALF;
  return i < 1 || k < 1 || i >= SIZE - 1 || k >= SIZE - 1 ? -1 : k * SIZE + i;
};
const placeOf = (cell: number): [number, number] => {
  const i = cell % SIZE;
  return [(i - HALF) * CELL, ((cell - i) / SIZE - HALF) * CELL];
};

/** All ways of a town. Rows are those of `placements`. */
export function planWays(placements: readonly Placement[], paths: readonly WornPath[]): Way[] {
  const cost = new Float32Array(SIZE * SIZE).fill(1);
  const cover = (p: Placement, halfWidth: number, halfDepth: number): void => {
    const [s, c] = [Math.sin(p.heading), Math.cos(p.heading)];
    for (let a = -halfWidth; a <= halfWidth; a += CELL / 2)
      for (let b = -halfDepth; b <= halfDepth; b += CELL / 2) {
        const cell = cellOf(p.x + c * a + s * b, p.z - s * a + c * b);
        if (cell >= 0) cost[cell] = BLOCKED;
      }
  };
  for (const p of placements) {
    if (p.kind === 'mast' || p.kind === 'landing-ship') continue;
    const { width, depth } = objectModel(p.kind, p.variant);
    cover(p, (width / 2) * p.scale, (depth / 2) * p.scale);
  }

  const ways: Way[] = [];
  const tread = (points: readonly (readonly [number, number])[]): void => {
    points.forEach(([x, z], i) => {
      const [toX, toZ] = points[i + 1] ?? [x, z];
      const steps = Math.ceil(Math.hypot(toX - x, toZ - z) / CELL) + 1;
      for (let j = 0; j < steps; j += 1) {
        const cell = cellOf(x + ((toX - x) * j) / steps, z + ((toZ - z) * j) / steps);
        if (cell >= 0 && cost[cell] === 1) cost[cell] = TRODDEN;
      }
    });
  };
  for (const { placement, points, width } of paths) {
    const line = Array.from({ length: points.length / 2 }, (_, i): [number, number] => [
      points[i * 2]!,
      points[i * 2 + 1]!,
    ]);
    const door = doorOf(placements[placement]!);
    if (door && placements[placement]!.kind === 'house') line[0] = [door.x, door.z];
    ways.push({ ends: [placement], points: line, used: 1, half: width > 2 ? 1 : 0.3 });
    tread(line);
  }

  const homes = placements.flatMap((p, row) => (p.kind === 'house' ? [row] : []));
  const doors = placements.map((p) => doorOf(p));
  /** Ground right before a door is free, whatever stands beside it. */
  const start = (row: number): number => {
    const door = doors[row]!;
    return cellOf(door.x + 1.5 * Math.sin(door.heading), door.z + 1.5 * Math.cos(door.heading));
  };
  const link = (home: number, other: number, used: number, from: Int32Array): void => {
    const line: [number, number][] = [[doors[home]!.x, doors[home]!.z]];
    for (let cell = start(home); cell >= 0 && line.length < 400; cell = from[cell]!)
      line.push(placeOf(cell));
    line.push([doors[other]!.x, doors[other]!.z]);
    const points = smooth(line);
    ways.push({ ends: [home, other], points, used, half: 0.24 });
    tread(points);
  };

  for (const { to, used, farthest } of ERRANDS) {
    const goals = placements.flatMap((p, row) => (to.includes(p.kind) && doors[row] ? [row] : []));
    if (goals.length === 0) continue;
    const { from, total, source } = search(cost, goals.map(start), farthest / CELL);
    for (const home of homes) {
      const cell = start(home);
      if (cell >= 0 && total[cell]! < Infinity) link(home, goals[source[cell]!]!, used, from);
    }
  }

  const known = new Set<string>();
  for (const home of homes) {
    const { x, z } = doors[home]!;
    const near = homes
      .map((row) => ({ row, away: Math.hypot(doors[row]!.x - x, doors[row]!.z - z) }))
      .filter(({ row, away }) => row !== home && away < NEIGHBOR_METERS)
      .sort((a, b) => a.away - b.away || a.row - b.row)
      .slice(0, NEIGHBORS)
      .filter(({ row }) => !known.has([home, row].sort((a, b) => a - b).join()));
    if (near.length === 0) continue;
    // Seen from the neighbor's door, so that the way can be followed from this one.
    for (const { row } of near) {
      known.add([home, row].sort((a, b) => a - b).join());
      const { from, total } = search(cost, [start(row)], (2.2 * NEIGHBOR_METERS) / CELL);
      const cell = start(home);
      if (cell >= 0 && total[cell]! < Infinity) link(home, row, 0.3, from);
    }
  }
  return join(ways);
}

/** Two ways this close to each other, in meters, are one: whoever comes later takes the older one. */
const JOINS = 2.4;
/** Distance between two corners of a joined way, in meters. */
const PIECE = 3;

/**
 * Lets ways that run side by side share their corners. Feet widen a way before they wear a second
 * one next to it. The ways to the square come first and stay where they are, because the people
 * whom the page shows walk on them.
 */
function join(ways: readonly Way[]): Way[] {
  interface Corner {
    x: number;
    z: number;
    fixed: boolean;
    next: Map<Corner, number>;
  }
  const cells = new Map<string, Corner[]>();
  const cornerAt = (x: number, z: number, fixed: boolean): Corner => {
    const [i, k] = [Math.floor(x / JOINS), Math.floor(z / JOINS)];
    let nearest: Corner | null = null;
    let least = fixed ? 0.6 : JOINS;
    for (let di = -1; di <= 1; di += 1)
      for (let dk = -1; dk <= 1; dk += 1)
        for (const corner of cells.get(`${i + di},${k + dk}`) ?? []) {
          const away = Math.hypot(corner.x - x, corner.z - z);
          if (away < least) [nearest, least] = [corner, away];
        }
    if (nearest) return nearest;
    const corner = { x, z, fixed, next: new Map<Corner, number>() };
    const key = `${i},${k}`;
    cells.set(key, [...(cells.get(key) ?? []), corner]);
    return corner;
  };
  const lines = ways.map(({ ends, points, used }) => {
    const toSquare = ends.length === 1;
    const line: Corner[] = [];
    resample(points, PIECE).forEach(([x, z], i, all) => {
      const isEnd = i === 0 || i === all.length - 1;
      const corner = cornerAt(x, z, toSquare || isEnd);
      const before = line.at(-1);
      if (corner === before) return;
      if (before) {
        before.next.set(corner, (before.next.get(corner) ?? 0) + used);
        corner.next.set(before, (corner.next.get(before) ?? 0) + used);
      }
      line.push(corner);
    });
    return line;
  });
  // Where a way leaves another one, it bends. The more people go straight on, the less they do.
  const loose = [...cells.values()].flat().filter(({ fixed, next }) => !fixed && next.size > 0);
  for (let round = 0; round < 6; round += 1) {
    const moved = loose.map(({ x, z, next }) => {
      let [sumX, sumZ, sum] = [0, 0, 0];
      for (const [other, load] of next) {
        sumX += other.x * load;
        sumZ += other.z * load;
        sum += load;
      }
      return [0.5 * x + (0.5 * sumX) / sum, 0.5 * z + (0.5 * sumZ) / sum] as const;
    });
    loose.forEach((corner, i) => ([corner.x, corner.z] = moved[i]!));
  }
  return ways.map((way, i) => ({ ...way, points: lines[i]!.map(({ x, z }) => [x, z] as const) }));
}

/** The same line with corners at nearly equal distances. */
function resample(line: Way['points'], step: number): [number, number][] {
  const out: [number, number][] = [[...line[0]!]];
  let left = step;
  for (let i = 0; i + 1 < line.length; i += 1) {
    const [[x, z], [toX, toZ]] = [line[i]!, line[i + 1]!];
    const length = Math.hypot(toX - x, toZ - z);
    let at = left;
    for (; at < length; at += step)
      out.push([x + ((toX - x) * at) / length, z + ((toZ - z) * at) / length]);
    left = at - length;
  }
  const [endX, endZ] = line.at(-1)!;
  const last = out.at(-1)!;
  if (out.length > 1 && Math.hypot(endX - last[0], endZ - last[1]) < 0.5 * step) out.pop();
  out.push([endX, endZ]);
  return out;
}

/** Finds the easiest way from everywhere to the nearest of some cells. */
function search(
  cost: Float32Array,
  goals: readonly number[],
  farthest: number,
): { from: Int32Array; total: Float64Array; source: Int32Array } {
  const from = new Int32Array(cost.length).fill(-1);
  const source = new Int32Array(cost.length).fill(-1);
  const total = new Float64Array(cost.length).fill(Infinity);
  // Every step costs between half a cell and 85, so buckets a tenth of a cell wide keep the order.
  const buckets: number[][] = [];
  const push = (cell: number): void => {
    (buckets[Math.floor(total[cell]! * 10)] ??= []).push(cell);
  };
  goals.forEach((cell, i) => {
    if (cell < 0) return;
    total[cell] = 0;
    source[cell] = i;
    push(cell);
  });
  for (let at = 0; at < buckets.length; at += 1) {
    if (at > farthest * 10) break;
    const cells = buckets[at];
    if (!cells) continue;
    for (const cell of cells) {
      if (Math.floor(total[cell]! * 10) !== at) continue;
      const i = cell % SIZE;
      const k = (cell - i) / SIZE;
      if (i < 1 || k < 1 || i >= SIZE - 1 || k >= SIZE - 1) continue;
      for (let dk = -1; dk <= 1; dk += 1)
        for (let di = -1; di <= 1; di += 1) {
          if (di === 0 && dk === 0) continue;
          const next = cell + dk * SIZE + di;
          const length = di !== 0 && dk !== 0 ? 1.41421 : 1;
          const sum = total[cell]! + length * 0.5 * (cost[cell]! + cost[next]!);
          if (sum >= total[next]!) continue;
          total[next] = sum;
          from[next] = cell;
          source[next] = source[cell]!;
          push(next);
        }
    }
  }
  return { from, total, source };
}

/** Takes the zigzag of the grid out of a line, whose ends stay where they are. */
function smooth(line: readonly (readonly [number, number])[]): [number, number][] {
  let out = line.map(([x, z]): [number, number] => [x, z]);
  for (let round = 0; round < 4; round += 1)
    out = out.map((p, i) => {
      const [a, b] = [out[i - 1], out[i + 1]];
      return a && b ? [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4] : p;
    });
  // Every second corner is enough for a line this smooth.
  return out.filter((_, i) => i % 2 === 0 || i === out.length - 1);
}

/** Cuts the ways that exist so far into pieces. Where many go, the ground is pressed wider. */
export function stretchesOf(ways: readonly Way[], grown: (row: number) => number): Stretch[] {
  const pieces = new Map<
    string,
    { from: Way['points'][0]; to: Way['points'][0]; load: number; half: number }
  >();
  for (const { ends, points, used, half } of ways) {
    const share = Math.min(...ends.map(grown));
    if (share < 0.2) continue;
    for (let i = 0; i + 1 < points.length; i += 1) {
      const [from, to] = [points[i]!, points[i + 1]!];
      // Ways that have been joined share their corners exactly, in either direction.
      const key = [from.join(), to.join()].sort().join();
      const known = pieces.get(key);
      if (known) {
        known.load += used;
        known.half = Math.max(known.half, half);
      } else pieces.set(key, { from, to, load: used, half });
    }
  }
  return [...pieces.values()].map(({ from, to, load, half }) => ({
    from,
    to,
    half: Math.min(half + 0.09 * Math.sqrt(load), Math.max(half, 1.25)),
    pressed: 1 - 0.42 * Math.exp(-load / 1.4),
  }));
}
