/** How large the honeycomb of a town at sea is. `core/colony/honeycomb.ts` numbers its cells. */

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
