/**
 * How the rafts of a town ride the sea.
 *
 * Each raft is stiff. It lies on the long waves that the water shows and evens out all that are
 * shorter than itself. Its neighbors to windward have broken the waves before. So the outer rafts
 * pitch, and the inner ones hardly move, until a storm brings waves as long as the town.
 *
 * One plane for each cell of the honeycomb says all of this. The shaders read it and find the cell
 * of a thing by its place, so whatever stands on a raft moves with it: walls, people, lamps, and
 * lit windows. What spans the water between two rafts, such as a bridge, goes over from one plane
 * to the other.
 */

import { neighbors, placeOf } from '../core/colony/honeycomb.ts';
import { sunkAt, type RaftLife } from './afloat.ts';
import { PITCH, placeOfCell, RAFT_HALF, type Steps } from './honeycomb.ts';
import { phaseAt, type SeaState } from './sea.ts';

/** Rows of cells around the middle whose rafts have a motion of their own. */
export const RIDE_RINGS = 4;
/** Cells along each side of the table. */
export const RIDE_SIDE = 2 * RIDE_RINGS + 1;
export const RIDE_CELLS = RIDE_SIDE * RIDE_SIDE;

/** Steps to a cell itself and to its neighbors. */
const AROUND: readonly Steps[] = [0, ...neighbors(0)].map(placeOf);

/** Depth of the plates around a raft below the water, in meters. */
const SKIRT = 2.5;

/** Half the width of a buoy, in meters. */
export const BUOY_HALF = 1;

/** The motion of one cell: how much it is lifted, and how it leans. */
export interface Plane {
  /** Above its place in still water, in meters. */
  height: number;
  /** Rise per meter toward x and z. */
  slopeX: number;
  slopeZ: number;
}

/** Share of a wave that comes through behind one row of rafts, by its number in radians per meter. */
export function through(number: number): number {
  const held = RAFT_HALF * number * Math.exp(Math.min(SKIRT * number, 6));
  return 1 / Math.sqrt(1 + held * held);
}

/**
 * How a raft lies on the long waves: the plane that fits them best over its width, of which `half`
 * is a half. `rows` is the number of rafts, or a part of one, that broke them before.
 */
export function planeOf(
  { swell }: Pick<SeaState, 'swell'>,
  x: number,
  z: number,
  seconds: number,
  rows: number,
  half = RAFT_HALF,
): Plane {
  const plane: Plane = { height: 0, slopeX: 0, slopeZ: 0 };
  for (const wave of swell) {
    const number = Math.hypot(wave.x, wave.z);
    const amplitude = wave.amplitude * through(number) ** rows;
    if (amplitude < 1e-5) continue;
    const across = number * half;
    const [sine, cosine] = [Math.sin(across), Math.cos(across)];
    const angle = wave.x * x + wave.z * z + phaseAt(wave, seconds);
    plane.height += ((amplitude * sine) / across) * Math.cos(angle);
    const lean = (3 * (sine - across * cosine)) / (across * across * across);
    const slope = -amplitude * lean * Math.sin(angle);
    plane.slopeX += slope * wave.x;
    plane.slopeZ += slope * wave.z;
  }
  return plane;
}

/** Place of a cell in the table. Cells beyond it share that of the nearest one inside. */
export function indexOf([q, r]: Steps): number {
  const inside = (value: number): number => Math.max(-RIDE_RINGS, Math.min(RIDE_RINGS, value));
  return (inside(q) + RIDE_RINGS) * RIDE_SIDE + inside(r) + RIDE_RINGS;
}

/** A raft as it rides: where it lies, and what stands to windward of it. */
export interface Rider {
  cell: number;
  x: number;
  z: number;
  /** Rows of rafts that broke the waves before they came here. */
  rows: number;
  /**
   * For something smaller than a raft, which holds back no waves: half its length across them, in
   * meters.
   */
  half?: number;
  /** Day on which it goes down, or infinity, and the way to its free side. */
  until: number;
  free: readonly [x: number, z: number];
  /** Share of the motion of a raft that it makes, for what is no raft and holds back no waves. */
  follows?: number;
}

/** Directions, against the wind, from which waves come, and how much each brings. */
const FROM = [
  { turn: 0, share: 0.34 },
  { turn: 0.45, share: 0.24 },
  { turn: -0.45, share: 0.24 },
  { turn: 0.95, share: 0.09 },
  { turn: -0.95, share: 0.09 },
] as const;
/** Waves close behind a town again over this distance, in meters (sea.md 4.2). */
const CLOSES_METERS = 300;
/** Share that one row lets through in the mean, by which the directions are added up. */
const USUAL_SHARE = 0.4;

/**
 * Rows of rafts that broke the waves on their way to a place, as one number between them. Beside a
 * town, waves come around its corner, so this grows and falls smoothly.
 */
export function rowsBefore(
  rafts: readonly Pick<RaftLife, 'x' | 'z'>[],
  x: number,
  z: number,
  /** Direction toward which the wind blows, as an angle around y. */
  wind: number,
): number {
  let kept = 0;
  for (const { turn, share } of FROM) {
    const [s, c] = [Math.sin(wind + turn), Math.cos(wind + turn)];
    let rows = 0;
    for (const raft of rafts) {
      const [dx, dz] = [x - raft.x, z - raft.z];
      const along = dx * s + dz * c;
      if (along <= -RAFT_HALF) continue;
      const aside = Math.abs(dx * c - dz * s);
      if (aside > PITCH) continue;
      // How much of this raft lies on the way, and how long ago the waves met it.
      const wide = Math.min(1, Math.max(0, (PITCH * 0.78 - aside) / (PITCH * 0.56)));
      const long = Math.min(1, (along + RAFT_HALF) / (2 * RAFT_HALF));
      const past = Math.max(0, along - RAFT_HALF);
      rows += wide * long * Math.exp(-((past / CLOSES_METERS) ** 2));
    }
    kept += share * USUAL_SHARE ** rows;
  }
  return Math.log(kept) / Math.log(USUAL_SHARE);
}

