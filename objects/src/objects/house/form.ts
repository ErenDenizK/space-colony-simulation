import { Vector3 } from 'three';
import { clamp01, lerp, smoothstep } from '../../kit/shapes';

/**
 * The master shape. `t` runs along the house from the crate (0) to the tall end frame (1), and `s`
 * runs up one flank from the ground (0) over the eave to the ridge (1). `side` is +1 at the front.
 * Straps lie at constant `t`, seams at constant `s`, so every part can ask the skin where it is.
 */
export type Side = 1 | -1;

export const BODY_START_METERS = 3.2;
export const BODY_LENGTH_METERS = 7.9;
export const HALF_WIDTH_METERS = 2;
export const FLOOR_METERS = 0.36;

/** Seam at the top of the ballast row, and the eave. */
export const LOW_SEAM = 0.12;
export const EAVE = 0.58;

/** Straps over the roof. In the wall under the window, the middle one gives way to a bridle. */
export const STRAPS = [0, 0.18, 0.37, 0.555, 0.74, 0.87, 1] as const;
export const WINDOW_STRAP = 0.555;

export interface Opening {
  /** Middle of the opening, in the plane of the clamp ring. */
  center: Vector3;
  width: number;
  height: number;
  radius: number;
  side: Side;
}

/** One horizontal line for the head of the window frame and of the door frame. */
export const HEAD_LINE_METERS = 2.5;
/** The fold between wall and roof is level, and meets the crate where its corner starts to turn. */
export const EAVE_METERS = 2.76;

/** Its middle lies under the roof strap that carries it. */
export const WINDOW: Opening = {
  center: new Vector3(-1.376, 1.71, HALF_WIDTH_METERS + 0.17),
  width: 2.1,
  height: 1.25,
  radius: 0.24,
  side: 1,
};

/**
 * Looks out of the kitchen, so that the back of the house has a face too. Its middle lies as
 * high as the light in the door: at the eyes of somebody who stands.
 */
export const PORTHOLE: Opening = {
  center: new Vector3(-0.42, FLOOR_METERS + 1.5, -HALF_WIDTH_METERS - 0.17),
  width: 0.62,
  height: 0.62,
  radius: 0.31,
  side: -1,
};

export const OPENINGS = [WINDOW, PORTHOLE] as const;

/** The ridge dips like a slack line and climbs to the end frame, which is what pulls it tight. */
export const ridgeHeight = (t: number): number => 3 - 0.06 * t + 2.12 * t * t;
/** The canvas leaves the crate through a neck and swells to its full width within one bay. */
export const halfWidth = (t: number): number =>
  HALF_WIDTH_METERS - 0.3 * (1 - smoothstep(-0.02, 0.26, t));
/** Ribs fan open from the crate, like the folds of a bellows. */
export const leanOf = (t: number): number => 0.2 * Math.max(0, t) ** 1.6;

export function shiftAlong(t: number, y: number): number {
  return BODY_START_METERS - BODY_LENGTH_METERS * t - leanOf(t) * y;
}

/**
 * Moves a grid point that lies near the edge of a hole exactly onto that edge, so that a hole cut
 * from whole squares gets a clean outline.
 */
export function snapToEdge(
  opening: Opening,
  point: Vector3,
  edgeMeters: number,
  reachMeters: number,
): Vector3 {
  const distance = distanceTo(opening, point.x, point.y) - edgeMeters;
  if (Math.abs(distance) > reachMeters) return point;
  const e = 0.002;
  const dx = distanceTo(opening, point.x + e, point.y) - distanceTo(opening, point.x - e, point.y);
  const dy = distanceTo(opening, point.x, point.y + e) - distanceTo(opening, point.x, point.y - e);
  const length = Math.hypot(dx, dy) || 1;
  point.x -= (dx / length) * distance;
  point.y -= (dy / length) * distance;
  return point;
}

/** Finds `t` for a place on the wall. Lean is small, so a few steps settle it. */
export function tAt(x: number, y: number): number {
  let t = (BODY_START_METERS - x) / BODY_LENGTH_METERS;
  for (let step = 0; step < 4; step += 1) {
    t = (BODY_START_METERS - x - leanOf(t) * y) / BODY_LENGTH_METERS;
  }
  return t;
}

