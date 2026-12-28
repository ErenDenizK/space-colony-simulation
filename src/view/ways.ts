/**
 * The net of ways that feet wear into the ground.
 *
 * `planPaths` knows how everybody gets to the square. People also go to work, to the greenhouse,
 * and to the neighbors, and nobody goes by the square for that. Each of these ways is the easiest
 * one from door to door, and ground that others have already trodden is easier. So ways join and
 * part on their own, as on a lawn between houses (Helbing, Keltsch, and Molnár 1997,
 * https://doi.org/10.1038/40353). Whoever is seen outside walks on this net.
 */

import { clamp } from '../core/math.ts';
import { WORKPLACES } from './errands.ts';
import type { WornPath } from './paths.ts';
import { objectModel, type ObjectKind } from './objects/catalog.ts';
import { Plot } from './plot.ts';
import { isSite, type Placement } from './settlement.ts';
import { doorOf } from './settling.ts';
import { atOnce } from './work.ts';
import { isCovered } from './unfolding.ts';
import { pairOf, spotsOf, Yards } from './yards.ts';

/** A way between two doors, or from one door to the square. */
export interface Way {
  /** Rows of the placements at its ends. The square has none. */
  ends: readonly number[];
  points: readonly (readonly [number, number])[];
  /** How many people use it, against everybody of one house on the way to the square. */
  used: number;
  /** Half the width that one of them needs, in meters. Rovers need more than feet. */
  half: number;
  /** How many rovers a day drive there to load and unload. */
  loads: number;
  /** Direction in which they come out of the gate at its first end, as an angle around y. */
  gate: number | null;
}

/** A straight piece of a way, as the map draws it. */
export interface Stretch {
  from: readonly [number, number];
  to: readonly [number, number];
  /** How far to a side most people walk, in meters. */
  half: number;
  /** How many people walk there, against everybody of one house on the way to the square. */
  load: number;
  /** How many rovers a day drive there. They leave two ruts, however wide people walk. */
  loads: number;
  /** How much wider it is trodden at either end because ways meet there, from 0 to 1. */
  meets: readonly [number, number];
}

const CELL = 3;
const HALF = 110;
const SIZE = HALF * 2 + 1;
/** Trodden ground is this much easier to walk on than open ground. */
const TRODDEN = 0.55;
const BLOCKED = 60;

/** How many people walk to a thing itself, against everybody of one house on the way to the square. */
const CALLS: Partial<Record<ObjectKind, number>> = {
  house: 1,
  greenhouse: 0.5,
  stone: 0.2,
  mast: 0.08,
  'wind-turbine': 0.08,
  'high-kite': 0.1,
  'solar-field': 0.12,
  'battery-bank': 0.15,
  'heat-well': 0.2,
};
const OFTEN = 0.4;
/** Rovers a day that bring goods to the gate of a hall and take others away. */
const LOADS: Partial<Record<ObjectKind, number>> = {
  workshop: 3,
  foundry: 3,
  'electronics-works': 1.5,
  'staffed-electronics-works': 1.5,
  'water-plant': 1,
  'oxygen-plant': 1,
  // From the foundry to the yard, and from the hold to wherever it is needed.
  panels: 3,
  'home-ship-load': 1,
  // What rovers brought there once, and what is mended now and then.
  house: 0.03,
};
/** How far whoever mends a mast goes from the nearest way at most, in meters. */
const MAST_METERS = 90;

/**
 * How much the ways of one trade are used against the way to the square, and how far people make a
 * way of their own for it, in meters. Those who live farther out go by the ways of others.
 */
const WORK = { used: 0.45, farthest: 240 };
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

const planned = new WeakMap<readonly WornPath[], Way[]>();

/** All ways of a town. Rows are those of `placements`. Each town is worked out once. */
export const waysOf = (placements: readonly Placement[], paths: readonly WornPath[]): Way[] =>
  atOnce(waysInSteps(placements, paths));