/** The way from a raft to the open water beside it, or outward if it lies among others. */
function freeSide(raft: RaftLife, others: readonly RaftLife[], front: number): [number, number] {
  const taken = new Set(others.map(({ cell }) => cell));
  let [x, z] = [0, 0];
  for (const cell of neighbors(raft.cell)) {
    if (taken.has(cell)) continue;
    const there = placeOfCell(placeOf(cell), front);
    x += there.x - raft.x;
    z += there.z - raft.z;
  }
  const length = Math.hypot(x, z);
  if (length > 1) return [x / length, z / length];
  const away = Math.hypot(raft.x, raft.z) || 1;
  return [raft.x / away, raft.z / away];
}

/** Who rides on a day. A raft that goes down still counts until it is gone. */
export function ridersOn(
  rafts: readonly RaftLife[],
  day: number,
  sinkingDays: number,
  front: number,
  wind: number,
): Rider[] {
  const afloat = rafts.filter(({ from, until }) => from <= day + 1 && day < until);
  const there = rafts.filter(({ from, until }) => from <= day + 60 && day < until + sinkingDays);
  return there.map((raft) => ({
    cell: raft.cell,
    x: raft.x,
    z: raft.z,
    rows: rowsBefore(
      afloat.filter((other) => other !== raft),
      raft.x,
      raft.z,
      wind,
    ),
    until: raft.until,
    free: freeSide(raft, afloat, front),
  }));
}

/** Fills the table of planes for the shaders. Without waves, only what goes down moves. */
export function ride(
  planes: Float32Array,
  riders: readonly Rider[],
  day: number,
  /** Radius of the planet in the picture. The sea bends away from the first raft. */
  radius: number,
  front: number,
  sea: { state: Pick<SeaState, 'swell'>; seconds: number } | null,
): void {
  planes.fill(0);
  for (const { cell, x, z, rows, half, until, free, follows = 1 } of riders) {
    const plane = sea
      ? planeOf(sea.state, x, z, sea.seconds, rows, half)
      : { height: 0, slopeX: 0, slopeZ: 0 };
    plane.height *= follows;
    plane.slopeX *= follows;
    plane.slopeZ *= follows;
    const { depth, lean } = sunkAt(until, day);
    const slopeX = plane.slopeX - x / radius - free[0] * Math.tan(lean);
    const slopeZ = plane.slopeZ - z / radius - free[1] * Math.tan(lean);
    // The ship does not lie in the middle of its cell, but the plane counts from there.
    const steps = placeOf(cell);
    const middle = placeOfCell(steps, front);
    const height = plane.height - depth + slopeX * (middle.x - x) + slopeZ * (middle.z - z);
    // Spray flies over what is no raft, so its place counts as open water.
    const isRaft = follows >= 1 && half === undefined;
    const arrives = (isRaft ? 1 : -1) * (1 + USUAL_SHARE ** rows);
    planes.set([height, slopeX, slopeZ, arrives], indexOf(steps) * 4);
  }
}

/** Where a place at rest is now. The same rule as `ridden` in `shaders/riding.ts`. */
export function riddenAt(
  planes: Float32Array,
  front: number,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  const steps = nearestCell(x, z, front);
  const at = indexOf(steps) * 4;
  const middle = placeOfCell(steps, front);
  const [height, slopeX, slopeZ] = [planes[at]!, planes[at + 1]!, planes[at + 2]!];
  return [
    x - slopeX * y,
    y + height + slopeX * (x - middle.x) + slopeZ * (z - middle.z),
    z - slopeZ * y,
  ];
}

/**
 * How far the rafts around a place are lifted, in meters. Between two of them it goes over from one to
 * the other, and to 0 beside the town, so whoever slides over them feels no step.
 */
export function liftAround(
  planes: Float32Array,
  front: number,
  { x, z }: { x: number; z: number },
): number {
  const [q, r] = nearestCell(x, z, front);
  let sum = 0;
  let weights = 0;
  for (const [dq, dr] of AROUND) {
    const steps: Steps = [q + dq, r + dr];
    const middle = placeOfCell(steps, front);
    const [aside, along] = [x - middle.x, z - middle.z];
    const weight = Math.max(0, 1 - Math.hypot(aside, along) / PITCH) ** 2;
    weights += weight;
    if (Math.max(...steps.map(Math.abs)) > RIDE_RINGS) continue;
    const at = indexOf(steps) * 4;
    // Where no raft lies, the table is empty.
    sum += weight * (planes[at]! + planes[at + 1]! * aside + planes[at + 2]! * along);
  }
  return sum / weights;
}

/** The cell that a place lies in. */
export function nearestCell(x: number, z: number, front: number): Steps {
  const [s, c] = [Math.sin(front), Math.cos(front)];
  const [right, ahead] = [(x * c - z * s) / PITCH, (x * s + z * c) / PITCH];
  const r = right / (Math.sqrt(3) / 2);
  const q = ahead - r / 2;
  const third = -q - r;
  let [a, b] = [Math.round(q), Math.round(r)];
  const e = Math.round(third);
  const [da, db, de] = [Math.abs(a - q), Math.abs(b - r), Math.abs(e - third)];
  if (da > db && da > de) a = -b - e;
  else if (db > de) b = -a - e;
  return [a, b];
}
