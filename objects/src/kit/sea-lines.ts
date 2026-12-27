/** Lines that ropes take, by their weight and by what they lie on. `sea.ts` draws them. */
import { Vector3 } from 'three';
import { lerp } from './shapes';

export const lengthOf = (path: readonly Vector3[]): number =>
  path.slice(1).reduce((sum, point, i) => sum + point.distanceTo(path[i]!), 0);

/** Direction of travel at each point. */
export const tangents = (path: readonly Vector3[]): Vector3[] =>
  path.map((point, i) =>
    (path[i + 1] ?? point)
      .clone()
      .sub(path[i - 1] ?? point)
      .normalize(),
  );

/** The same line with points at equal distances of about `step`. */
export function resampled(path: readonly Vector3[], step: number): Vector3[] {
  const length = lengthOf(path);
  const count = Math.max(1, Math.round(length / step));
  const out: Vector3[] = [path[0]!.clone()];
  let [passed, at] = [0, 0];
  for (let i = 1; i < count; i += 1) {
    const goal = (length * i) / count;
    let here = path[at]!.distanceTo(path[at + 1]!);
    while (passed + here < goal && at + 2 < path.length) {
      passed += here;
      at += 1;
      here = path[at]!.distanceTo(path[at + 1]!);
    }
    out.push(path[at]!.clone().lerp(path[at + 1]!, Math.min(1, (goal - passed) / (here || 1))));
  }
  out.push(path.at(-1)!.clone());
  return out;
}

/** A smooth line through a few points (Catmull-Rom). */
export function smooth(points: readonly Vector3[], steps = 6): Vector3[] {
  const at = (i: number): Vector3 => points[Math.max(0, Math.min(points.length - 1, i))]!;
  const out: Vector3[] = [];
  for (let i = 0; i + 1 < points.length; i += 1)
    for (let k = 0; k < steps; k += 1) {
      const t = k / steps;
      const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const weigh = (p: number, q: number, r: number, s: number): number =>
        0.5 *
        (2 * q +
          (r - p) * t +
          (2 * p - 5 * q + 4 * r - s) * t * t +
          (3 * q - p - 3 * r + s) * t ** 3);
      out.push(
        new Vector3(
          weigh(a.x, b.x, c.x, d.x),
          weigh(a.y, b.y, c.y, d.y),
          weigh(a.z, b.z, c.z, d.z),
        ),
      );
    }
  out.push(points.at(-1)!.clone());
  return out;
}

/** A rope between two points that hangs by its weight, `sag` meters below the line in the middle. */
export const hanging = (from: Vector3, to: Vector3, sag: number, steps = 10): Vector3[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const point = from.clone().lerp(to, t);
    point.y -= 4 * sag * t * (1 - t);
    return point;
  });

/** Turns around an axis, one beside the other. */
export function helix(shape: {
  start: Vector3;
  axis: Vector3;
  radius: number;
  turns: number;
  pitch: number;
  /** Points for each turn. */
  steps?: number;
  /** Angle at which it begins. */
  from?: number;
}): Vector3[] {
  const { start, axis, radius, turns, pitch, steps = 14, from = 0 } = shape;
  const way = axis.clone().normalize();
  const first = new Vector3(0, 1, 0).cross(way);
  if (first.lengthSq() < 0.01) first.set(1, 0, 0);
  first.normalize();
  const second = way.clone().cross(first);
  const count = Math.round(turns * steps);
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = from + (i / steps) * Math.PI * 2;
    return start
      .clone()
      .addScaledVector(way, (i / steps) * pitch)
      .addScaledVector(first, Math.cos(angle) * radius)
      .addScaledVector(second, Math.sin(angle) * radius);
  });
}

/** Ropes press into each other a little where they cross. */
const PRESSED = 1.82;
/** Rise of a rope that goes up over another one. Stiff rope does not bend more sharply. */
const CLIMB = 0.42;

/**
 * Lets a rope fall onto a floor in the order in which somebody laid it down: each part comes to lie on
 * whatever is already there. So nothing goes through anything.
 */
