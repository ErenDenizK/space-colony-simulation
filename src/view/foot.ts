/**
 * The foot of a thing: the walls that stop the wind, measured from its mesh.
 *
 * Its whole size would count ropes, porches, and masts as well. A wall is what stands between the
 * knees and the shoulders of a person, with all that it encloses. So whoever designs an object does
 * not have to describe its foot, and the ground changes with the design.
 */

import { lerp } from '../core/math.ts';
import { FINISH, type ObjectMesh, type ObjectModel } from './objects/model.ts';

/** A box around the walls of a thing, in its own space, in meters. */
export interface Foot {
  /** From its left to its right end, and from its back to its front. */
  across: readonly [number, number];
  along: readonly [number, number];
  /** Radius of its corners, as a share of half its shorter side: 0 is a box, and 1 a round tower. */
  round: number;
  /** How high it holds against the wind. Less than it stands, where wind passes through or below. */
  height: number;
}

const CELL = 0.3;
const KNEES = 0.55;
const SHOULDERS = 1.3;
/** A row of cells belongs to the box if it holds this share of what the fullest rows hold. */
const FULL = 0.45;
/** Share of the wind that a floor on posts still stops. The rest blows sand through below it. */
const RAISED = 0.4;
/** A tower throws no longer a drift than a cube as wide. See `docs/model.md`. */
const SLENDER = 0.9;

const known = new WeakMap<ObjectModel, Foot | null>();

/**
 * Returns the foot of a thing, null if nothing of it stops the wind near the ground, or undefined
 * as long as no mesh has arrived.
 */
export function footOf(model: ObjectModel): Foot | null | undefined {
  if (known.has(model)) return known.get(model);
  const level = model.levels.findLast(({ error }) => error <= 0.06) ?? model.levels[0];
  if (level && !level.mesh) level.request();
  const mesh = level?.mesh;
  if (!mesh) return undefined;
  const foot = measure(model, mesh);
  known.set(model, foot);
  return foot;
}

/** A guess from the size of a thing, until its mesh is there. */
export const guessedFoot = ({ width, depth, height }: ObjectModel): Foot => ({
  across: [-0.38 * width, 0.38 * width],
  along: [-0.33 * depth, 0.33 * depth],
  round: 0,
  height: Math.min(0.6 * height, 4),
});

/** A wall that ends no farther out than this has no low end of its own, in meters. */
const RUNS_OUT = 0.5;
/** Place of a point to the right of a thing and ahead of it, in its own space, in meters. */
type Place = readonly [right: number, ahead: number];
const knownEnds = new WeakMap<ObjectModel, readonly Place[]>();

/**
 * Where walls of earth run out below the knees, at the left and at the right. Such an end is too
 * low to belong to the foot, and without anything around it, it would lie on the ground like a blade.
 */
export function wallEndsOf(model: ObjectModel): readonly Place[] {
  const before = knownEnds.get(model);
  if (before) return before;
  const foot = footOf(model);
  const mesh = (model.levels.findLast(({ error }) => error <= 0.06) ?? model.levels[0])?.mesh;
  if (!foot || !mesh) return [];
  const { across, along } = foot;
  const at = mesh.geometry.getAttribute('position').array;
  const paint = mesh.geometry.getAttribute('paint').array;
  let left = -1;
  let right = -1;
  for (let i = 0; i < at.length / 3; i += 1) {
    if (paint[i * 4 + 3] !== FINISH.earth || at[i * 3 + 1]! > KNEES) continue;
    if (left < 0 || at[i * 3]! < at[left * 3]!) left = i;
    if (right < 0 || at[i * 3]! > at[right * 3]!) right = i;
  }
  const ends = (left < 0 ? [] : [left, right])
    .map((i): Place => [at[i * 3]!, at[i * 3 + 2]!])
    .filter(
      ([x, z]) => Math.max(across[0] - x, x - across[1], along[0] - z, z - along[1]) > RUNS_OUT,
    );
  knownEnds.set(model, ends);
  return ends;
}

