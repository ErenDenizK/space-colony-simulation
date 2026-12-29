import { type Matrix4, Vector3 } from 'three';

/**
 * Soft forms are described as a signed distance, and `mesher.ts` lays a net over them. Limbs then grow
 * into each other without a seam, and the exact slope of the form gives smooth light.
 */
export type Field = (x: number, y: number, z: number) => number;

/** Joins two forms with a fillet of about `k` meters. */
export function blendMin(a: number, b: number, k: number): number {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
export const blendMax = (a: number, b: number, k: number): number => -blendMin(-a, -b, k);

/** A smooth line through [position, value] pairs in rising order; level outside of them. */
export function curve(keys: readonly (readonly [number, number])[]): (at: number) => number {
  const last = keys.length - 1;
  const slopes = keys.map((_, i) => {
    if (i === 0 || i === last) return 0;
    const before = (keys[i]![1] - keys[i - 1]![1]) / (keys[i]![0] - keys[i - 1]![0]);
    const after = (keys[i + 1]![1] - keys[i]![1]) / (keys[i + 1]![0] - keys[i]![0]);
    // A harmonic mean never overshoots, so a waist stays a waist.
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  });
  return (at) => {
    if (at <= keys[0]![0]) return keys[0]![1];
    if (at >= keys[last]![0]) return keys[last]![1];
    let i = 0;
    while (at > keys[i + 1]![0]) i += 1;
    const [x0, y0] = keys[i]!;
    const [x1, y1] = keys[i + 1]!;
    const w = x1 - x0;
    const t = (at - x0) / w;
    const t2 = t * t;
    const t3 = t2 * t;
    return (
      y0 * (2 * t3 - 3 * t2 + 1) +
      slopes[i]! * w * (t3 - 2 * t2 + t) +
      y1 * (3 * t2 - 2 * t3) +
      slopes[i + 1]! * w * (t3 - t2)
    );
  };
}

/** Calls a function with a point expressed in the space of a rigid frame. */
export function inFrame(frame: Matrix4, field: Field): Field {
  const m = frame.clone().invert().elements;
  const [a, b, c, , d, e, f, , g, h, i, , j, k, l] = m as unknown as number[];
  return (x, y, z) =>
    field(
      a! * x + d! * y + g! * z + j!,
      b! * x + e! * y + h! * z + k!,
      c! * x + f! * y + i! * z + l!,
    );
}

export function capsule(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  radiusFrom: number,
  radiusTo = radiusFrom,
): Field {
  const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const square = dx * dx + dy * dy + dz * dz;
  return (x, y, z) => {
    const [px, py, pz] = [x - from[0], y - from[1], z - from[2]];
    const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / square));
    return (
      Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - radiusFrom - (radiusTo - radiusFrom) * t
    );
  };
}

/** Close to a true distance near the surface, which is all the mesher needs. */
export function ellipsoid(
  center: readonly [number, number, number],
  radii: readonly [number, number, number],
): Field {
  return (x, y, z) => {
    const [px, py, pz] = [x - center[0], y - center[1], z - center[2]];
    const k0 = Math.hypot(px / radii[0], py / radii[1], pz / radii[2]);
    const k1 = Math.hypot(px / radii[0] ** 2, py / radii[1] ** 2, pz / radii[2] ** 2);
    return k1 < 1e-6 ? -Math.min(...radii) : (k0 * (k0 - 1)) / k1;
  };
}

const EPSILON = 0.0012;

export function slopeAt(field: Field, p: Vector3, target = new Vector3()): Vector3 {
  const { x, y, z } = p;
  const e = EPSILON;
  return target
    .set(
      field(x + e, y, z) - field(x - e, y, z),
      field(x, y + e, z) - field(x, y - e, z),
      field(x, y, z + e) - field(x, y, z - e),
    )
    .multiplyScalar(0.5 / e);
}

/** The first point where a ray from inside a form leaves it. */
export function leave(field: Field, from: Vector3, direction: Vector3, limit = 0.45): Vector3 {
  const point = from.clone();
  const step = 0.006;
  let reached = 0;
  while (reached < limit) {
    point.copy(from).addScaledVector(direction, reached + step);
    if (field(point.x, point.y, point.z) > 0) break;
    reached += step;
  }
  let low = reached;
  let high = reached + step;
  for (let i = 0; i < 9; i += 1) {
    const middle = (low + high) / 2;
    point.copy(from).addScaledVector(direction, middle);
    if (field(point.x, point.y, point.z) > 0) high = middle;
    else low = middle;
  }
  return point;
}

/** Distance along a ray at which it leaves a form, between a place inside and a limit. */
export function reach(
  field: Field,
  from: Vector3,
  ray: Vector3,
  start: number,
  end: number,
): number {
  const inside = (r: number): number =>
    field(from.x + ray.x * r, from.y + ray.y * r, from.z + ray.z * r);
  let low = start;
  let high = start;
  for (;;) {
    const d = inside(high);
    if (d > 0) break;
    low = high;
    if (high >= end) return end;
    high = Math.min(end, high + Math.max(0.0025, -d * 0.7));
  }
  for (let i = 0; i < 11; i += 1) {
    const middle = (low + high) / 2;
    if (inside(middle) > 0) high = middle;
    else low = middle;
  }
  return high;
}

export interface Crease {
  from: readonly [number, number, number];
  to: readonly [number, number, number];
  depth: number;
  width: number;
}

/**
 * How far cloth is drawn in along a few chosen folds. A fold starts deep where the cloth is caught
 * and runs out; what it takes from the middle stands up on both sides.
 */
export function creases(list: readonly Crease[]): Field {
  return (x, y, z) => {
    let sum = 0;
    for (const { from, to, depth, width } of list) {
      const [dx, dy, dz] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
      const [px, py, pz] = [x - from[0], y - from[1], z - from[2]];
      const t = Math.min(
        1,
        Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)),
      );
      // The line is drawn on a flat pattern, so the height above it counts less.
      const away = Math.hypot(px - dx * t, py - dy * t, 0.4 * (pz - dz * t)) / width;
      if (away > 4) continue;
      const beside = Math.exp(-(((away - 1.9) / 0.8) ** 2));
      // Two folds that start at one place must not dig a pit there.
      const rise = Math.min(1, t * 3.5);
      const run = (1 - t * t) * rise * rise * (3 - 2 * rise);
      sum += depth * run * (Math.exp(-away * away) - 0.5 * beside);
    }
    return sum;
  };
}

/** 1 in a deep crease, 0 on an open face. Light does not find its way between two fingers. */
export function closeness(form: Field, p: Vector3, n: Vector3, height = 0.011): number {
  const free = form(p.x + n.x * height, p.y + n.y * height, p.z + n.z * height) / height;
  return Math.min(1, Math.max(0, 1 - free));
}
