/**
 * The line that somebody walks along. Its corners come from the net of ways, and nobody walks
 * around a corner like a compass: people take it in a curve, and look where they are going.
 */

import { clamp } from '../core/math.ts';
import type { HeightProbe } from './places.ts';
import type { Spot } from './together.ts';

/** The corners of a way with the meters from its start to each. */
export interface Line {
  /** x, y, and z of every corner. */
  points: Float32Array;
  along: Float32Array;
}

/** Corners closer to each other than this are one, in meters. */
const SAME_CORNER = 0.05;
/** Where a way turns back sharper than this, as the cosine of the turn, people walk a loop. */
const TURNS_BACK = -0.8;
/** How wide that loop is, in meters. */
const LOOP = 0.8;

/** Lays a way from corner to corner, given as x and z, over the ground. */
export function lineOver(corners: readonly number[], height: HeightProbe): Line {
  const flat: number[] = [];
  for (let i = 0; i < corners.length; i += 2) {
    const [x, z] = [corners[i]!, corners[i + 1]!];
    const n = flat.length;
    if (n > 0 && Math.hypot(x - flat[n - 2]!, z - flat[n - 1]!) <= SAME_CORNER) continue;
    if (n >= 4) loopBack(flat, x, z);
    flat.push(x, z);
  }
  if (flat.length < 4) flat.push(flat[0]! + 0.1, flat[1]!);
  const count = flat.length / 2;
  const points = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1)
    points.set([flat[2 * i]!, height(flat[2 * i]!, flat[2 * i + 1]!), flat[2 * i + 1]!], 3 * i);
  return measured(points);
}

/** Adds a corner beside the last one if the way turns back there. People keep to the right. */
function loopBack(flat: number[], x: number, z: number): void {
  const [ax, az, bx, bz] = flat.slice(-4) as [number, number, number, number];
  const [inward, outward] = [Math.hypot(bx - ax, bz - az), Math.hypot(x - bx, z - bz)];
  const cosine = ((bx - ax) * (x - bx) + (bz - az) * (z - bz)) / (inward * outward);
  if (cosine > TURNS_BACK) return;
  flat.push(bx + ((bz - az) / inward) * LOOP, bz - ((bx - ax) / inward) * LOOP);
}

/** Measures the way along corners that are given as x, y, and z. */
export function measured(points: Float32Array): Line {
  const along = new Float32Array(points.length / 3);
  for (let i = 1; i < along.length; i += 1)
    along[i] =
      along[i - 1]! +
      Math.hypot(
        points[3 * i]! - points[3 * i - 3]!,
        points[3 * i + 1]! - points[3 * i - 2]!,
        points[3 * i + 2]! - points[3 * i - 1]!,
      );
  return { points, along };
}

export const lengthOf = ({ along }: Line): number => along.at(-1)!;

/** The corner that ends the piece on which some meters of a line lie. */
function pieceAt({ along }: Line, at: number): number {
  let [low, high] = [1, along.length - 1];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (along[middle]! < at) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** The place at some meters along a line. */
export function pointAt(line: Line, at: number): [x: number, y: number, z: number] {
  const { points, along } = line;
  const i = pieceAt(line, at);
  const from = along[i - 1]!;
  const t = clamp((at - from) / Math.max(1e-3, along[i]! - from), 0, 1);
  const value = (axis: number): number => {
    const before = points[3 * i - 3 + axis]!;
    return before + (points[3 * i + axis]! - before) * t;
  };
  return [value(0), value(1), value(2)];
}

/**
 * How far a way turns from some meters along it to others, as an angle from x to z. Two corners to
 * one side add up, so this can be more than half a turn.
 */
export function turnBetween({ points, along }: Line, from: number, to: number): number {
  let turn = 0;
  for (let i = 1; i < along.length - 1; i += 1) {
    if (along[i]! <= from || along[i]! >= to) continue;
    const step = (k: number, axis: 0 | 2): number =>
      points[3 * k + 3 + axis]! - points[3 * k + axis]!;
    const [ax, az, bx, bz] = [step(i - 1, 0), step(i - 1, 2), step(i, 0), step(i, 2)];
    turn += Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
  }
  return turn;
}

/** The corners of a line from some meters along it to others, with both ends, as x and z. */
export function spotsAlong(line: Line, from: number, to: number): Spot[] {
  const { points, along } = line;
  const spotAt = (at: number): Spot => {
    const [x, , z] = pointAt(line, at);
    return [x, z];
  };
  const between = Array.from(along).flatMap((at, i): Spot[] =>
    at > from + SAME_CORNER && at < to - SAME_CORNER ? [[points[3 * i]!, points[3 * i + 2]!]] : [],
  );
  return [spotAt(from), ...between, spotAt(to)];
}

/**
 * The middle of all places within `reach` meters before and after one. So every corner becomes a
 * curve that begins and ends as far away from it.
 */
export function curveAt(line: Line, at: number, reach: number): [x: number, z: number] {
  const [from, to] = [Math.max(0, at - reach), Math.min(lengthOf(line), at + reach)];
  if (to - from < 1e-3) {
    const [x, , z] = pointAt(line, at);
    return [x, z];
  }
  const { along } = line;
  let [x, z] = [0, 0];
  let [ax, , az] = pointAt(line, from);
  let begin = from;
  for (let i = pieceAt(line, from); begin < to; i += 1) {
    const end = i < along.length - 1 ? Math.min(to, along[i]!) : to;
    const [bx, , bz] = pointAt(line, end);
    x += ((ax + bx) / 2) * (end - begin);
    z += ((az + bz) / 2) * (end - begin);
    [ax, az, begin] = [bx, bz, end];
  }
  return [x / (to - from), z / (to - from)];
}