const KNOTS = [0, LOW_SEAM, 0.3, 0.46, EAVE, 0.72, 0.87, 1] as const;

function controlPoints(t: number): [number, number][] {
  const w = halfWidth(t);
  const eave = EAVE_METERS;
  const ridge = ridgeHeight(t);
  return [
    [w + 0.1, 0],
    [w + 0.04, 0.55],
    [w + 0.07, 1.3],
    [w + 0.01, eave - 0.42],
    [w - 0.2, eave],
    [w * 0.62, lerp(eave, ridge, 0.29)],
    [w * 0.3, lerp(eave, ridge, 0.665)],
    [0.1, ridge],
  ];
}

/** Section curve: a cubic through the control points with chord-aware slopes. Returns [z, y]. */
export function sectionAt(t: number, s: number): [number, number] {
  const points = controlPoints(t);
  const clamped = clamp01(s);
  let index = 0;
  while (index < KNOTS.length - 2 && clamped > KNOTS[index + 1]!) index += 1;
  const slope = (at: number, axis: 0 | 1): number => {
    const from = Math.max(0, at - 1);
    const to = Math.min(points.length - 1, at + 1);
    return (points[to]![axis] - points[from]![axis]) / (KNOTS[to]! - KNOTS[from]!);
  };
  const span = KNOTS[index + 1]! - KNOTS[index]!;
  const u = (clamped - KNOTS[index]!) / span;
  const blend = (axis: 0 | 1): number => {
    const p0 = points[index]![axis];
    const p1 = points[index + 1]![axis];
    const m0 = slope(index, axis) * span;
    const m1 = slope(index + 1, axis) * span;
    const u2 = u * u;
    const u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * p1 + (u3 - u2) * m1
    );
  };
  return [blend(0), blend(1)];
}

/** The smooth shape under the quilting. */
export function basePoint(t: number, s: number, side: Side): Vector3 {
  const [z, y] = sectionAt(t, s);
  return new Vector3(shiftAlong(t, y), y, z * side);
}

export function baseNormal(t: number, s: number, side: Side): Vector3 {
  const e = 0.004;
  const alongT = basePoint(t + e, s, side).sub(basePoint(t - e, s, side));
  const s0 = Math.max(0, s - e);
  const s1 = Math.min(1, s + e);
  const alongS = basePoint(t, s1, side).sub(basePoint(t, s0, side));
  return alongT.cross(alongS).normalize().multiplyScalar(-side);
}

/** Signed distance in meters from the clear edge of an opening; negative inside it. */
export function distanceTo(opening: Opening, x: number, y: number): number {
  const { center, width, height, radius } = opening;
  const qx = Math.abs(x - center.x) - width / 2 + radius;
  const qy = Math.abs(y - center.y) - height / 2 + radius;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
}

const STRAP_HALF_METERS = 0.045;

/** 0 at a restraint, then swelling steeply and flattening: how pressed cloth leaves a strap. */
export function swell(distanceMeters: number, halfWidthMeters: number, sharpness: number): number {
  const d = clamp01((distanceMeters - STRAP_HALF_METERS) / (halfWidthMeters - STRAP_HALF_METERS));
  return (1 - (1 - d) ** 2) ** sharpness;
}

/** Repeatable small number for a cushion, in [-1, 1]. */
const character = (seed: number): number => {
  const value = Math.sin(seed * 127.1 + 11.7) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
};

/** Slow bending of a phase, so that folds are not evenly spaced. */
const wander = (value: number, seed: number): number =>
  Math.sin(value * 1.7 + seed) * 0.9 + Math.sin(value * 4.3 + seed * 2.1) * 0.5;

function strapsAround(t: number, isWindowWall: boolean): [number, number, number] {
  const list = isWindowWall ? STRAPS.filter((strap) => strap !== WINDOW_STRAP) : STRAPS;
  let bay = 0;
  while (bay < list.length - 2 && t >= list[bay + 1]!) bay += 1;
  return [list[bay]!, list[bay + 1]!, bay];
}

