/** Where the cells of a floating town lie: six-sided rafts side by side, counted in a spiral. */

/** From the middle of one raft to the middle of the next, in meters. */
export const PITCH = 52;
/** From the middle of a raft to the middle of each of its six sides, in meters. */
export const RAFT_HALF = 24;
/** Water between two rafts, in meters. */
export const GAP = PITCH - 2 * RAFT_HALF;
/** Six neighbors, each a sixth of a turn after the one before. The first one lies ahead. */
export const SIDES = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const;

/** A cell by its steps ahead, and in the direction a sixth of a turn away from that. */
export type Steps = readonly [q: number, r: number];

/** Where a cell of the spiral lies. Cell 0 is the middle, 1 to 6 stand around it, and so on. */
export function stepsOf(cell: number): Steps {
  if (cell <= 0) return [0, 0];
  let ring = 1;
  let first = 1;
  while (cell >= first + 6 * ring) {
    first += 6 * ring;
    ring += 1;
  }
  const side = Math.floor((cell - first) / ring);
  const along = (cell - first) % ring;
  const [q, r] = SIDES[side]!;
  const [dq, dr] = SIDES[(side + 2) % 6]!;
  return [q * ring + dq * along, r * ring + dr * along];
}

/** Number of a cell in the spiral. */
export function cellOf([q, r]: Steps): number {
  const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  if (ring === 0) return 0;
  const first = 1 + 3 * ring * (ring - 1);
  for (let i = first; i < first + 6 * ring; i += 1) {
    const [a, b] = stepsOf(i);
    if (a === q && b === r) return i;
  }
  throw new Error(`No cell lies at ${q}, ${r}.`);
}

/** Middle of a cell in meters, as seen from cell 0: toward `front`, and at a right angle to it. */
export function placeOfCell([q, r]: Steps, front: number): { x: number; z: number } {
  const [a, b] = [front, front + Math.PI / 3];
  return {
    x: PITCH * (q * Math.sin(a) + r * Math.sin(b)),
    z: PITCH * (q * Math.cos(a) + r * Math.cos(b)),
  };
}

/** The six cells around a cell. */
export function neighborsOf(cell: number): number[] {
  const [q, r] = stepsOf(cell);
  return SIDES.map(([dq, dr]) => cellOf([q + dq, r + dr]));
}