export function settled(path: readonly Vector3[], radius: number, floor = 0): Vector3[] {
  const points = path.map((p) => new Vector3(p.x, floor + radius, p.z));
  const along = [0];
  for (let i = 1; i < points.length; i += 1)
    along.push(along[i - 1]! + points[i]!.distanceTo(points[i - 1]!));
  const apart = PRESSED * radius;
  const lift = (i: number): void => {
    const here = points[i]!;
    for (let j = 0; j < i && along[i]! - along[j]! > 3 * apart; j += 1) {
      const below = points[j]!;
      const away = Math.hypot(here.x - below.x, here.z - below.z);
      if (away < apart) here.y = Math.max(here.y, below.y + Math.sqrt(apart ** 2 - away ** 2));
    }
  };
  // Where it lies on something, it also rises before and falls behind, and that lifts what comes later.
  for (let round = 0; round < 3; round += 1) {
    for (let i = 0; i < points.length; i += 1) {
      lift(i);
      if (i > 0)
        points[i]!.y = Math.max(
          points[i]!.y,
          points[i - 1]!.y - CLIMB * (along[i]! - along[i - 1]!),
        );
    }
    for (let i = points.length - 2; i >= 0; i -= 1)
      points[i]!.y = Math.max(points[i]!.y, points[i + 1]!.y - CLIMB * (along[i + 1]! - along[i]!));
  }
  for (let i = 0; i < points.length; i += 1) lift(i);
  return points;
}

export interface CoilShape {
  center: Vector3;
  /** Radius of its widest turn, to the middle of the rope. */
  reach: number;
  /** Radius of the rope. */
  radius: number;
  /** Half a turn more, and it ends across from where it starts. */
  turns: number;
  /** Where it starts, as an angle from +x toward +z. It runs on that way. */
  start?: number;
  /** Turns that lie beside each other. */
  abreast?: number;
  /** Points for each turn. */
  steps?: number;
}

/** A coil as a tidy hand leaves it: turns in and out again, each on top of the last. */
export function coil(shape: CoilShape, random: () => number): Vector3[] {
  const { center, reach, radius, turns, abreast = 3, start = 0, steps = 20 } = shape;
  const phases = Array.from({ length: Math.ceil(turns) + 2 }, () => [random(), random()] as const);
  const path = Array.from({ length: Math.round(turns * steps) + 1 }, (_, i) => {
    const turn = i / steps;
    const swing = Math.abs(((((turn / abreast) % 2) + 2) % 2) - 1);
    const [a, b] = phases[Math.floor(turn)]!;
    const [c, d] = phases[Math.floor(turn) + 1]!;
    const share = turn % 1;
    const wide = reach - (1 - swing) * abreast * 1.9 * radius;
    const angle = start + turn * Math.PI * 2;
    // No two turns have quite the same middle.
    const [dx, dz] = [lerp(a, c, share) - 0.5, lerp(b, d, share) - 0.5];
    return new Vector3(
      center.x + Math.cos(angle) * wide + dx * radius * 1.3,
      0,
      center.z + Math.sin(angle) * wide * 0.95 + dz * radius * 1.3,
    );
  });
  return settled(path, radius, center.y);
}

/** Slack rope as it falls from the hand: loose loops of uneven size that wander over each other. */
export function heap(
  shape: { center: Vector3; reach: number; radius: number; loops: number; steps?: number },
  random: () => number,
): Vector3[] {
  const { center, reach, radius, loops, steps = 16 } = shape;
  const marks = Array.from({ length: loops * 4 + 1 }, (_, i) => {
    const angle = (i / 4) * Math.PI * 2;
    const middle = (i / (loops * 4)) * Math.PI * 3.3;
    const wide = reach * lerp(0.34, 0.6, random());
    return new Vector3(
      center.x + Math.cos(middle) * reach * 0.42 + Math.cos(angle) * wide,
      0,
      center.z + Math.sin(middle) * reach * 0.36 + Math.sin(angle) * wide * 0.85,
    );
  });
  return settled(smooth(marks, steps / 4), radius, center.y);
}
