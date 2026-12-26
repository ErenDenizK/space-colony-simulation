/**
 * Finds ropes, rails, and thin rods, and draws them anew from their middle line.
 *
 * A rope of one centimeter is thinner than a pixel from 15 meters on. Drawn as
 * a mesh it would break into dashes, so the picture has its own way to draw
 * bars. For that it has to know which corners belong to one, and how thick it is.
 */

import { Vector3, type Matrix4 } from 'three';
import { posed } from './joints.ts';
import { AT, STRIDE, type RawMesh } from './raw.ts';

export interface Bar {
  /** Middle line. */
  points: Vector3[];
  radius: number;
  /** The numbers of one corner, for color and finish. */
  sample: Float32Array;
  /** On a skin: the numbers of one corner at each point, which know the bones there. */
  carriers?: ReadonlyMap<Vector3, Float32Array>;
}

const THICKEST_METERS = 0.07;
const SHORTEST_METERS = 0.7;
const SLIMMEST = 26;

const keyOf = ({ corners }: RawMesh, corner: number): string =>
  [0, 1, 2].map((axis) => Math.round(corners[corner * STRIDE + axis]! * 5000)).join();

/** Joins corners that share a place, so that parts can be told from each other. */
function partsOf(mesh: RawMesh): Int32Array {
  const count = mesh.corners.length / STRIDE;
  const owner = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i: number): number => {
    let at = i;
    while (owner[at] !== at) {
      owner[at] = owner[owner[at]!]!;
      at = owner[at]!;
    }
    return at;
  };
  const places = new Map<string, number>();
  for (let i = 0; i < count; i += 1) {
    const key = keyOf(mesh, i);
    const same = places.get(key);
    if (same === undefined) places.set(key, i);
    else owner[find(i)] = find(same);
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = find(mesh.indices[i]!);
    owner[find(mesh.indices[i + 1]!)] = a;
    owner[find(mesh.indices[i + 2]!)] = a;
  }
  return owner.map((_, i) => find(i));
}

/** Triangles that close the open ends of a part, as three corners each. Most ropes have such ends. */
function lidsOf(mesh: RawMesh, triangles: readonly number[]): [number, number, number][] {
  const edges = new Map<string, readonly [from: string, to: string, corner: number]>();
  for (const t of triangles) {
    const three = [0, 1, 2].map((k) => mesh.indices[t + k]!);
    const keys = three.map((corner) => keyOf(mesh, corner));
    for (let k = 0; k < 3; k += 1) {
      const [from, to] = [keys[k]!, keys[(k + 1) % 3]!];
      // An edge between two triangles is walked once in each direction.
      if (!edges.delete(`${to}|${from}`)) edges.set(`${from}|${to}`, [from, to, three[k]!]);
    }
  }
  const after = new Map([...edges.values()].map(([from, to, corner]) => [from, { to, corner }]));
  const lids: [number, number, number][] = [];
  for (const start of after.keys()) {
    const loop: number[] = [];
    for (let at = start, step = after.get(at); step; at = step.to, step = after.get(at)) {
      loop.push(step.corner);
      after.delete(at);
    }
    for (let i = 2; i < loop.length; i += 1) lids.push([loop[0]!, loop[i]!, loop[i - 1]!]);
  }
  return lids;
}

/**
 * Which way each corner of a part faces, with every triangle counted by its angle there. three.js
 * counts them by their area. In a long quad, one corner has two triangles and its neighbor has one,
 * so there the normals of a rope stand askew.
 */
function facings(mesh: RawMesh, triangles: readonly number[]): Map<number, Vector3> {
  const sums = new Map<number, Vector3>();
  for (const t of triangles) {
    const three = [0, 1, 2].map((k) => mesh.indices[t + k]!);
    const places = three.map((corner) => new Vector3().fromArray(mesh.corners, corner * STRIDE + AT.place));
    three.forEach((corner, k) => {
      const one = places[(k + 1) % 3]!.clone().sub(places[k]!);
      const other = places[(k + 2) % 3]!.clone().sub(places[k]!);
      const angle = one.angleTo(other);
      const sum = sums.get(corner) ?? new Vector3();
      sums.set(corner, sum.addScaledVector(one.cross(other).normalize(), angle));
    });
  }
  for (const sum of sums.values()) sum.normalize();
  return sums;
}

/**
 * Reads a part as a tube, or returns null if it is none. A tube of few flat sides holds less than a
 * round one of the same radius, so it is tried as round first, and then with five, four, and three.
 */