function measure(model: ObjectModel, { geometry }: ObjectMesh): Foot | null {
  const nx = Math.ceil(model.width / CELL) + 4;
  const nz = Math.ceil(model.depth / CELL) + 4;
  const wall = new Uint8Array(nx * nz);
  const low = new Uint8Array(nx * nz);
  const top = new Float32Array(nx * nz);
  const at = geometry.getAttribute('position').array;
  const index = geometry.getIndex()!.array;
  // Clear walls stop the wind as well, so films count like everything else.
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const length = (p: number, q: number): number =>
      Math.hypot(at[p]! - at[q]!, at[p + 1]! - at[q + 1]!, at[p + 2]! - at[q + 2]!);
    const steps = Math.min(
      120,
      Math.ceil(Math.max(length(a, b), length(a, c), length(b, c)) / 0.2),
    );
    for (let u = 0; u <= steps; u += 1)
      for (let v = 0; v <= steps - u; v += 1) {
        const [p, q] = [u / Math.max(steps, 1), v / Math.max(steps, 1)];
        const r = 1 - p - q;
        const y = at[a + 1]! * r + at[b + 1]! * p + at[c + 1]! * q;
        const cx = Math.floor((at[a]! * r + at[b]! * p + at[c]! * q) / CELL + nx / 2);
        const cz = Math.floor((at[a + 2]! * r + at[b + 2]! * p + at[c + 2]! * q) / CELL + nz / 2);
        if (cx < 0 || cz < 0 || cx >= nx || cz >= nz) continue;
        const cell = cz * nx + cx;
        top[cell] = Math.max(top[cell]!, y);
        if (y > KNEES && y < SHOULDERS) wall[cell] = 1;
        if (y > 0 && y <= KNEES) low[cell] = 1;
      }
  }
  const inside = enclosed(wall, nx, nz);
  const columns = new Float64Array(nx);
  const rows = new Float64Array(nz);
  let cells = 0;
  let tops = 0;
  inside.forEach((is, i) => {
    if (!is) return;
    columns[i % nx]! += 1;
    rows[Math.floor(i / nx)]! += 1;
    cells += 1;
    tops += top[i]!;
  });
  if (cells * CELL * CELL < 0.5) return null;
  const across = fullSpan(columns);
  const along = fullSpan(rows);
  // Between legs, the wind runs through.
  const closedIn = (cells: Uint8Array): number =>
    (closedShare(cells, nx, nx, across) + closedShare(cells, nx, nz, along)) / 2;
  const closed = closedIn(wall) * lerp(RAISED, 1, closedIn(low));
  const wide = Math.sqrt((across[1] - across[0]) * (along[1] - along[0]));
  return {
    ...{ across, along, round: roundness(inside, nx, across, along) },
    height: Math.min(tops / cells, SLENDER * wide) * closed,
  };
}

/** How round the corners of a box have to be, so that it covers what is inside and little else. */
function roundness(
  inside: Uint8Array,
  nx: number,
  across: readonly [number, number],
  along: readonly [number, number],
): number {
  const nz = inside.length / nx;
  const cellOf = (at: number, count: number): number => Math.round(at / CELL + count / 2);
  const [x0, x1] = [cellOf(across[0], nx), cellOf(across[1], nx)];
  const [z0, z1] = [cellOf(along[0], nz), cellOf(along[1], nz)];
  const half = Math.min(x1 - x0, z1 - z0) / 2;
  let best = 0;
  let least = Infinity;
  for (let round = 0; round <= 1; round += 0.125) {
    const radius = round * half;
    let wrong = 0;
    for (let z = z0; z < z1; z += 1)
      for (let x = x0; x < x1; x += 1) {
        // How far a cell reaches into the square of its corner.
        const right = Math.max(0, radius - Math.min(x + 0.5 - x0, x1 - x - 0.5));
        const ahead = Math.max(0, radius - Math.min(z + 0.5 - z0, z1 - z - 0.5));
        const covers = Math.hypot(right, ahead) <= radius;
        if (covers !== (inside[z * nx + x] === 1)) wrong += 1;
      }
    if (wrong >= least) continue;
    least = wrong;
    best = round;
  }
  return best;
}

/** Share of the lines through a box that meet a wall. They run along z for columns, else along x. */
function closedShare(
  wall: Uint8Array,
  nx: number,
  count: number,
  [from, to]: readonly [number, number],
): number {
  const isColumns = count === nx;
  const other = wall.length / count;
  const first = Math.round(from / CELL + count / 2);
  const last = Math.round(to / CELL + count / 2);
  let met = 0;
  for (let i = first; i < last; i += 1)
    for (let k = 0; k < other; k += 1)
      if (wall[isColumns ? k * nx + i : i * nx + k]) {
        met += 1;
        break;
      }
  return met / Math.max(1, last - first);
}

/** From the first to the last of the rows that are full enough, in meters from the middle. */
function fullSpan(counts: Float64Array): [number, number] {
  // The few fullest rows may hold a handrail as well.
  const most = [...counts].sort((a, b) => b - a)[Math.min(4, counts.length - 1)]!;
  const full = [...counts.keys()].filter((i) => counts[i]! >= Math.max(1, FULL * most));
  const from = (i: number): number => (i - counts.length / 2) * CELL;
  return [from(full[0]!), from(full.at(-1)! + 1)];
}

/** Marks the walls and what has walls on at least three sides, since a door may stand open. */
function enclosed(wall: Uint8Array, nx: number, nz: number): Uint8Array {
  const sides = new Uint8Array(wall.length);
  const sweep = (start: number, step: number, count: number): void => {
    let behind = 0;
    for (let k = 0, i = start; k < count; k += 1, i += step) {
      if (wall[i]) behind = 1;
      sides[i]! += behind;
    }
  };
  for (let z = 0; z < nz; z += 1) {
    sweep(z * nx, 1, nx);
    sweep(z * nx + nx - 1, -1, nx);
  }
  for (let x = 0; x < nx; x += 1) {
    sweep(x, nx, nz);
    sweep((nz - 1) * nx + x, -nx, nz);
  }
  return wall.map((is, i) => (is || sides[i]! >= 3 ? 1 : 0));
}
