/**
 * Where the dead of a town have their stones.
 *
 * The field lies at the edge of the town, where somebody on the heap of soil sees it as well.
 * It begins with one stone and grows around it, past whatever stands in the way.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import { RandomStream } from '../core/random.ts';
import {
  EYE_HEIGHT,
  heightWithHeap,
  seenFrom,
  type Ground,
  type Lookout,
  type Stand,
} from './lookout.ts';
import { STONE_VARIANTS } from './objects/stand-ins.ts';
import type { Placement } from './settlement.ts';
import { atOnce } from './work.ts';

/** What the plan needs to know about a stone. */
export interface Remembered {
  /** Day on which it is set. */
  day: number;
  /** Size against a stone for a grown-up. */
  size: number;
}

/** From one stone to the next in a row, and from row to row, in meters. */
export const SLAB_METERS = 2.1;
export const ROW_METERS = 3.1;
/** The field is about this many times as wide as it is deep. */
const WIDE = 2.6;
/** Free ground around a stone, in meters. Nobody wants them at the door. */
const FREE = 6;
/** Columns to each side, and rows, among which the field is laid. */
const COLUMNS = 56;
const ROWS = 48;
/** What a place in the reach of the sea costs, in meters: more than any place on dry ground. */
const LOW = 1e5;
/** Days that a stone takes to appear, as for all scenery that comes later. */
const APPEARING = 40;

/** With fewer stones than this, nobody would see where they stand. */
const FIELD = 3;
/** Where the eye stands from a stone: behind it as seen from the town, and to the right, in meters. */
const FROM_STONE = { behind: 3.1, right: 0.85 };
/** No other stone may be this close to the eye, in meters. */
const CLOSE = 2.3;

/** Finds a place for all stones that a town will ever set, and lays them out. */
export const layStones = (...town: Parameters<typeof stonesInSteps>): Placement[] =>
  atOnce(stonesInSteps(...town));

/** The same, with room for a picture after every row. */
export function* stonesInSteps(
  stones: readonly Remembered[],
  lookout: Lookout,
  /** Final size of the heap against its shape. */
  scale: number,
  /** Whether nothing else stands or lies within a distance of a place, and the ground is firm. */
  open: (x: number, z: number, radius: number) => boolean,
  heightAt: (x: number, z: number) => number,
  key: string,
  /** For how many the field is laid out. It takes no more. */
  room = stones.length,
  /** Where a storm brings the sea. Nobody buries their dead there while there is other room. */
  flooded: (x: number, z: number) => boolean = () => false,
): Generator<void, Placement[]> {
  if (stones.length === 0) return [];
  const { x, z, heading } = lookout;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  /** A place as seen by somebody on the heap who looks at the town. */
  const seen = (right: number, ahead: number): [number, number] => [
    x + sin * ahead - cos * right,
    z + cos * ahead + sin * right,
  ];
  const from = seenFrom(lookout, scale) + 2;
  const width = 2 * COLUMNS + 1;
  const rightOf = (cell: number): number => ((cell % width) - COLUMNS) * SLAB_METERS;
  const aheadOf = (cell: number): number => from + Math.floor(cell / width) * ROW_METERS;
  const free: boolean[] = [];
  const low: boolean[] = [];
  while (free.length < width * ROWS) {
    const cell = free.length;
    const place = seen(rightOf(cell), aheadOf(cell));
    free.push(open(...place, FREE));
    low.push(free[cell]! && flooded(...place));
    if (cell % width === 0) yield;
  }
  const isFree = (column: number, row: number): boolean =>
    column >= 0 && column < width && row >= 0 && row < ROWS && free[row * width + column]!;

  // Half the size that the whole field will have.
  const deep = Math.sqrt((room * SLAB_METERS * ROW_METERS) / WIDE) / 2;
  const half = { columns: (deep * WIDE) / SLAB_METERS, rows: deep / ROW_METERS };
  let first = -1;
  let least = Infinity;
  for (const [cell, usable] of free.entries()) {
    if (cell % width === 0) yield;
    if (!usable) continue;
    const [right, ahead] = [rightOf(cell), aheadOf(cell)];
    const aside = right / ahead;
    // Close to the heap, and not behind the bench that stands there on the left.
    let cost = ahead + 40 * Math.abs(aside - 0.16) + 400 * Math.max(0, Math.abs(aside) - 0.4);
    if (low[cell]) cost += LOW;
    if (cost >= least) continue;
    // One field rather than stones in the gaps between houses.
    const [column, row] = [cell % width, Math.floor(cell / width)];
    for (let i = -1; i <= 1; i += 0.25)
      for (let k = -1; k <= 1; k += 0.5) {
        const [aColumn, aRow] = [
          column + Math.round(i * half.columns),
          row + Math.round(k * half.rows),
        ];
        if (!isFree(aColumn, aRow) || low[aRow * width + aColumn]) cost += 5;
      }
    for (let share = 0.45; share < 1; share += 0.07)
      if (!open(...seen(right * share, ahead * share), 0)) cost += 12;
    if (cost >= least) continue;
    least = cost;
    first = cell;
  }
  if (first < 0) return [];

  const random = new RandomStream(key, 'stones');
  const waiting = new Map([[first, 0]]);
  const taken = new Set<number>();
  const placements: Placement[] = [];
  for (const { day, size } of stones.slice(0, room)) {
    let cell = -1;
    let nearest = Infinity;
    for (const [one, away] of waiting)
      if (away < nearest) {
        nearest = away;
        cell = one;
      }
    if (cell < 0) break;
    waiting.delete(cell);
    taken.add(cell);
    const [column, row] = [cell % width, Math.floor(cell / width)];
    for (const [i, k] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = (row + k) * width + column + i;
      if (!isFree(column + i, row + k) || taken.has(next) || waiting.has(next)) continue;
      const across = (rightOf(next) - rightOf(first)) / WIDE;
      const away = Math.hypot(across, aheadOf(next) - aheadOf(first));
      waiting.set(next, low[next] ? LOW + away : away);
    }
    const [sx, sz] = seen(
      rightOf(cell) + random.between(-0.18, 0.18),
      aheadOf(cell) + random.between(-0.16, 0.16),
    );
    placements.push({
      kind: 'stone',
      variant: random.integer(0, STONE_VARIANTS - 1),
      structure: null,
      x: sx,
      y: heightAt(sx, sz),
      z: sz,
      heading: heading + random.between(-0.07, 0.07),
      roll: random.between(-0.05, 0.05),
      scale: size * random.between(0.94, 1.06),
      from: day + APPEARING,
    });
  }
  return placements;
}