/** How far the quilt stands out from the smooth shape, in meters. */
function quilting(t: number, s: number, side: Side): number {
  const isRoof = s > EAVE;
  const [from, to, bay] = strapsAround(t, side === 1 && !isRoof);
  const width = (to - from) * BODY_LENGTH_METERS;
  const across = Math.min(t - from, to - t) * BODY_LENGTH_METERS;
  const seed = bay * 3.1 + (isRoof ? 17 : 0) + (side === 1 ? 0 : 41);
  const arc = s * 5;
  const reach = width / 2;

  let height: number;
  let seam: number;
  if (isRoof) {
    const up = (s - EAVE) / (1 - EAVE);
    seam = up * (1 - EAVE) * 5;
    const leaveEave = swell(seam + STRAP_HALF_METERS, 0.75, 0.55);
    // The upper edge hangs from its corners, so it is drawn flat between them.
    height = 0.155 * leaveEave * lerp(1, 0.18, smoothstep(0.45, 1, up));
  } else {
    seam = Math.min(s - LOW_SEAM, EAVE - s) * 5;
    // The pockets hold loose soil, so they hang fuller below the middle than above it.
    const low = (EAVE - s) / (EAVE - LOW_SEAM);
    height = 0.19 * swell(Math.max(0, seam) + STRAP_HALF_METERS, 0.9, 0.5) * lerp(0.82, 1.22, low);
  }
  height *= swell(across, reach, 0.55) * (1 + 0.13 * character(seed));

  // Puckers: short folds that stand square to each restraint and die out within a hand's width.
  const nearStrap = Math.exp(-Math.max(0, across - STRAP_HALF_METERS) / 0.15);
  const nearSeam = Math.exp(-Math.max(0, seam) / 0.13);
  const alongMeters = t * BODY_LENGTH_METERS;
  const besideStrap = smoothstep(0.02, 0.1, across);
  height += 0.012 * nearStrap * besideStrap * Math.sin(arc * 27 + wander(arc, seed) * 2.2);
  const besideSeam = smoothstep(0.015, 0.1, seam);
  height +=
    0.014 * nearSeam * besideSeam * Math.sin(alongMeters * 34 + wander(alongMeters, seed) * 2.4);

  // Long folds fan out from the corners, where straps and seams pull hardest.
  const corners: [number, number][] = isRoof
    ? [
        [across, (1 - s) * 5],
        [across, seam],
      ]
    : [
        [across, (EAVE - s) * 5],
        [across, (s - LOW_SEAM) * 5],
      ];
  let folds = 0;
  corners.forEach(([dx, dy], corner) => {
    const distance = Math.hypot(dx, dy);
    const angle = Math.atan2(Math.max(dy, 0), Math.max(dx, 0.001));
    const pull = isRoof && corner === 0 ? 1.35 : 0.8;
    folds +=
      0.017 *
      pull *
      Math.exp(-distance / 0.5) *
      smoothstep(0.02, 0.2, distance) *
      Math.cos(angle * 11 + character(seed + corner) * 1.5);
  });
  return height + folds * besideStrap;
}

/** The outer canvas, with every bulge, crease, and pucker. */
export function skinPoint(t: number, s: number, side: Side): Vector3 {
  const point = basePoint(t, s, side);
  const height = quilting(t, s, side);
  point.addScaledVector(baseNormal(t, s, side), height);
  for (const opening of OPENINGS) {
    if (opening.side !== side || s > EAVE) continue;
    const distance = distanceTo(opening, point.x, point.y);
    if (distance > 0.5) continue;
    // The clamp ring holds the canvas in one plane. It gathers there in short folds.
    const hold = 1 - smoothstep(0.08, 0.42, distance);
    point.z = lerp(point.z, opening.center.z - 0.05 * side, hold);
    const dx = Math.abs(point.x - opening.center.x) - opening.width / 2;
    const dy = Math.abs(point.y - opening.center.y) - opening.height / 2;
    const along = dx > dy ? point.y : point.x;
    const fold = Math.exp(-Math.max(0, distance - 0.08) / 0.13);
    point.z += 0.013 * side * fold * Math.sin(along * 33 + wander(along * 1.5, 2) * 2);
  }
  return point;
}

/** Depth of the free upper edge between two hangers, as a share of `s`. */
export function ridgeScallop(t: number): number {
  const [from, to] = strapsAround(t, false);
  const b = clamp01((t - from) / (to - from));
  return 0.074 * (4 * b * (1 - b)) ** 0.8;
}
