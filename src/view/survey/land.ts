/** What a surveyor looks at before anybody draws a line: where it is dry, how even, and which way the shore runs. */

import { DEGREES } from '../../core/math.ts';
import type { GroundProbe } from '../settlement.ts';
import { beside, cornersOf, type Box, type Spot } from './plane.ts';

/** The land is measured on a grid that reaches this far, with so many meters from line to line. */
const REACH = 360;
const STEP = 8;
/** Over how many steps the line of the water is smoothed. A street does not follow every cove. */
const SMOOTH = 2;
/** Without a shore, streets bend around a place so far behind the town. */
const BEND = 260;
/** How far the middle of a town is from the water that a storm brings. See `FROM_WATER` in `outline.ts`. */
const INLAND = 92;
const LINES = (2 * REACH) / STEP + 1;

export class Land {
  readonly probe: GroundProbe;
  /** The direction in which the town looks. By the sea, that is where the water is. */
  readonly front: number;
  private readonly heights: Float64Array;
  private readonly inland: Float64Array | null;
  /** Whoever looks for a lot moves a building by a meter at a time and asks for many spots again. */
  private readonly known = new Map<string, ReturnType<GroundProbe>>();

  constructor(probe: GroundProbe, front: number) {
    this.probe = (x, z) => {
      const key = `${x} ${z}`;
      const found = this.known.get(key) ?? probe(x, z);
      this.known.set(key, found);
      return found;
    };
    this.front = front;
    this.heights = new Float64Array(LINES * LINES);
    const flooded = new Uint8Array(LINES * LINES);
    for (let row = 0; row < LINES; row += 1)
      for (let column = 0; column < LINES; column += 1) {
        const cell = row * LINES + column;
        const found = probe(column * STEP - REACH, row * STEP - REACH);
        this.heights[cell] = found.y;
        if (found.flooded) flooded[cell] = 1;
      }
    this.inland = distances(flooded);
  }

  /** The place so many meters out toward the front, and so many along it. */
  at(out: number, along: number): Spot {
    return beside([0, 0], this.front, along, out);
  }

  /**
   * Meters from the ground that storms flood, along smooth lines. Without a sea, it is how far a
   * place lies back from a wide curve in front of the town, so that streets bend there as well.
   */
  back([x, z]: Spot): number {
    const { inland } = this;
    if (!inland) {
      const [cx, cz] = this.at(-BEND, 0);
      return INLAND + BEND - Math.hypot(x - cx, z - cz);
    }
    return between(inland, x, z);
  }

  /** Which way inland is at a place, and by how much `back` grows with a meter there. */
  private inlandFrom([x, z]: Spot): { toward: Spot; steep: number } {
    const lean: Spot = [
      (this.back([x + 6, z]) - this.back([x - 6, z])) / 12,
      (this.back([x, z + 6]) - this.back([x, z - 6])) / 12,
    ];
    const steep = Math.hypot(...lean);
    return steep > 0.05
      ? { toward: [lean[0] / steep, lean[1] / steep], steep }
      : { toward: this.at(-1, 0), steep: 1 };
  }

  /** The place with this distance from the water that is nearest to another one. */
  onLevel(level: number, from: Spot): Spot {
    let at = from;
    for (let i = 0; i < 40; i += 1) {
      const away = level - this.back(at);
      if (Math.abs(away) < 0.05) break;
      const { toward, steep } = this.inlandFrom(at);
      const step = (0.8 * Math.max(-20, Math.min(20, away))) / Math.max(steep, 0.5);
      at = [at[0] + toward[0] * step, at[1] + toward[1] * step];
    }
    return at;
  }

  /**
   * A line that stays at this distance from the water, as people go who follow a shore. It begins
   * near a place, and with the water on the right for more than 0 meters, or on the left for less.
   */
  alongShore(level: number, from: Spot, meters: number): Spot[] {
    const line = [this.onLevel(level, from)];
    const step = 6;
    for (let gone = step; gone <= Math.abs(meters); gone += step) {
      const [x, z] = line.at(-1)!;
      const { toward } = this.inlandFrom([x, z]);
      const ahead = Math.sign(meters) * step;
      line.push(this.onLevel(level, [x - toward[1] * ahead, z + toward[0] * ahead]));
    }
    return line;
  }

