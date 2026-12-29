import { Matrix4, Vector3 } from 'three';
import type { Frame } from './geometry';
import { ease } from './noise';

/**
 * The plan of the house: a dune with two cuts in it. One cut is an arc, which makes the sheltered
 * court. It is an arch lying on its side, so the earth behind presses the wall tighter instead of
 * pushing it over. The other cut is straight and shows the dune in section. They meet in a prow.
 *
 * Angles run along the arc from the prow (negative) to the low horn (positive), in radians around
 * a center in front of the house.
 */
const RADIANS = Math.PI / 180;

const CENTER = new Vector3(0, 0, 6.9);
/** Radius of the wall's face at the ground. */
export const FACE_RADIUS = 6.6;
export const LEFT_END = -60 * RADIANS;
export const RIGHT_END = 88 * RADIANS;
/** The wall leans back into the earth by this much per meter of height. */
export const BATTER = 0.075;
const PEAK_HEIGHT = 4.7;
const HORN_HEIGHT = 0.26;

export const degrees = (value: number): number => value * RADIANS;

/**
 * Height of the top of the coping. It is highest at the prow and runs out to the ground in one
 * long sweep, as the back of a dune does.
 */
export function crestHeight(angle: number): number {
  const t = Math.min(1, Math.max(0, (RIGHT_END - angle) / (RIGHT_END - LEFT_END)));
  // Full enough over the rooms, thin where it meets the ground.
  const full = ease(0, 0.45, t);
  return HORN_HEIGHT + (PEAK_HEIGHT - HORN_HEIGHT) * (t ** 1.1 * (1 - full) + t ** 0.6 * full);
}

/** `depth` counts from the wall's face at the ground into the earth; negative is the court. */
export function pointAt(angle: number, depth: number, height: number): Vector3 {
  const radius = FACE_RADIUS + depth;
  return new Vector3(
    CENTER.x + Math.sin(angle) * radius,
    height,
    CENTER.z - Math.cos(angle) * radius,
  );
}

/** Section axes along the arc: x into the earth, y up. */
export function arcFrame(angle: number, height = 0): Frame {
  return {
    origin: pointAt(angle, 0, height),
    x: new Vector3(Math.sin(angle), 0, -Math.cos(angle)),
    y: new Vector3(0, 1, 0),
    along: new Vector3(Math.cos(angle), 0, Math.sin(angle)),
  };
}

/** Meters along the wall's face to an angle. */
export const angleOf = (meters: number): number => meters / FACE_RADIUS;

/**
 * The frame of a straight part set into the wall: x to the right, y up, z out to the court, with
 * the origin on the ground at the wall's face.
 */
export function wallPlacement(angle: number): Matrix4 {
  const origin = pointAt(angle, 0, 0);
  return new Matrix4().set(
    Math.cos(angle),
    0,
    -Math.sin(angle),
    origin.x,
    0,
    1,
    0,
    0,
    Math.sin(angle),
    0,
    Math.cos(angle),
    origin.z,
    0,
    0,
    0,
    1,
  );
}

/** Section axes along the straight cut, which leaves the prow at a right angle to the arc. */
export function flankFrame(distance: number): Frame {
  const { x, along } = arcFrame(LEFT_END);
  return {
    origin: pointAt(LEFT_END, distance, 0),
    // Into the earth, which lies on the side of growing angles.
    x: along,
    y: new Vector3(0, 1, 0),
    along: x,
  };
}