/** The same, with room for a picture after every few of them. */
export function* waysInSteps(
  placements: readonly Placement[],
  paths: readonly WornPath[],
): Generator<void, Way[]> {
  let ways = planned.get(paths);
  if (!ways) planned.set(paths, (ways = yield* planWays(placements, paths)));
  return ways;
}

/** Gives a town ways that were planned elsewhere, because it has no open ground to cross. */
export function keepWays(paths: readonly WornPath[], ways: Way[]): void {
  planned.set(paths, ways);
}

function* planWays(
  placements: readonly Placement[],
  paths: readonly WornPath[],
): Generator<void, Way[]> {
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

  const yards = new Yards(placements);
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
    const spots = [...spotsOf(points)];
    const door = doorOf(placements[placement]!);
    if (door && placements[placement]!.kind === 'house') spots[0] = [door.x, door.z];
    const line = yards.lead(spots);
    const { kind } = placements[placement]!;
    const isTrack = width > 2;
    ways.push({
      ends: [placement],
      points: line,
      used: CALLS[kind] ?? OFTEN,
      half: isTrack ? TRACK : 0.3,
      loads: isTrack ? 2 : (LOADS[kind] ?? 0),
      gate: LOADS[kind] ? (door?.heading ?? null) : null,
    });
    tread(line);
    yield;
  }
  // Nobody lives at a mast, but somebody climbs it now and then, and always goes there the same way.
  const corners = ways.flatMap(({ points }) => points);
  placements.forEach((p, row) => {
    if (p.kind !== 'mast' || corners.length === 0) return;
    const away = ([x, z]: readonly [number, number]): number => Math.hypot(x - p.x, z - p.z);
    const nearest = corners.reduce((best, corner) => (away(corner) < away(best) ? corner : best));
    if (away(nearest) > MAST_METERS || away(nearest) < 2) return;
    ways.push({
      ends: [row],
      points: [[p.x, p.z], nearest],
      used: CALLS.mast!,
      half: 0.3,
      loads: 0,
      gate: null,
    });
  });

  const field: Field = {
    from: new Int32Array(cost.length),
    source: new Int32Array(cost.length),
    total: new Float64Array(cost.length),
  };
  const homes = placements.flatMap((p, row) => (p.kind === 'house' && !isSite(p) ? [row] : []));
  const doors = placements.map((p) => doorOf(p));
  /** The way from a door to where whoever goes straight on from there has passed the walls. */
  const leaving = placements.map((p, row): (readonly [number, number])[] => {
    const door = doors[row];
    if (!door) return [];
    if (isCovered(p.kind)) return yards.wayOff([door.x, door.z]);
    return [new Plot(p).leftFrom([door.x, door.z], door.heading)];
  });
  const offs = leaving.map((line) => line.at(-1) ?? null);
  const start = (row: number): number => cellOf(...offs[row]!);
  /** The straight piece from a door, or nothing where the door is beside the walls already. */
  const straightFrom = (row: number | undefined): (readonly [number, number])[] => {
    const [door, off] = [doors[row ?? -1], offs[row ?? -1]];
    return door && off && Math.hypot(off[0] - door.x, off[1] - door.z) > 0.01
      ? [[door.x, door.z], ...leaving[row!]!.slice(0, -1)]
      : [];
  };
  const link = (home: number, other: number, used: number, from: Int32Array): void => {
    const line: (readonly [number, number])[] = [offs[home]!];
    for (let cell = start(home); cell >= 0 && line.length < 400; cell = from[cell]!)
      line.push(placeOf(cell));
    line.push(offs[other]!);
    const points = smooth(line);
    ways.push({ ends: [home, other], points, used, half: 0.3, loads: 0, gate: null });
    tread(points);
  };

  // Several trades may work at the same place.
  const works = new Map(Object.values(WORKPLACES).map((kinds) => [kinds.join(), kinds]));
  for (const kinds of works.values()) {
    const found = kinds.map((kind) =>
      placements.flatMap((p, row) => (p.kind.endsWith(kind) && doors[row] ? [row] : [])),
    );
    const goals = found.find((rows) => rows.length > 0);
    if (!goals) continue;
    const { from, total, source } = field;
    search(cost, goals.map(start), homes.map(start), WORK.farthest / CELL, field);
    for (const home of homes) {
      const cell = start(home);
      if (cell >= 0 && total[cell]! < Infinity) link(home, goals[source[cell]!]!, WORK.used, from);
    }
    yield;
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
      const { from, total } = field;
      const cell = start(home);
      search(cost, [start(row)], [cell], (2.2 * NEIGHBOR_METERS) / CELL, field);
      if (cell >= 0 && total[cell]! < Infinity) link(home, row, 0.3, from);
    }
    yield;
  }
  // Ways only join each other where they have passed the walls, so nobody turns before that.
  const straight = ways.map(({ ends, points }) => {
    const before = straightFrom(ends[0]);
    if (ends.length > 1) return { before, after: straightFrom(ends[1]).toReversed() };
    const [first] = before;
    const [[x, z]] = points as [[number, number]];
    const isDoor = first && Math.hypot(first[0] - x, first[1] - z) < 0.01;
    return { before: isDoor ? before : [], after: [] };
  });
  const joined = yield* join(
    ways.map((way, i) =>
      way.ends.length === 1
        ? { ...way, points: way.points.slice(straight[i]!.before.length) }
        : way,
    ),
    yards,
  );
  return joined.map((way, i) => ({
    ...way,
    points: [...straight[i]!.before, ...way.points, ...straight[i]!.after],
  }));
}