  /**
   * Whether people can build on a box: dry in every storm, not steep, and with a difference in
   * height of at most so many meters from one end to the other.
   */
  isFirm(box: Box, most: number): boolean {
    // The grid tells quickly what is far too uneven.
    const rough = netOver(box, 0).map(([x, z]) => between(this.heights, x, z));
    if (Math.max(...rough) - Math.min(...rough) > 1.4 * most) return false;
    // The first spot that is too high or too low is enough.
    let [low, high] = [Infinity, -Infinity];
    for (const spot of netOver(box, 0.5)) {
      const { y, steep } = this.probe(...spot);
      [low, high] = [Math.min(low, y), Math.max(high, y)];
      if (steep || high - low > most) return false;
    }
    return this.isDry(box, 2);
  }

  /** Whether no storm reaches any part of a box, with some room around it. */
  isDry(box: Box, room = 0): boolean {
    return netOver(box, room).every((spot) => !this.probe(...spot).flooded);
  }
}

/** The direction in which a needle would show `degrees`, clockwise from north. */
export const fromCompass = (degrees: number): number => (180 - degrees) * DEGREES;

function cellOf(place: number): [number, number] {
  const at = Math.min(LINES - 1.001, Math.max(0, (place + REACH) / STEP));
  return [Math.floor(at), at - Math.floor(at)];
}

/** The corners of a box, the middles of its sides, and its middle. */
const netOver = (box: Box, room: number): Spot[] => [
  ...[...cornersOf(box, room), ...sidesOf(box, room), [box.x, box.z] as const].map(
    ([x, z]): Spot => [Math.round(x * 4) / 4, Math.round(z * 4) / 4],
  ),
];

function sidesOf(box: Box, room: number): Spot[] {
  const corners = cornersOf(box, room);
  return corners.map((corner, i) => {
    const next = corners[(i + 1) % corners.length]!;
    return [(corner[0] + next[0]) / 2, (corner[1] + next[1]) / 2];
  });
}

/** What a grid holds at a place between its lines. */
function between(grid: Float64Array, x: number, z: number): number {
  const [i, u] = cellOf(x);
  const [k, v] = cellOf(z);
  const at = (column: number, row: number): number => grid[row * LINES + column]!;
  return (
    (at(i, k) * (1 - u) + at(i + 1, k) * u) * (1 - v) +
    (at(i, k + 1) * (1 - u) + at(i + 1, k + 1) * u) * v
  );
}

/** For each place of the grid, how far it is from flooded ground, or null where there is none. */
function distances(flooded: Uint8Array): Float64Array | null {
  if (!flooded.includes(1) || !flooded.includes(0)) return null;
  /** Places with a neighbor of the other kind. */
  const edge: { column: number; row: number; isWet: number }[] = [];
  flooded.forEach((isWet, cell) => {
    const [column, row] = [cell % LINES, Math.floor(cell / LINES)];
    const isEdge = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([i, k]) => {
      const [c, r] = [column + i!, row + k!];
      if (c < 0 || r < 0 || c >= LINES || r >= LINES) return false;
      return flooded[r * LINES + c] !== isWet;
    });
    if (isEdge) edge.push({ column, row, isWet });
  });
  let far = Float64Array.from(flooded, (isWet, cell) => {
    const [column, row] = [cell % LINES, Math.floor(cell / LINES)];
    let least = Infinity;
    for (const other of edge)
      if (other.isWet !== isWet)
        least = Math.min(least, (other.column - column) ** 2 + (other.row - row) ** 2);
    return (isWet ? -1 : 1) * Math.max(0, Math.sqrt(least) - 0.5) * STEP;
  });
  for (let round = 0; round < 3; round += 1)
    for (const step of [1, LINES]) far = smoothed(far, step);
  return far;
}

/** The mean of each place and its neighbors along rows or columns. */
function smoothed(values: Float64Array, step: number): Float64Array<ArrayBuffer> {
  return Float64Array.from(values, (_, cell) => {
    const place = step === 1 ? cell % LINES : Math.floor(cell / LINES);
    let sum = 0;
    let count = 0;
    for (let k = -SMOOTH; k <= SMOOTH; k += 1)
      if (place + k >= 0 && place + k < LINES) {
        sum += values[cell + k * step]!;
        count += 1;
      }
    return sum / count;
  });
}