export function readBar(mesh: RawMesh, triangles: readonly number[]): Bar | null {
  const lids = lidsOf(mesh, triangles);
  const own = facings(mesh, triangles);
  for (const facing of [null, own])
    for (const sides of [Infinity, 5, 4, 3]) {
      const bar = readTube(mesh, triangles, lids, sides, facing);
      if (bar) return bar;
    }
  return null;
}

function readTube(
  mesh: RawMesh,
  triangles: readonly number[],
  lids: readonly (readonly number[])[],
  sides: number,
  /** Which way corners face, if not the way that the mesh says. */
  facing: ReadonlyMap<number, Vector3> | null,
): Bar | null {
  const { corners, indices } = mesh;
  const at = (corner: number, offset: number): Vector3 =>
    new Vector3().fromArray(corners, corner * STRIDE + offset);
  let area = 0;
  let volume = 0;
  const origin = at(indices[triangles[0]!]!, AT.place);
  for (const t of triangles) {
    const [a, b, c] = [0, 1, 2].map((k) => at(indices[t + k]!, AT.place).sub(origin)) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    volume += a.dot(b.clone().cross(c)) / 6;
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  for (const lid of lids) {
    const [a, b, c] = lid.map((corner) => at(corner, AT.place).sub(origin)) as [Vector3, Vector3, Vector3];
    volume += a.dot(b.cross(c)) / 6;
  }
  // For a long round tube, the area is 2 pi r l, and the volume is pi r^2 l. With flat sides, twice
  // the volume over the area is the way from the middle to a side, and not to a corner.
  const isRound = sides === Infinity;
  const half = isRound ? 0 : Math.PI / sides;
  const radius = (2 * Math.abs(volume)) / area / Math.cos(half);
  const length = area / ((isRound ? 2 * Math.PI : 2 * sides * Math.sin(half)) * radius);
  if (!(radius > 0.0005 && radius < THICKEST_METERS)) return null;
  if (length < SHORTEST_METERS || length < SLIMMEST * radius) return null;
  // Along the normals, all corners of a tube meet on its middle line, and its sides shrink to nothing.
  const used = [...new Set(triangles.flatMap((t) => [0, 1, 2].map((k) => indices[t + k]!)))];
  const middle = new Map(
    used.map((i) => [i, at(i, AT.place).addScaledVector(facing?.get(i) ?? at(i, AT.facing), -radius)] as const),
  );
  let left = 0;
  for (const t of triangles) {
    const [a, b, c] = [0, 1, 2].map((k) => middle.get(indices[t + k]!)!) as [Vector3, Vector3, Vector3];
    left += b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
  }
  if (left > area * 0.2) return null;
  // Points in order along the line between the two ends. A rope that turns back is no bar.
  const points = [...middle.values()];
  const farthest = (from: Vector3): Vector3 =>
    points.reduce((best, p) => (p.distanceToSquared(from) > best.distanceToSquared(from) ? p : best));
  const start = farthest(points[0]!);
  const end = farthest(start);
  const along = end.clone().sub(start).normalize();
  const sorted = points
    .map((p) => ({ p, t: p.clone().sub(start).dot(along) }))
    .sort((a, b) => a.t - b.t);
  const cornerAt = new Map([...middle].map(([corner, p]) => [p, corner] as const));
  const line: { p: Vector3; t: number; n: number; corner: number }[] = [];
  for (const { p, t } of sorted) {
    const last = line[line.length - 1];
    if (last && t - last.t < Math.max(radius, length / 90)) {
      last.n += 1;
      last.p.lerp(p, 1 / last.n);
      last.t += (t - last.t) / last.n;
    } else line.push({ p: p.clone(), t, n: 1, corner: cornerAt.get(p)! });
  }
  if (line.length < 2) return null;
  const run = line.slice(1).reduce((sum, { p }, i) => sum + p.distanceTo(line[i]!.p), 0);
  if (Math.abs(run - length) > length * 0.12 + 2 * radius) return null;
  const sample = corners.slice(used[0]! * STRIDE, (used[0]! + 1) * STRIDE);
  const bar = { points: line.map(({ p }) => p), radius, sample };
  if (sample[AT.skin] === 0) return bar;
  const numbersOf = (corner: number): Float32Array =>
    corners.slice(corner * STRIDE, (corner + 1) * STRIDE);
  return { ...bar, carriers: new Map(line.map(({ p, corner }) => [p, numbersOf(corner)])) };
}

/** Takes the bars out of a mesh. */
export function takeBars(mesh: RawMesh): { rest: RawMesh; bars: Bar[] } {
  const part = partsOf(mesh);
  const parts = new Map<number, number[]>();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const id = part[mesh.indices[t]!]!;
    const list = parts.get(id);
    if (list) list.push(t);
    else parts.set(id, [t]);
  }
  const bars: Bar[] = [];
  const kept: number[] = [];
  for (const triangles of parts.values()) {
    const bar = triangles.length < 4000 ? readBar(mesh, triangles) : null;
    if (bar) bars.push(bar);
    else for (const t of triangles) kept.push(t);
  }
  kept.sort((a, b) => a - b);
  return {
    rest: {
      corners: mesh.corners,
      indices: Uint32Array.from(kept.flatMap((t) => [...mesh.indices.subarray(t, t + 3)])),
    },
    bars,
  };
}

