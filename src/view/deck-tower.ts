/**
 * Room for a wind turbine on a deck. Its ropes end in blocks far from the mast, and beside it stands
 * a small house for the machine. All of that has to stand on the raft, and nothing below a rope.
 *
 * Flat and in meters to the right of the middle of a raft and ahead of it, like `deck-layout.ts`.
 */

import { overEdge, overlap, placesBeside, type Size, type Spot } from './deck-layout.ts';

/** Where a turbine stands, how large it is there, and all the ground that it takes. */
export interface Tower {
  right: number;
  ahead: number;
  turn: number;
  scale: number;
  /** The foot of the mast first. */
  parts: readonly Spot[];
}

/** A piece of the ground of a turbine at full size, against its foot, in meters. */
type Part = readonly [right: number, ahead: number, wide: number, long: number];

const PARTS: readonly Part[] = [
  // The foot of the mast, the house of the machine with the pipe that leads there, and three blocks.
  [0, 0, 7, 7],
  [12, 0.3, 4.8, 11.8],
  [6.6, 0, 6.6, 1.2],
  [0, 11.3, 3.2, 3],
  [0, -11.3, 3.2, 3],
  [-11.3, 0, 3, 3.2],
];
/** Where the lower ropes hang below the roof of a house. */
const ROPES: readonly Part[] = [
  [0, 7.7, 1, 4.4],
  [0, -7.7, 1, 4.4],
  [-7.7, 0, 4.4, 1],
];

/** On a crowded raft, people put up a smaller one. */
const SCALES = [1, 0.93, 0.86, 0.79, 0.72, 0.65, 0.58, 0.5];
/** Directions in which it can stand. */
const TURNS = Array.from({ length: 24 }, (_, i) => (i * Math.PI) / 12);
/** How far from the middle its mast can stand, and the steps between two trials, in meters. */
const LOOKS = { far: 18, step: 1.2 };
/** Room between a turbine and anything else, in meters. */
const APART = 0.3;

/** The ground that a turbine takes, with or without that below its ropes. */
export function groundOf(
  { right, ahead, turn, scale }: Pick<Tower, 'right' | 'ahead' | 'turn' | 'scale'>,
  withRopes: boolean,
): Spot[] {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return (withRopes ? [...PARTS, ...ROPES] : PARTS).map(([x, z, wide, long]) => ({
    right: right + scale * (x * c + z * s),
    ahead: ahead + scale * (z * c - x * s),
    turn,
    wide: wide * scale,
    long: long * scale,
    tilt: turn,
  }));
}

/** Size of the cells on which a place is looked up before it is measured, in meters. */
const CELL = 0.5;
const GRID = 113;
const cellOf = (right: number, ahead: number): number =>
  (Math.round(ahead / CELL) + (GRID - 1) / 2) * GRID + Math.round(right / CELL) + (GRID - 1) / 2;

/** Marks each cell that lies in something else or too close to the edge. */
function blockedBy(others: readonly Spot[]): Uint8Array {
  const blocked = new Uint8Array(GRID * GRID);
  for (let i = 0; i < GRID; i += 1)
    for (let k = 0; k < GRID; k += 1) {
      const [right, ahead] = [(k - (GRID - 1) / 2) * CELL, (i - (GRID - 1) / 2) * CELL];
      const point: Spot = { right, ahead, turn: 0, wide: 0, long: 0 };
      if (overEdge(point) > 0 || others.some((other) => overlap(point, other) > 0))
        blocked[i * GRID + k] = 1;
    }
  return blocked;
}

/** Points all over the ground of a turbine that stands in the middle, no more than 1.6 m apart. */
function pointsOf(turn: number, scale: number, withRopes: boolean): Float64Array {
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return Float64Array.from(
    (withRopes ? [...PARTS, ...ROPES] : PARTS).flatMap(([x, z, wide, long]) => {
      const [across, along] = [Math.ceil(wide / 1.6), Math.ceil(long / 1.6)];
      return Array.from({ length: (across + 1) * (along + 1) }, (_, i) => {
        const px = x + wide * ((i % (across + 1)) / across - 0.5);
        const pz = z + long * (Math.floor(i / (across + 1)) / along - 0.5);
        return [scale * (px * c + pz * s), scale * (pz * c - px * s)];
      }).flat();
    }),
  );
}

/** The same points for every direction and size, because every turbine asks for them. */
const known = new Map<string, Float64Array>();
function knownPoints(turn: number, scale: number, withRopes: boolean): Float64Array {
  const key = `${turn} ${scale} ${withRopes}`;
  const points = known.get(key) ?? pointsOf(turn, scale, withRopes);
  known.set(key, points);
  return points;
}

/** Whether none of the points lies in a building without a tilt. */
function isBeside(points: Float64Array, right: number, ahead: number, spot: Spot): boolean {
  const [wide, long] = [spot.wide / 2 + APART, spot.long / 2 + APART];
  for (let i = 0; i < points.length; i += 2)
    if (
      Math.abs(points[i]! + right - spot.right) < wide &&
      Math.abs(points[i + 1]! + ahead - spot.ahead) < long
    )
      return false;
  return true;
}

/**
 * A place for a turbine near the one it wishes for, on the deck and in nothing else. It is as large
 * as it can be while one of the `leaving` still finds room beside it, the first of them if possible.
 */
export function findTower(
  wish: Pick<Spot, 'right' | 'ahead'>,
  others: readonly Spot[],
  leaving: readonly (Size | null)[],
): Tower {
  const { far, step } = LOOKS;
  const blocked = blockedBy(others);
  const middles: [number, number, number][] = [];
  for (let right = -far; right <= far; right += step)
    for (let ahead = -far; ahead <= far; ahead += step)
      if (!blocked[cellOf(right, ahead)])
        middles.push([(right - wish.right) ** 2 + (ahead - wish.ahead) ** 2, right, ahead]);
  middles.sort(([a], [b]) => a - b);
  for (const size of leaving) {
    const free = size && placesBeside(size, others);
    for (const withRopes of [true, false])
      for (const scale of SCALES)
        for (const [, right, ahead] of middles)
          for (const turn of TURNS) {
            const points = knownPoints(turn, scale, withRopes);
            let isOpen = true;
            for (let i = 0; isOpen && i < points.length; i += 2)
              isOpen = blocked[cellOf(right + points[i]!, ahead + points[i + 1]!)] === 0;
            if (!isOpen || free?.every((spot) => !isBeside(points, right, ahead, spot))) continue;
            const parts = groundOf({ right, ahead, turn, scale }, withRopes);
            const stands = parts.every(
              (part) =>
                overEdge(part) === 0 && others.every((other) => overlap(part, other, APART) === 0),
            );
            if (stands) return { right, ahead, turn, scale, parts };
          }
  }
  const last = { ...wish, turn: 0, scale: SCALES.at(-1)! };
  return { ...last, parts: groundOf(last, false) };
}
