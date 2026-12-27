import { Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';
import type { Spot } from '../../kit/soft-parts';
import { curve } from './layout';

/**
 * The heat shield is a quilted cloak. In flight it wrapped the whole load; now it is unlaced, and
 * one half is rolled up and drawn back to the left. `u` runs from the roll in front (0) around the
 * left side to the rear post (1); `v` runs from the neck on the mast (0) to the hem (1).
 */
export const NECK_Y = 12.56;
const HEM_Y = 3.05;

/** Half sizes of the outline at a height: a slack line from the mast, a shoulder, a flared hem. */
const REACH_X = [
  [3.0, 5.0],
  [4.4, 4.24],
  [6.0, 3.74],
  [7.6, 3.5],
  [8.55, 3.2],
  [9.1, 2.6],
  [9.8, 1.72],
  [10.7, 0.94],
  [11.6, 0.44],
  [12.3, 0.2],
  [12.56, 0.33],
] as const;
const REACH_Z = [
  [3.0, 2.95],
  [4.4, 2.55],
  [6.0, 2.34],
  [7.6, 2.28],
  [8.55, 2.12],
  [9.1, 1.76],
  [9.8, 1.16],
  [10.7, 0.62],
  [11.6, 0.34],
  [12.3, 0.2],
  [12.56, 0.32],
] as const;
/** Where the roll runs: down along the spine, then away to the left, as a curtain is tied back. */
const EDGE_X = [
  [3.0, -3.86],
  [4.0, -3.24],
  [4.8, -2.36],
  [5.8, -1.26],
  [7.0, -0.74],
  [8.4, -0.58],
  [9.8, -0.48],
  [11.2, -0.34],
  [12.3, -0.1],
  [12.56, -0.1],
] as const;

export const STRAPS_U = [0, 0.13, 0.27, 0.41, 0.55, 0.7, 0.85, 1] as const;

/** Heights along v, denser at the shoulder, where the cloth bends most. */
const heightAt = (v: number): number => {
  const y = lerp(NECK_Y, HEM_Y, v);
  return y + 0.42 * Math.sin(v * Math.PI * 2) * 0.5;
};

function outline(u: number, y: number): Vector3 {
  const x = curve(REACH_X, y);
  const z = curve(REACH_Z, y);
  const corner = Math.min(
    z * 0.96,
    lerp(0.95, 0.75, smoothstep(9.5, 8.4, y)) + 0.25 * smoothstep(5, 3, y),
  );
  const from = -curve(EDGE_X, y);
  const front = Math.max(0.001, x - corner - from);
  const arc = (Math.PI / 2) * corner;
  const side = Math.max(0.001, (z - corner) * 2);
  const back = Math.max(0.001, x - corner - 0.1);
  let d = clamp01(u) * (front + arc * 2 + side + back);
  if (d < front) return new Vector3(-(from + d), y, z);
  d -= front;
  // When the roll already lies on the corner, the front has no flat part, and the edge moves in.
  const slip = Math.max(0, from - (x - corner));
  if (d < arc) {
    const a = d / corner;
    const point = new Vector3(
      -(x - corner) - Math.sin(a) * corner,
      y,
      z - corner + Math.cos(a) * corner,
    );
    point.x -= slip * (1 - d / arc) ** 2;
    return point;
  }
  d -= arc;
  if (d < side) return new Vector3(-x, y, z - corner - d);
  d -= side;
  if (d < arc) {
    const a = d / corner;
    return new Vector3(
      -(x - corner) - Math.cos(a) * corner,
      y,
      -(z - corner) - Math.sin(a) * corner,
    );
  }
  d -= arc;
  return new Vector3(-(x - corner) + d, y, -z);
}

/** The hem is drawn up toward the roll. */
const hemLift = (u: number): number => 0.55 * (1 - smoothstep(0, 0.3, u)) ** 1.5;

export function basePoint(u: number, v: number): Vector3 {
  const y = heightAt(v) + hemLift(u) * smoothstep(0.45, 1, v);
  return outline(u, y);
}

export function baseNormal(u: number, v: number): Vector3 {
  const e = 0.006;
  const [u0, u1] = [Math.max(0, u - e), Math.min(1, u + e)];
  const [v0, v1] = [Math.max(0, v - e), Math.min(1, v + e)];
  const alongU = basePoint(u1, v).sub(basePoint(u0, v));
  const alongV = basePoint(u, v1).sub(basePoint(u, v0));
  return alongV.cross(alongU).normalize().negate();
}

const PRESSED = 0.045;
const leave = (meters: number, reach: number): number =>
  (1 - (1 - clamp01((meters - PRESSED) / Math.max(0.01, reach - PRESSED))) ** 2) ** 0.5;

/** Seams across: at the shoulder and twice below, so that no cushion is longer than a person. */
export const SEAMS_V = [0, 0.2, 0.405, 0.6, 0.8, 1] as const;

function around(value: number, lines: readonly number[]): [number, number, number] {
  let bay = 0;
  while (bay < lines.length - 2 && value >= lines[bay + 1]!) bay += 1;
  return [lines[bay]!, lines[bay + 1]!, bay];
}

/** How far the filling lifts the cloth, in meters. Narrow bays at the neck swell less. */
function quilting(u: number, v: number): number {
  const [u0, u1, bay] = around(u, STRAPS_U);
  const [v0, v1, row] = around(v, SEAMS_V);
  const width = basePoint(u0, v).distanceTo(basePoint(u1, v));
  const length = basePoint(u, v0).distanceTo(basePoint(u, v1));
  const across = (Math.min(u - u0, u1 - u) / (u1 - u0)) * width;
  const along = (Math.min(v - v0, v1 - v) / (v1 - v0)) * length;
  const phase = bay * 2.1 + row * 3.7;
  const full = Math.min(0.15, width * 0.13);
  const puff =
    leave(across, Math.max(0.06, width / 2)) * leave(along + 0.02, Math.min(0.7, length / 2));
  const arc = v * 9.5;
  const run = u * 9;
  const folds =
    0.012 *
      Math.exp(-across / 0.16) *
      smoothstep(0.045, 0.12, across) *
      Math.sin(arc * 22 + 1.7 * Math.sin(arc * 5 + phase)) +
    0.013 *
      Math.exp(-along / 0.15) *
      smoothstep(0.03, 0.12, along) *
      Math.sin(run * 25 + 1.7 * Math.sin(run * 4 + phase));
  return full * puff * (1 + 0.14 * Math.sin(phase * 5.3)) + folds * smoothstep(0.2, 0.7, width);
}

export function cloakAt(u: number, v: number, lift = 0): Spot {
  const normal = baseNormal(u, v);
  return { point: basePoint(u, v).addScaledVector(normal, quilting(u, v) + lift), normal };
}

/** 1 in the seams and under the straps, where less light arrives. */
export function creaseAt(u: number, v: number): number {
  const [u0, u1] = around(u, STRAPS_U);
  const [v0, v1] = around(v, SEAMS_V);
  const width = basePoint(u0, v).distanceTo(basePoint(u1, v));
  const across = (Math.min(u - u0, u1 - u) / (u1 - u0)) * width;
  const along = Math.min(v - v0, v1 - v) * 9.8;
  return Math.max(Math.exp(-across / 0.06), Math.exp(-along / 0.05));
}