/** Something to look for, with the height of its roof. */
export interface Sight {
  x: number;
  y: number;
  z: number;
}

/** Stones and houses that are tried, spread evenly over all of them. */
const TRIED = 36;
const spread = <T>(all: readonly T[]): T[] =>
  all.filter((_, i) => i % Math.ceil(all.length / TRIED) === 0);

/**
 * Somebody who stands behind a stone, with as many others before them as the field has there, and
 * looks at the town. The ground may hide the town from the first row, so they look for a place from
 * which they see it.
 */
export function standAmong(
  stones: readonly { x: number; z: number }[],
  homes: readonly Sight[],
  lookout: Lookout,
  /** Size of the heap against its shape. */
  scale: number,
  ground: Ground,
): Stand | null {
  if (stones.length < FIELD || homes.length === 0) return null;
  const { middle } = lookout;
  const wanted = Math.min(stones.length, 14);
  let best: Stand | null = null;
  let most = -Infinity;
  for (const stone of spread(stones)) {
    const far = Math.hypot(middle.x - stone.x, middle.z - stone.z);
    const [ax, az] = [(middle.x - stone.x) / far, (middle.z - stone.z) / far];
    const x = stone.x - ax * FROM_STONE.behind - az * FROM_STONE.right;
    const z = stone.z - az * FROM_STONE.behind + ax * FROM_STONE.right;
    const y = heightWithHeap(lookout, scale, x, z, ground) + EYE_HEIGHT;
    let before = 0;
    let close = false;
    for (const other of stones) {
      const [dx, dz] = [other.x - x, other.z - z];
      const away = Math.hypot(dx, dz);
      if (away < CLOSE) close = true;
      if (away < 40 && dx * ax + dz * az > away * 0.9) before += 1;
    }
    if (close) continue;
    const seen = spread(homes).filter((home) => isInSight([x, y, z], home, ground));
    const score = seen.length / Math.min(homes.length, 12) + Math.min(before, wanted) / wanted;
    if (score <= most) continue;
    most = score;
    const at = seen.length > 0 ? { x: 0, z: 0 } : middle;
    for (const home of seen) {
      at.x += home.x / seen.length;
      at.z += home.z / seen.length;
    }
    best = { eye: [x, y, z], target: [at.x, middle.y + 2, at.z] };
  }
  return best;
}

/** Whether no ground stands between an eye and a roof. */
function isInSight(eye: readonly [number, number, number], home: Sight, ground: Ground): boolean {
  const [x, y, z] = eye;
  for (let i = 1; i < 14; i += 1) {
    const share = i / 14;
    const at = { x: lerp(x, home.x, share), z: lerp(z, home.z, share) };
    if (ground(at.x, at.z) > lerp(y, home.y, share)) return false;
  }
  return true;
}

/** What a stone tips over in an ordinary quake under the gravity of Mars, in radians (invented). */
const QUAKE_LEAN = 0.035;
/** A stone that leans more than this would fall (invented). */
const MOST_LEAN = 0.2;
/** Gravity of Mars, in meters per second squared. */
const MARS = 3.7;
/** Days in which the picture tips a stone. A quake takes a second. */
const TIPPING = 30;

/** A quake that somebody noticed. */
export interface Quake {
  day: number;
  /** 1 if it damaged something, 2 if it was a violent one. */
  weight: number;
}

/** How far the stones lean. Nobody sets them upright again, so an old field has kept every quake. */
export class Leaning {
  private readonly quakes: readonly Quake[];
  /** By stone, what each quake adds to its lean. */
  private readonly added: number[][];

  constructor(
    stones: readonly Placement[],
    quakes: readonly Quake[],
    gravity: number,
    key: string,
  ) {
    this.quakes = quakes;
    const each = QUAKE_LEAN * clamp(MARS / Math.max(gravity, 0.1), 0.4, 2);
    this.added = stones.map(({ from = 0, roll = 0 }, i) => {
      const random = new RandomStream(key, 'lean', i);
      // It leans further to the side to which it leaned from the first day on.
      const side = roll < 0 ? -1 : 1;
      let left = MOST_LEAN - Math.abs(roll);
      return quakes.map(({ day, weight }) => {
        const share = random.between(0.4, 1.6);
        if (day < from) return 0;
        const lean = Math.min(left, each * weight * share);
        left -= lean;
        return side * lean;
      });
    });
  }

  /** How many quakes there were by a day, with a part of one that has just come. */
  shaken(day: number): number {
    return this.quakes.reduce((sum, quake) => sum + smoothstep(0, TIPPING, day - quake.day), 0);
  }

  /** What a stone leans more on a day than when it was set, in radians. */
  at(stone: number, day: number): number {
    let lean = 0;
    this.quakes.forEach((quake, i) => {
      if (day > quake.day) lean += this.added[stone]![i]! * smoothstep(0, TIPPING, day - quake.day);
    });
    return lean;
  }
}
