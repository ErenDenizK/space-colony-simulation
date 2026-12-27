/**
 * The shape of a town at sea. Its rafts float in the cells of a honeycomb, numbered in a spiral:
 * 0 in the middle, 1 to 6 around it, 7 to 18 around those. Nothing here knows about colonies.
 */

import type { StructureKind } from './types.ts';

/** Places on one raft. */
export const SLOTS = 4;

/** Places that a kind of structure takes up on its raft. A raft itself stands on none. */
export function slotsOf(kind: StructureKind): number {
  switch (kind) {
    case 'raft':
      return 0;
    case 'greenhouse':
    case 'electronics-works':
      return 2;
    // Two thousand square meters of film, a whole deck.
    case 'solar-field':
      return 4;
    default:
      return 1;
  }
}

/**
 * Steps to the six neighbors of a cell, each a sixth of a turn after the one before. They count
 * along two axes that stand 60 degrees apart.
 */
const SIDES: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

/** Cells inside a ring, and so the number of its first cell. */
const before = (ring: number): number => (ring === 0 ? 0 : 3 * ring * (ring - 1) + 1);

/** Where a cell lies, in steps along the two axes. Each ring begins on the first axis. */
export function placeOf(cell: number): readonly [q: number, r: number] {
  if (cell <= 0) return [0, 0];
  let ring = 1;
  while (before(ring + 1) <= cell) ring += 1;
  const side = Math.floor((cell - before(ring)) / ring);
  const along = (cell - before(ring)) % ring;
  const [q, r] = SIDES[side]!;
  const [dq, dr] = SIDES[(side + 2) % 6]!;
  return [q * ring + dq * along, r * ring + dr * along];
}

/** The cell at a place, the other way around. */
export function cellAt(q: number, r: number): number {
  const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  for (let cell = before(ring); cell < before(ring + 1); cell += 1) {
    const [atQ, atR] = placeOf(cell);
    if (atQ === q && atR === r) return cell;
  }
  throw new Error(`No cell lies at ${q}, ${r}.`);
}

const known: (readonly number[])[] = [];

/** The six cells around a cell. */
export function neighbors(cell: number): readonly number[] {
  const [q, r] = placeOf(cell);
  return (known[cell] ??= SIDES.map(([dq, dr]) => cellAt(q + dq, r + dr)));
}

/**
 * How many rafts lie between each raft and the open water. 0 has water on at least one side and
 * takes the waves, 1 lies right behind such a raft, and so on.
 */
export function rowsOf(cells: Iterable<number>): Map<number, number> {
  const taken = new Set(cells);
  const rows = new Map<number, number>();
  let edge = [...taken].filter((cell) => neighbors(cell).some((next) => !taken.has(next)));
  for (const cell of edge) rows.set(cell, 0);
  for (let row = 1; edge.length > 0; row += 1) {
    const inner: number[] = [];
    for (const cell of edge) {
      for (const next of neighbors(cell)) {
        if (!taken.has(next) || rows.has(next)) continue;
        rows.set(next, row);
        inner.push(next);
      }
    }
    edge = inner;
  }
  return rows;
}

/** The free cell nearest to the middle, where the next raft goes. */
export function freeCell(cells: Iterable<number>): number {
  const taken = new Set(cells);
  let cell = 0;
  while (taken.has(cell)) cell += 1;
  return cell;
}
