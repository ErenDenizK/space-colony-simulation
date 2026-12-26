/**
 * Room for a wind turbine on a deck. Its ropes end in blocks far from the mast, and beside it stands
 * a small house for the machine. All of that has to stand on the raft, and nothing below a rope.
 *
 * Flat and in meters to the right of the middle of a raft and ahead of it, like `deck-layout.ts`.
 */

import { isOutside, overEdge, overlap, placesBeside, type Size, type Spot } from './deck-layout.ts';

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

/** Which cells lie too close to the edge of a deck, or beside it. */
const OUTSIDE = Uint8Array.from({ length: GRID * GRID }, (_, cell) => {
  const at = (i: number): number => (i - (GRID - 1) / 2) * CELL;
  const [right, ahead] = [at(cell % GRID), at(Math.floor(cell / GRID))];
  return overEdge({ right, ahead, turn: 0, wide: 0, long: 0 }) > 0 ? 1 : 0;
});

/** Marks each cell that lies in something else or too close to the edge. */
function blockedBy(others: readonly Spot[]): Uint8Array {
  const blocked = OUTSIDE.slice();
  for (const { right, ahead, wide, long, tilt = 0 } of others) {
    const [s, c] = [Math.sin(tilt), Math.cos(tilt)];
    const reach = Math.ceil(Math.hypot(wide, long) / 2 / CELL);
    const [col, row] = [Math.round(right / CELL), Math.round(ahead / CELL)];
    for (let k = row - reach; k <= row + reach; k += 1)
      for (let i = col - reach; i <= col + reach; i += 1) {
        const [x, z] = [i * CELL - right, k * CELL - ahead];
        if (Math.abs(x * c - z * s) >= wide / 2 || Math.abs(x * s + z * c) >= long / 2) continue;
        if (Math.max(Math.abs(i), Math.abs(k)) * 2 < GRID) blocked[cellOf(i * CELL, k * CELL)] = 1;
      }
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

/** The same points for each size and direction, because every turbine asks for them. */
const POINTS = [true, false].map((withRopes) => ({
  withRopes,
  sizes: SCALES.map((scale) => ({
    scale,
    turns: TURNS.map((turn) => ({ turn, points: pointsOf(turn, scale, withRopes) })),
  })),
}));

/** For each cell, which of up to 32 times `words` places it lies in, as bits. */
interface Covers {
  words: number;
  bits: Int32Array;
  all: Int32Array;
}

function coversOf(places: readonly Spot[]): Covers {
  const words = Math.ceil(places.length / 32);
  const bits = new Int32Array(GRID * GRID * words);
  const all = new Int32Array(words);
  for (const [n, { right, ahead, wide, long }] of places.entries()) {
    const [word, bit] = [n >> 5, 1 << (n & 31)];
    all[word]! |= bit;
    const [across, along] = [wide / 2 + APART, long / 2 + APART];
    for (let z = Math.ceil((ahead - along) / CELL) * CELL; z <= ahead + along; z += CELL)
      for (let x = Math.ceil((right - across) / CELL) * CELL; x <= right + across; x += CELL)
        bits[cellOf(x, z) * words + word]! |= bit;
  }
  return { words, bits, all };
}

/** Whether at least one of the places stays free of all the points. */
function leavesOne(
  points: Float64Array,
  right: number,
  ahead: number,
  { words, bits, all }: Covers,
): boolean {
  for (let word = 0; word < words; word += 1) {
    let covered = 0;
    for (let i = 0; i < points.length && covered !== all[word]; i += 2)
      covered |= bits[cellOf(right + points[i]!, ahead + points[i + 1]!) * words + word]!;
    if (covered !== all[word]) return true;
  }
  return false;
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
    const free = size && coversOf(placesBeside(size, others).filter(isOutside));
    for (const { withRopes, sizes } of POINTS)
      for (const { scale, turns } of sizes)
        for (const [, right, ahead] of middles)
          for (const { turn, points } of turns) {
            let isOpen = true;
            for (let i = 0; isOpen && i < points.length; i += 2)
              isOpen = blocked[cellOf(right + points[i]!, ahead + points[i + 1]!)] === 0;
            if (!isOpen || (free && !leavesOne(points, right, ahead, free))) continue;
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
