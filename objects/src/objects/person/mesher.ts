import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { type Field, slopeAt } from './sculpt';

type Face = [number, number, number];

export interface CastOptions {
  /** Edge of the grid in meters. Creases narrower than this are lost. */
  cell: number;
  /** The skin is thinned to about this many triangles, first where it is flat. */
  triangles: number;
  /** Drops faces that nothing can see. */
  keep?: (middle: Vector3) => boolean;
}

/**
 * Casts a form as one closed skin. Nets laid ring by ring need seams at a shoulder or between two
 * fingers, and seams tear; a skin read from a grid has none, whatever grows into what.
 */
export function cast(
  field: Field,
  low: Vector3,
  high: Vector3,
  options: CastOptions,
): BufferGeometry {
  const { cell, triangles, keep } = options;
  const { points, faces } = surfaceNet(field, low, high, cell);
  for (const point of points) settle(field, point, cell);
  const seen = keep ? faces.filter((face) => keep(middleOf(points, face))) : faces;
  const kept = thin(points, seen, triangles, cell * 3.2);

  const order = new Map<number, number>();
  for (const face of kept) for (const v of face) if (!order.has(v)) order.set(v, order.size);
  const position = new Float32Array(order.size * 3);
  const normal = new Float32Array(order.size * 3);
  const slope = new Vector3();
  for (const [v, i] of order) {
    settle(field, points[v]!, cell);
    points[v]!.toArray(position, i * 3);
    slopeAt(field, points[v]!, slope)
      .normalize()
      .toArray(normal, i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setIndex(kept.flatMap((face) => face.map((v) => order.get(v)!)));
  return geometry;
}

const middleOf = (points: Vector3[], [a, b, c]: Face): Vector3 =>
  points[a]!.clone().add(points[b]!).add(points[c]!).divideScalar(3);

const slope = new Vector3();
/** Brings a point that is close to a form exactly onto it. */
function settle(field: Field, point: Vector3, limit: number): void {
  for (let i = 0; i < 2; i += 1) {
    const d = field(point.x, point.y, point.z);
    if (Math.abs(d) < 2e-5) return;
    slopeAt(field, point, slope);
    const steep = Math.max(0.25, slope.lengthSq());
    point.addScaledVector(slope, -Math.max(-limit, Math.min(limit, d)) / steep);
  }
}

const EDGES = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((a) =>
  [1, 2, 4].filter((bit) => !(a & bit)).map((bit) => [a, a | bit] as const),
);

function surfaceNet(field: Field, low: Vector3, high: Vector3, cell: number) {
  const count = (from: number, to: number): number => Math.ceil((to - from) / cell) + 2;
  const [nx, ny, nz] = [count(low.x, high.x), count(low.y, high.y), count(low.z, high.z)];
  const values = new Float32Array(nx * ny * nz);
  const indexOf = (x: number, y: number, z: number): number => x + nx * (y + ny * z);
  const valueAt = (x: number, y: number, z: number): number =>
    field(low.x + x * cell, low.y + y * cell, low.z + z * cell);
  // Most of the grid is air. A whole block is skipped when its middle is far from the skin; the
  // forms are not exact distances, so the margin is generous.
  const block = 4;
  for (let z = 0; z < nz; z += block)
    for (let y = 0; y < ny; y += block)
      for (let x = 0; x < nx; x += block) {
        const far = valueAt(x + 1.5, y + 1.5, z + 1.5);
        const skip = Math.abs(far) > cell * 5.4;
        for (let k = z; k < Math.min(nz, z + block); k += 1)
          for (let j = y; j < Math.min(ny, y + block); j += 1)
            for (let i = x; i < Math.min(nx, x + block); i += 1)
              values[indexOf(i, j, k)] = skip ? far : valueAt(i, j, k);
      }

  const points: Vector3[] = [];
  const cells = new Int32Array(values.length).fill(-1);
  const corner = new Float32Array(8);
  for (let z = 0; z + 1 < nz; z += 1)
    for (let y = 0; y + 1 < ny; y += 1)
      for (let x = 0; x + 1 < nx; x += 1) {
        let inside = 0;
        for (let c = 0; c < 8; c += 1) {
          corner[c] = values[indexOf(x + (c & 1), y + ((c >> 1) & 1), z + (c >> 2))]!;
          if (corner[c]! < 0) inside += 1;
        }
        if (inside === 0 || inside === 8) continue;
        const sum = new Vector3();
        let crossings = 0;
        for (const [a, b] of EDGES) {
          const [da, db] = [corner[a]!, corner[b]!];
          if (da < 0 === db < 0) continue;
          const t = da / (da - db);
          sum.x += (a & 1) + ((b & 1) - (a & 1)) * t;
          sum.y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sum.z += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
          crossings += 1;
        }
        sum.divideScalar(crossings);
        cells[indexOf(x, y, z)] = points.length;
        points.push(
          new Vector3(
            low.x + (x + sum.x) * cell,
            low.y + (y + sum.y) * cell,
            low.z + (z + sum.z) * cell,
          ),
        );
      }

  const faces: Face[] = [];
  const steps = [1, nx, nx * ny] as const;
  for (let z = 1; z + 1 < nz; z += 1)
    for (let y = 1; y + 1 < ny; y += 1)
      for (let x = 1; x + 1 < nx; x += 1) {
        const at = indexOf(x, y, z);
        for (let axis = 0; axis < 3; axis += 1) {
          const [from, to] = [values[at]! < 0, values[at + steps[axis]!]! < 0];
          if (from === to) continue;
          const [u, v] = [steps[(axis + 1) % 3]!, steps[(axis + 2) % 3]!];
          const quad = [cells[at - u - v]!, cells[at - v]!, cells[at]!, cells[at - u]!];
          if (quad.some((i) => i < 0)) continue;
          if (!from) quad.reverse();
          const [a, b, c, d] = quad as [number, number, number, number];
          const across = points[a]!.distanceToSquared(points[c]!);
          if (across <= points[b]!.distanceToSquared(points[d]!)) faces.push([a, b, c], [a, c, d]);
          else faces.push([a, b, d], [b, c, d]);
        }
      }
  return { points, faces };
}

/**
 * Edge collapse with error quadrics, in passes. Long calm faces lose triangles, folds keep them.
 * The open rims lie under rings, but they stay in place all the same.
 */
function thin(points: Vector3[], input: Face[], target: number, longest: number): Face[] {
  let faces = input;
  const quadrics = new Float64Array(points.length * 10);
  const [ab, ac, n] = [new Vector3(), new Vector3(), new Vector3()];
  const normalOf = (a: Vector3, b: Vector3, c: Vector3, into: Vector3): number => {
    into.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    const size = into.length();
    into.divideScalar(size || 1);
    return size;
  };
  for (const [a, b, c] of faces) {
    normalOf(points[a]!, points[b]!, points[c]!, n);
    const d = -n.dot(points[a]!);
    const plane = [n.x, n.y, n.z, d];
    for (const v of [a, b, c]) {
      let k = v * 10;
      for (let i = 0; i < 4; i += 1)
        for (let j = i; j < 4; j += 1) quadrics[k++]! += plane[i]! * plane[j]!;
    }
  }
  const error = (a: number, b: number, x: number, y: number, z: number): number => {
    const [i, j] = [a * 10, b * 10];
    const q = (k: number): number => quadrics[i + k]! + quadrics[j + k]!;
    return (
      q(0) * x * x +
      2 * (q(1) * x * y + q(2) * x * z + q(3) * x) +
      q(4) * y * y +
      2 * (q(5) * y * z + q(6) * y) +
      q(7) * z * z +
      2 * q(8) * z +
      q(9)
    );
  };
  const [before, after] = [new Vector3(), new Vector3()];
  for (let pass = 0; pass < 24 && faces.length > target; pass += 1) {
    const around: number[][] = Array.from({ length: points.length }, () => []);
    faces.forEach((face, f) => face.forEach((v) => around[v]!.push(f)));
    const neighbors = (v: number): Set<number> => {
      const ring = new Set<number>();
      for (const f of around[v]!) for (const w of faces[f]!) if (w !== v) ring.add(w);
      return ring;
    };
    // Plain numbers instead of objects: there are tens of thousands of edges in every pass.
    const ends = new Int32Array(faces.length * 6);
    const costs = new Float64Array(faces.length * 3);
    const shares = new Float32Array(faces.length * 3);
    let found = 0;
    for (const face of faces)
      for (let side = 0; side < 3; side += 1) {
        const a = face[side]!;
        const b = face[side === 2 ? 0 : side + 1]!;
        if (a > b) continue;
        const [p, q] = [points[a]!, points[b]!];
        const length = p.distanceTo(q);
        if (length > longest) continue;
        let best = Infinity;
        for (const share of [0.5, 0, 1]) {
          const cost = error(
            a,
            b,
            p.x + (q.x - p.x) * share,
            p.y + (q.y - p.y) * share,
            p.z + (q.z - p.z) * share,
          );
          if (cost >= best) continue;
          best = cost;
          shares[found] = share;
        }
        ends[found * 2] = a;
        ends[found * 2 + 1] = b;
        costs[found] = best + 7e-5 * length * length;
        found += 1;
      }
    const order = Uint32Array.from({ length: found }, (_, i) => i);
    order.sort((x, y) => costs[x]! - costs[y]!);
    // Only the cheaper part of a pass, so that no place is thinned before its turn.
    const limit = Math.ceil(found * 0.4);
    const touched = new Uint8Array(points.length);
    const gone = new Set<number>();
    let left = faces.length;
    for (let rank = 0; rank < limit && left > target; rank += 1) {
      const edge = order[rank]!;
      const [a, b] = [ends[edge * 2]!, ends[edge * 2 + 1]!];
      if (touched[a] || touched[b]) continue;
      const [na, nb] = [neighbors(a), neighbors(b)];
      // As many neighbors as faces means a closed ring; a rim has one more.
      if (na.size !== around[a]!.length || nb.size !== around[b]!.length) continue;
      if ([...na].filter((v) => nb.has(v)).length !== 2) continue;
      const to = points[a]!.clone().lerp(points[b]!, shares[edge]!);
      const turns = (v: number, other: number): boolean =>
        around[v]!.some((f) => {
          const face = faces[f]!;
          if (face.includes(other)) return false;
          const old = face.map((w) => points[w]!) as [Vector3, Vector3, Vector3];
          const now = face.map((w) => (w === v ? to : points[w]!)) as typeof old;
          normalOf(...old, before);
          return normalOf(...now, after) < 1e-9 || before.dot(after) < 0.7;
        });
      if (turns(a, b) || turns(b, a)) continue;
      points[a]!.copy(to);
      for (let i = 0; i < 10; i += 1) quadrics[a * 10 + i]! += quadrics[b * 10 + i]!;
      for (const f of around[b]!) {
        const face = faces[f]!;
        if (face.includes(a)) gone.add(f);
        else face[face.indexOf(b)] = a;
      }
      left -= 2;
      for (const v of [a, b, ...na, ...nb]) touched[v] = 1;
    }
    if (gone.size === 0) break;
    faces = faces.filter((_, f) => !gone.has(f));
  }
  return faces;
}