/** Two ways this close to each other, in meters, are one: whoever comes later takes the older one. */
const JOINS = 2.4;
/** Half the width of a track that rovers use, in meters. */
const TRACK = 1;
/** How far to a side people walk on a narrow way, and at most on a busy one, in meters. */
const LANE = 0.38;
const WIDEST_LANE = 1.1;
/** Distance between two corners of a joined way, in meters. */
const PIECE = 3;

/**
 * Lets ways that run side by side share their corners. Feet widen a way before they wear a second
 * one next to it. The ways to the square come first. Doors stay where they are, and so do the wide
 * tracks, because rovers keep to them. All of them lead around the `yards`.
 */
function* join(ways: readonly Way[], yards: Yards): Generator<void, Way[]> {
  interface Knot {
    x: number;
    z: number;
    fixed: boolean;
    next: Map<Knot, number>;
  }
  const cells = new Map<number, Knot[]>();
  const cornerAt = (x: number, z: number, within: number, fixed: boolean): Knot => {
    const [i, k] = [Math.floor(x / JOINS), Math.floor(z / JOINS)];
    let nearest: Knot | null = null;
    let least = within;
    for (let di = -1; di <= 1; di += 1)
      for (let dk = -1; dk <= 1; dk += 1)
        for (const corner of cells.get(pairOf(i + di, k + dk)) ?? []) {
          const away = Math.hypot(corner.x - x, corner.z - z);
          if (away < least) [nearest, least] = [corner, away];
        }
    if (nearest) return nearest;
    const corner = { x, z, fixed, next: new Map<Knot, number>() };
    const near = cells.get(pairOf(i, k));
    if (near) near.push(corner);
    else cells.set(pairOf(i, k), [corner]);
    return corner;
  };
  const lines: Knot[][] = [];
  for (const { points, used, half } of ways) {
    const isTrack = half >= TRACK;
    const line: Knot[] = [];
    resample(points, PIECE).forEach(([x, z], i, all) => {
      const isEnd = i === 0 || i === all.length - 1;
      // On a track, half a piece is enough to meet the corners of another one on the same line.
      const within = isEnd ? 0.6 : isTrack ? PIECE / 2 : JOINS;
      const corner = cornerAt(x, z, within, isEnd || isTrack);
      const before = line.at(-1);
      if (corner === before) return;
      if (before) {
        before.next.set(corner, (before.next.get(corner) ?? 0) + used);
        corner.next.set(before, (corner.next.get(before) ?? 0) + used);
      }
      line.push(corner);
    });
    lines.push(line);
    yield;
  }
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
  for (const corner of loose)
    if (yards.holds([corner.x, corner.z]))
      [corner.x, corner.z] = yards.beside([corner.x, corner.z]);
  // Two ways that share both corners also share the way around whatever lies between these.
  const joined: Way[] = [];
  for (const [i, way] of ways.entries()) {
    const points = lines[i]!.flatMap(({ x, z }, k, line) => {
      const next = line[k + 1];
      return [[x, z] as const, ...(next ? yards.corners([x, z], [next.x, next.z]) : [])];
    });
    joined.push({ ...way, points });
    yield;
  }
  return joined;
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

/** What a search has found for each cell: the next one on the way, the goal, and what it costs. */
interface Field {
  from: Int32Array;
  source: Int32Array;
  total: Float64Array;
}

/**
 * Finds the easiest way to the nearest of some cells. It begins at these goals, and ends once all
 * `starts` are reached, or at the largest cost. What it found before is lost.
 */
function search(
  cost: Float32Array,
  goals: readonly number[],
  starts: readonly number[],
  farthest: number,
  { from, source, total }: Field,
): void {
  from.fill(-1);
  source.fill(-1);
  total.fill(Infinity);
  const wanted = starts.filter((cell) => cell >= 0);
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
    // Nothing in an earlier bucket can still become easier.
    while (wanted.length > 0 && Math.floor(total[wanted.at(-1)!]! * 10) < at) wanted.pop();
    if (wanted.length === 0) break;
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

/** Counts pairs of numbers: the same pair always gets the same number, and a new one the next. */
function numberer(): (a: number, b: number) => number {
  const known = new Map<number, Map<number, number>>();
  let count = 0;
  return (a, b) => {
    let row = known.get(a);
    if (!row) known.set(a, (row = new Map()));
    let number = row.get(b);
    if (number === undefined) row.set(b, (number = count++));
    return number;
  };
}

const numbered = new WeakMap<readonly Way[], readonly (readonly (number | null)[])[]>();

/** Places closer than a centimeter are one corner. A way that has bent twice misses it by a hair. */
const inCentimeters = ([x, z]: Way['points'][0]): [number, number] => [
  Math.round(x * 100),
  Math.round(z * 100),
];

/** The same for both ends of a stretch in either order. */
export const nameOf = ({ from, to }: Pick<Stretch, 'from' | 'to'>): string =>
  [from, to]
    .map((end) => inCentimeters(end).join())
    .sort()
    .join(' ');

const inDecimeters = (meters: number): string => meters.toFixed(1);

/**
 * A name for a way. Its ends lie where they are when the town is laid out anew, but they get other
 * rows. A way that bends around something new is as long as no other between its ends.
 */
export function wayNameOf({ points }: Pick<Way, 'points'>): string {
  const length = points
    .slice(1)
    .reduce((sum, [x, z], i) => sum + Math.hypot(x - points[i]![0], z - points[i]![1]), 0);
  const ends = [points[0]!, points.at(-1)!].flatMap((end) => end.map(inDecimeters));
  return [...ends, inDecimeters(length)].join(' ');
}

/**
 * A number for each piece of each way. Ways that have been joined share their corners, in either
 * direction, and so they share these numbers. They stay the same while the town grows. A piece
 * without length has none.
 */
function piecesOf(ways: readonly Way[]): readonly (readonly (number | null)[])[] {
  const known = numbered.get(ways);
  if (known) return known;
  const cornerOf = numberer();
  const pieceOf = numberer();
  const pieces = ways.map(({ points }) => {
    const corners = points.map((point) => cornerOf(...inCentimeters(point)));
    return corners.slice(1).map((to, i) => {
      const from = corners[i]!;
      return from === to ? null : pieceOf(Math.min(from, to), Math.max(from, to));
    });
  });
  numbered.set(ways, pieces);
  return pieces;
}

/** Half the width of a way on which so many people go, in meters. Where many go, it is wider. */
export const widthFor = (load: number): number =>
  Math.min(LANE + 0.13 * Math.sqrt(load), WIDEST_LANE);

/** Steps in which a way is trodden in. Each of them lays the ground of the whole town anew. */
const TREAD_STEPS = 5;

/**
 * How far a way has been trodden in, from 0 to 1. The first feet come with the walls at its ends,
 * and it is as wide as it will be when both stand.
 */
export function troddenBy({ ends }: Way, grown: (row: number) => number): number {
  const risen = Math.min(...ends.map(grown));
  return Math.ceil(clamp((risen - 0.2) / 0.8, 0, 1) * TREAD_STEPS) / TREAD_STEPS;
}

/**
 * Cuts the ways that exist so far into pieces. Where many go, the ground is pressed wider. The list
 * of ways must not change after the first call.
 */
export function stretchesOf(ways: readonly Way[], grown: (row: number) => number): Stretch[] {
  const pieces = new Map<
    number,
    { from: Way['points'][0]; to: Way['points'][0]; load: number; loads: number }
  >();
  const numbers = piecesOf(ways);
  ways.forEach((way, row) => {
    const share = troddenBy(way, grown);
    if (share === 0) return;
    const { points } = way;
    const [used, loads] = [way.used * share, way.loads * share];
    numbers[row]!.forEach((number, i) => {
      if (number === null) return;
      const known = pieces.get(number);
      if (known) {
        known.load += used;
        known.loads += loads;
      } else pieces.set(number, { from: points[i]!, to: points[i + 1]!, load: used, loads });
    });
  });
  const cornerOf = numberer();
  /** For each corner, how many people come by, and how many of them on the busiest piece. */
  const corners: { all: number; most: number }[] = [];
  for (const { from, to, load } of pieces.values())
    for (const end of [from, to]) {
      const corner = (corners[cornerOf(...inCentimeters(end))] ??= { all: 0, most: 0 });
      corner.all += load;
      corner.most = Math.max(corner.most, load);
    }
  /** 0 where a way only goes on, and 1 where as many turn off as go on. */
  const meetsAt = (end: Way['points'][0]): number => {
    const { all, most } = corners[cornerOf(...inCentimeters(end))]!;
    return clamp(all / most - 2, 0, 1);
  };
  return [...pieces.values()].map(({ from, to, load, loads }) => ({
    ...{ from, to, load, loads },
    half: widthFor(load),
    meets: [meetsAt(from), meetsAt(to)],
  }));
}

/** Meters from a corner of the net within which somebody stands on it. */
const ON_NET = 2.3;
/** A way that everybody uses is this much easier than one that hardly anybody uses. */
const EASIEST = 0.6;

interface Corner {
  x: number;
  z: number;
  next: Map<number, Edge>;
}

/** The ground between two corners, and the ways that run over it. */
interface Edge {
  meters: number;
  used: number;
  /** What it costs to go there, in meters of open ground. */
  cost: number;
  ways: Way[];
}

/** Finds the way over worn ground from one place to another. */
export class Net {
  private readonly corners: Corner[] = [];
  private readonly cells = new Map<number, number[]>();

  constructor(ways: readonly Way[]) {
    const cornerOf = numberer();
    const idOf = ([x, z]: Way['points'][0]): number => {
      const id = cornerOf(x, z);
      if (id < this.corners.length) return id;
      this.corners.push({ x, z, next: new Map() });
      const cell = pairOf(Math.floor(x / ON_NET), Math.floor(z / ON_NET));
      const near = this.cells.get(cell);
      if (near) near.push(id);
      else this.cells.set(cell, [id]);
      return id;
    };
    for (const way of ways)
      for (let i = 0; i + 1 < way.points.length; i += 1) {
        const [a, b] = [idOf(way.points[i]!), idOf(way.points[i + 1]!)];
        const [from, to] = [this.corners[a]!, this.corners[b]!];
        let edge = from.next.get(b);
        if (!edge) {
          edge = { meters: Math.hypot(to.x - from.x, to.z - from.z), used: 0, cost: 0, ways: [] };
          from.next.set(b, edge);
          to.next.set(a, edge);
        }
        edge.used += way.used;
        edge.cost = edge.meters * (EASIEST + (1 - EASIEST) * Math.exp(-edge.used / 3));
        edge.ways.push(way);
      }
  }

  /**
   * Returns x and z of every corner from one place to another, or null where the net leads to only
   * one of them. Both are paths to the square, and each is followed until it meets the net. A way
   * exists while `isThere` holds for both of its ends.
   */
  between(
    from: ArrayLike<number>,
    to: ArrayLike<number>,
    isThere: (row: number) => boolean,
  ): number[] | null {
    const start = this.entry(from, isThere);
    const goal = this.entry(to, isThere);
    if (!start || !goal) return null;
    const found = this.search(start.corner, goal.corner, isThere);
    if (!found) return null;
    const line = found.map((id): [number, number] => [this.corners[id]!.x, this.corners[id]!.z]);
    // Whoever stands between two corners does not turn back to the one behind them.
    trim(line, start.path.at(-1)!);
    line.reverse();
    trim(line, goal.path.at(-1)!);
    line.reverse();
    return [...start.path, ...line, ...goal.path.toReversed()].flat();
  }

  /** The part of a path before the net, and the corner at which it enters it. */
  private entry(
    path: ArrayLike<number>,
    isThere: (row: number) => boolean,
  ): { path: [number, number][]; corner: number } | null {
    const before: [number, number][] = [];
    for (let i = 0; i + 1 < path.length; i += 2) {
      const [x, z] = [path[i]!, path[i + 1]!];
      before.push([x, z]);
      const [cx, cz] = [Math.floor(x / ON_NET), Math.floor(z / ON_NET)];
      let corner = -1;
      let least = ON_NET;
      for (let dx = -1; dx <= 1; dx += 1)
        for (let dz = -1; dz <= 1; dz += 1)
          for (const id of this.cells.get(pairOf(cx + dx, cz + dz)) ?? []) {
            const { x: ax, z: az, next } = this.corners[id]!;
            const away = Math.hypot(ax - x, az - z);
            if (away >= least || ![...next.values()].some((edge) => isWorn(edge, isThere)))
              continue;
            corner = id;
            least = away;
          }
      if (corner >= 0) return { path: before, corner };
    }
    return null;
  }

  private search(start: number, goal: number, isThere: (row: number) => boolean): number[] | null {
    const { x: goalX, z: goalZ } = this.corners[goal]!;
    const total = new Float64Array(this.corners.length).fill(Infinity);
    const from = new Int32Array(this.corners.length);
    total[start] = 0;
    /** The least that is left from a corner, so that the search looks toward the goal first. */
    const left = ({ x, z }: Corner): number => EASIEST * Math.hypot(goalX - x, goalZ - z);
    const base = left(this.corners[start]!);
    // Buckets a quarter of a meter wide keep the order.
    const buckets: number[][] = [[start]];
    for (let at = 0; at < buckets.length; at += 1)
      for (const id of buckets[at] ?? []) {
        if (id === goal) {
          const line = [goal];
          for (let one = goal; one !== start; line.push(one)) one = from[one]!;
          return line.reverse();
        }
        const { next } = this.corners[id]!;
        for (const [other, edge] of next) {
          const sum = total[id]! + edge.cost;
          if (sum >= total[other]! || !isWorn(edge, isThere)) continue;
          total[other] = sum;
          from[other] = id;
          const bucket = Math.max(at, Math.floor((sum + left(this.corners[other]!) - base) * 4));
          (buckets[bucket] ??= []).push(other);
        }
      }
    return null;
  }
}

const isWorn = ({ ways }: Edge, isThere: (row: number) => boolean): boolean =>
  ways.some(({ ends }) => ends.every(isThere));

/** Takes the corners off the beginning of a line that lie behind somebody who joins it. */
function trim(line: [number, number][], [x, z]: readonly [number, number]): void {
  while (line.length > 1) {
    const [[ax, az], [bx, bz]] = line as [[number, number], [number, number]];
    const [dx, dz] = [bx - ax, bz - az];
    const passed = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    if (passed < 0.05) return;
    line.shift();
  }
}
