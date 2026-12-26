/**
 * An eye that looks at a place on a globe, from a street up to where the whole system is in view.
 *
 * What a visitor changes is not a distance but how much is in the picture: its height in meters at
 * the place that they look at. A narrow lens over a town then changes nothing about how close they
 * feel. The frame of the eye turns with the ground and has no poles, so nothing ever gets stuck.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.ts';

/** Where somebody looks, and how. */
export interface Orbit {
  /** From the middle of the globe to the place, of length one. */
  up: Vector3;
  /** The level direction in which the eye looks. At right angles to `up`, of length one. */
  ahead: Vector3;
  /** Height of the place above the ground, in meters, as for a window. */
  lift: number;
  /** Height of the picture at the place, in meters. */
  size: number;
  /** How much steeper than usual the eye looks down, in radians. */
  lean: number;
  /** Where the eye stands over the system: around its middle, and higher than usual, in radians. */
  round: number;
  over: number;
}

export function copyOf(orbit: Orbit): Orbit {
  return { ...orbit, up: orbit.up.clone(), ahead: orbit.ahead.clone() };
}

/** What an eye does by itself at some height of the picture, in meters: how steeply it looks. */
const STEEP: readonly (readonly [size: number, degrees: number])[] = [
  [2, 3],
  [6, 7],
  [16, 14],
  [45, 28],
  [130, 36],
  [900, 40],
  [4000, 48],
];
/** And through what lens. A narrow one over a town makes parallel streets look parallel. */
const LENS: readonly (readonly [size: number, degrees: number])[] = [
  [3, 36],
  [14, 34],
  [50, 26],
  [130, 22],
  [1800, 22],
  [6000, 28],
];
/** Lens for a whole world and all beyond it, in degrees. */
const WIDE = 36;
const RIGHT = Math.PI / 2;
/** Heights of the picture, in radii of the globe, between which the eye comes to look straight down. */
const DOWN = [0.16, 1.1] as const;

/** Reads a table over sizes, with soft corners between its rows. */
function read(table: readonly (readonly [number, number])[], size: number): number {
  const at = Math.log(size);
  let i = 0;
  while (i + 2 < table.length && size > table[i + 1]![0]) i += 1;
  const [[a, from], [b, to]] = [table[i]!, table[i + 1]!];
  return lerp(from, to, clamp((at - Math.log(a)) / (Math.log(b) - Math.log(a)), 0, 1));
}

/** How far on a scale of powers something is on its way from one size to another, from 0 to 1. */
export const between = (from: number, to: number, size: number): number =>
  smoothstep(Math.log(from), Math.log(to), Math.log(size));

/** Angle below the horizon at which an eye looks by itself, in radians. */
export function usualSteep(size: number, radius: number): number {
  const near = (read(STEEP, size) * Math.PI) / 180;
  return lerp(near, RIGHT, between(DOWN[0] * radius, DOWN[1] * radius, size));
}

/** Least angle at which it may look. From high above, the edge of the world is far down. */
export function leastSteep(size: number, radius: number): number {
  return lerp(0.02, 0.3, between(20, 0.5 * radius, size));
}

/** The angle at which it does look, with what the visitor has made of it. */
export function steepOf({ size, lean }: Orbit, radius: number): number {
  return clamp(usualSteep(size, radius) + lean, leastSteep(size, radius), RIGHT);
}

/** Field of view from top to bottom, in degrees. A tall picture sees more. */
export function lensOf(size: number, radius: number, aspect: number): number {
  const lens = lerp(read(LENS, size), WIDE, between(0.12 * radius, 0.7 * radius, size));
  return aspect < 1 ? lens * lerp(1, 1.44, clamp((1 - aspect) / 0.5, 0, 1)) : lens;
}

/** Distance from which a picture of some height is seen through a lens. */
export const distanceFor = (size: number, lens: number): number =>
  size / 2 / Math.tan((lens * Math.PI) / 360);

/** The eye, and which way is up in its picture. */
export interface Eye {
  position: Vector3;
  look: Vector3;
  up: Vector3;
  distance: number;
  lens: number;
}

/** The eye of an orbit around a place at `middle`, with a lens that `aspect` asks for. */
export function eyeOf(orbit: Orbit, middle: Vector3, radius: number, aspect: number): Eye {
  const { up, ahead, size } = orbit;
  const lens = lensOf(size, radius, aspect);
  const distance = distanceFor(size, lens);
  const steep = steepOf(orbit, radius);
  const [sin, cos] = [Math.sin(steep), Math.cos(steep)];
  const look = ahead.clone().multiplyScalar(cos).addScaledVector(up, -sin);
  return {
    position: middle.clone().addScaledVector(look, -distance),
    look,
    up: ahead.clone().multiplyScalar(sin).addScaledVector(up, cos),
    distance,
    lens,
  };
}

/** Turns the frame of an orbit. Rounding never adds up, because it is made square again. */
export function turnBy(orbit: Orbit, axis: Vector3, angle: number): void {
  if (Math.abs(angle) < 1e-14) return;
  orbit.up.applyAxisAngle(axis, angle).normalize();
  orbit.ahead.applyAxisAngle(axis, angle);
  square(orbit);
}

/** Brings `ahead` back to a right angle with `up`. */
export function square({ up, ahead }: Orbit): void {
  ahead.addScaledVector(up, -ahead.dot(up));
  if (ahead.lengthSq() < 1e-12)
    ahead.set(up.y, up.z, up.x).addScaledVector(up, -(up.y * up.x + up.z * up.y + up.x * up.z));
  ahead.normalize();
}

/** Moves the ground so that one place comes to where another one was. Both from the middle. */
export function carry(orbit: Orbit, from: Vector3, to: Vector3): { axis: Vector3; angle: number } {
  const axis = new Vector3().crossVectors(from, to);
  const length = axis.length();
  const angle = Math.atan2(length, from.dot(to));
  if (length < 1e-20) return { axis: new Vector3(0, 1, 0), angle: 0 };
  axis.divideScalar(length);
  turnBy(orbit, axis, angle);
  return { axis, angle };
}

/** Compass direction in which the eye looks, clockwise from north, from 0 to 2 pi. North is -z. */
export function headingOf({ up, ahead }: Orbit): number {
  const north = new Vector3(0, 0, -1).addScaledVector(up, up.z);
  if (north.lengthSq() < 1e-9) return 0;
  north.normalize();
  const east = north.clone().cross(up);
  const angle = Math.atan2(ahead.dot(east), ahead.dot(north));
  return angle < 0 ? angle + 2 * Math.PI : angle;
}
