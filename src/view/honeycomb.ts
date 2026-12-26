/** How large the honeycomb of a town at sea is. `core/colony/honeycomb.ts` numbers its cells. */

import { neighbors } from '../core/colony/honeycomb.ts';

/** From the middle of one raft to the middle of the next, in meters. */
export const PITCH = 52;
/** From the middle of a raft to the middle of each of its six sides, in meters. */
export const RAFT_HALF = 24;
/** Water between two rafts, in meters. */
export const GAP = PITCH - 2 * RAFT_HALF;

/** A cell by its steps ahead, and in the direction a sixth of a turn away from that. */
export type Steps = readonly [q: number, r: number];

/** Middle of a cell in meters, as seen from cell 0. The first of its neighbors lies toward `front`. */
export function placeOfCell([q, r]: Steps, front: number): { x: number; z: number } {
  const [a, b] = [front, front + Math.PI / 3];
  return {
    x: PITCH * (q * Math.sin(a) + r * Math.sin(b)),
    z: PITCH * (q * Math.cos(a) + r * Math.cos(b)),
  };
}

/** Days without a raft that count as much as one more raft on the way. */
const DAYS_FOR_A_DETOUR = 30;

/**
 * For each cell, the side through which people leave it for the first raft, by the shortest way.
 * `missing` is the number of days on which no raft lies in a cell. People go around it for that.
 */
export function wayHome(
  all: Iterable<number>,
  missing: (cell: number) => number = () => 0,
): Map<number, number> {
  const outBy = new Map<number, number>();
  const cost = new Map<number, number>([[0, 0]]);
  const open = new Set(all).add(0);
  while (open.size > 0) {
    let [cell, least] = [-1, Infinity];
    for (const one of open) {
      const its = cost.get(one) ?? Infinity;
      if (its < least) [cell, least] = [one, its];
    }
    if (cell === -1) break;
    open.delete(cell);
    if (cell === 0) outBy.set(0, 0);
    neighbors(cell).forEach((other, side) => {
      if (!open.has(other)) return;
      const total = least + 1 + (cell === 0 ? 0 : missing(cell) / DAYS_FOR_A_DETOUR);
      if (total >= (cost.get(other) ?? Infinity)) return;
      cost.set(other, total);
      outBy.set(other, (side + 3) % 6);
    });
  }
  return outBy;
}
