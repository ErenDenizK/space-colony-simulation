/**
 * An eye that stands at one place, as a camera on a tripod does.
 *
 * The free camera looks at a place on the ground and chooses its lens by itself, so nobody can tell
 * it where to stand. Somebody who has drawn a town can: this eye has a place, a height, a direction,
 * and a lens, and nothing moves it.
 */

import { Vector3 } from 'three';
import { DEGREES } from '../core/math.ts';
import { fieldOfViewFor } from './orbit-view.ts';
import type { EyePose } from './stage.ts';

/** Where the eye stands and how it looks. Lengths are in meters and angles in degrees. */
export interface Tripod {
  x: number;
  z: number;
  /** Height above the ground. */
  up: number;
  /** Clockwise from north. */
  heading: number;
  /** Below the horizon. */
  down: number;
  /** From the top of the picture to its bottom, in a window that is as wide as `WIDE` or wider. */
  lens: number;
}

/** Narrower windows than this see as much from left to right, and more from top to bottom. */
const WIDE = 16 / 9;
/** Nobody wants a lens wider than this. It bends what stands at the edge. In degrees. */
const WIDEST = 62;
/** What stands so far away counts most: it is sharpest, and shadows are finest there. In meters. */
export const TRIPOD_FOCUS_METERS = 130;

/** From the top of the picture to its bottom, in degrees. A narrower window keeps the whole width. */
export function lensFor({ lens }: Tripod, aspect: number): number {
  const half = Math.tan((lens / 2) * DEGREES) * Math.max(1, WIDE / aspect);
  return Math.min(WIDEST, (2 * Math.atan(half)) / DEGREES);
}

/** The place on the ground that the eye looks at, and how much of it fits into the picture. */
export function lookedAt(tripod: Tripod, aspect: number): { x: number; z: number; size: number } {
  const angle = tripod.heading * DEGREES;
  return {
    x: tripod.x + Math.sin(angle) * TRIPOD_FOCUS_METERS,
    z: tripod.z - Math.cos(angle) * TRIPOD_FOCUS_METERS,
    size: 2 * TRIPOD_FOCUS_METERS * Math.tan((lensFor(tripod, aspect) / 2) * DEGREES),
  };
}

/** The picture of this eye. `ground` says how high the ground is at a place. */
export function poseOn(
  tripod: Tripod,
  aspect: number,
  ground: (x: number, z: number) => number,
): EyePose {
  const { x, z, up, heading, down } = tripod;
  const lens = lensFor(tripod, aspect);
  const [turn, fall] = [heading * DEGREES, down * DEGREES];
  const position = new Vector3(x, ground(x, z) + up, z);
  const look = new Vector3(
    Math.sin(turn) * Math.cos(fall),
    -Math.sin(fall),
    -Math.cos(turn) * Math.cos(fall),
  );
  const { x: atX, z: atZ, size } = lookedAt(tripod, aspect);
  const middle = new Vector3(atX, ground(atX, atZ), atZ);
  const usual = Math.tan((fieldOfViewFor(aspect) / 2) * DEGREES);
  return {
    position,
    target: position.clone().addScaledVector(look, TRIPOD_FOCUS_METERS),
    up: new Vector3(0, 1, 0),
    fieldOfView: lens,
    shift: [0, 0],
    clearance: up,
    focus: TRIPOD_FOCUS_METERS,
    height: 0,
    hand: {
      focus: middle,
      up: new Vector3(0, 1, 0),
      size,
      above: position.y - middle.y,
      closer: Math.min(1, Math.tan((lens / 2) * DEGREES) / usual),
    },
  };
}