/** Leaves out the points that lie within `error` of the line between their neighbors. */
function straightened(points: readonly Vector3[], error: number): Vector3[] {
  if (points.length <= 2) return [...points];
  const [a, b] = [points[0]!, points[points.length - 1]!];
  const along = b.clone().sub(a);
  const length2 = along.lengthSq() || 1;
  let worst = 0;
  let index = 0;
  points.forEach((p, i) => {
    const t = Math.min(1, Math.max(0, p.clone().sub(a).dot(along) / length2));
    const off = p.distanceTo(a.clone().addScaledVector(along, t));
    if (off > worst) {
      worst = off;
      index = i;
    }
  });
  if (worst <= error) return [a, b];
  return [
    ...straightened(points.slice(0, index + 1), error).slice(0, -1),
    ...straightened(points.slice(index), error),
  ];
}

/** Where the points of a bar are when its skin is bent. */
function bentPoints({ points, carriers }: Bar, matrices: readonly Matrix4[]): Vector3[] {
  const corners = new Float32Array(points.length * STRIDE);
  points.forEach((p, i) => {
    corners.set(carriers!.get(p)!, i * STRIDE);
    p.toArray(corners, i * STRIDE);
  });
  const there = posed({ corners, indices: new Uint32Array(0) }, matrices).corners;
  return points.map((_, i) => new Vector3().fromArray(there, i * STRIDE));
}

/**
 * Draws bars as tubes with `sides` flat sides, straightened by at most `error` meters. Bars on a
 * skin also stay that true in `poses`.
 */
export function drawBars(
  bars: readonly Bar[],
  sides: number,
  error: number,
  poses: readonly (readonly Matrix4[])[] = [],
): RawMesh {
  const corners: number[] = [];
  const indices: number[] = [];
  for (const bar of bars) {
    const { points, radius, carriers } = bar;
    const kept = new Set(straightened(points, error));
    if (carriers)
      for (const matrices of poses) {
        const there = bentPoints(bar, matrices);
        const needed = new Set(straightened(there, error));
        there.forEach((p, i) => needed.has(p) && kept.add(points[i]!));
      }
    const line = points.filter((p) => kept.has(p));
    let side = new Vector3(0.31, 0.2, 0.93);
    const rings = line.map((p, i) => {
      const along = (line[i + 1] ?? p).clone().sub(line[i - 1] ?? p).normalize();
      // Carried along the line, so that the tube does not twist.
      side = side.clone().addScaledVector(along, -side.dot(along));
      if (side.lengthSq() < 1e-4) side.set(along.z, 0, -along.x);
      if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
      side.normalize();
      const other = along.clone().cross(side);
      return Array.from({ length: sides }, (_, k) => {
        const angle = (k / sides) * Math.PI * 2;
        const n = side.clone().multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
        const corner = (carriers?.get(p) ?? bar.sample).slice();
        p.clone().addScaledVector(n, radius).toArray(corner, AT.place);
        n.toArray(corner, AT.facing);
        corner[AT.bar] = radius;
        corners.push(...corner);
        return corners.length / STRIDE - 1;
      });
    });
    for (let i = 1; i < rings.length; i += 1)
      for (let k = 0; k < sides; k += 1) {
        const next = (k + 1) % sides;
        const [a, b, c, d] = [rings[i - 1]![k]!, rings[i - 1]![next]!, rings[i]![k]!, rings[i]![next]!];
        indices.push(a, b, d, a, d, c);
      }
    for (let k = 2; k < sides; k += 1) {
      const last = rings[rings.length - 1]!;
      indices.push(rings[0]![0]!, rings[0]![k]!, rings[0]![k - 1]!, last[0]!, last[k - 1]!, last[k]!);
    }
  }
  return { corners: Float32Array.from(corners), indices: Uint32Array.from(indices) };
}
