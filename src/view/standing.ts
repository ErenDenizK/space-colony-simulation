/**
 * The eye of somebody who looks at a place before anybody has landed. It falls out of orbit onto the
 * place, and then stands there at the height of a person and can look around.
 */

import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, DEGREES, lerp, smoothstep } from '../core/math.ts';
import { EYE_METERS } from '../core/land/outlook.ts';
import { fieldOfViewFor } from './orbit-view.ts';
import type { EyePose } from './stage.ts';

/** Where somebody looks: clockwise from north, and below the horizon, in degrees. */
export interface Gaze {
  heading: number;
  down: number;
}

/** From the top of the picture to its bottom, in degrees. A person sees more than the eye in orbit. */
const LENS = 46;
/** A person can look up to the sky and down before their feet, but not behind themselves that way. */
const MOST_UP = -55;
const MOST_DOWN = 60;
/** What somebody who stands looks at, in meters. */
const FOCUS_METERS = 400;
const ORIGIN = new Vector3();

/** The height of a fall from one height to another. Each second takes the same share of what is left. */
function fallen(from: number, share: number): number {
  return Math.exp(lerp(Math.log(from), Math.log(EYE_METERS), share));
}

export function lookedAround({ heading, down }: Gaze, turn: number, fall: number): Gaze {
  return {
    heading: (((heading + turn) % 360) + 360) % 360,
    down: clamp(down + fall, MOST_UP, MOST_DOWN),
  };
}

const facing = (from: Vector3, to: Vector3, up: Vector3): Quaternion =>
  new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(from, to, up));

/**
 * What is up in the picture while the eye still looks down. It turns to where somebody will look in the
 * end, but only once the eye is almost above the place. Earlier, it could pass along the line of sight, and
 * the picture would whirl.
 */
function upOnTheWay(orbit: EyePose, turn: number, s: number): Vector3 {
  const flat = orbit.up.clone().setY(0);
  // Whoever looks along the ground has the far side of the place on top when they have come above it.
  if (flat.length() < 0.2) flat.copy(orbit.position).setY(0).negate();
  const from = Math.atan2(flat.x, -flat.z);
  const way = turn - from - 2 * Math.PI * Math.round((turn - from) / (2 * Math.PI));
  const angle = from + way * smoothstep(0.25, 0.75, s);
  const level = new Vector3(Math.sin(angle), 0, -Math.cos(angle));
  return orbit.up
    .clone()
    .lerp(level, smoothstep(0, 0.25, s))
    .normalize();
}

/**
 * The picture on the way down, from 0 in orbit to 1 on the ground. The place is the origin, and `ground`
 * says how high the land beside it stands.
 */
export function standingPose(
  orbit: EyePose,
  gaze: Gaze,
  share: number,
  aspect: number,
  ground: (x: number, z: number) => number,
): EyePose {
  const s = clamp(share, 0, 1);
  const start = Math.max(orbit.position.length(), 10);
  const above = fallen(start, s);
  // It comes down ever more steeply, so no hill beside the place is in the way.
  const part = above / start;
  const aside = orbit.position.clone().setY(0).multiplyScalar(Math.pow(part, 1.6));
  const falling = Math.sqrt(Math.max(above * above - aside.lengthSq(), EYE_METERS * EYE_METERS));
  // In orbit, the height of the ground beneath says nothing, and the round of the planet would count as a hollow.
  const floor = above < 4000 ? ground(aside.x, aside.z) + EYE_METERS : -Infinity;
  const position = new Vector3(
    aside.x,
    Math.max(lerp(orbit.position.y * part, falling, smoothstep(0, 0.3, s)), floor),
    aside.z,
  );
  const [turn, fall] = [gaze.heading * DEGREES, gaze.down * DEGREES];
  const ahead = new Vector3(Math.sin(turn), 0, -Math.cos(turn));
  const look = ahead.clone().multiplyScalar(Math.cos(fall)).setY(-Math.sin(fall));
  const upward = upOnTheWay(orbit, turn, s);
  const downward = facing(position, orbit.target.clone().multiplyScalar(part), upward);
  const level = facing(ORIGIN, look, new Vector3(0, 1, 0));
  const turned = downward.slerp(level, smoothstep(0.62, 0.98, s));
  const open = Math.min(62, Math.max(LENS, fieldOfViewFor(aspect) + 6));
  return {
    position,
    target: position
      .clone()
      .addScaledVector(new Vector3(0, 0, -1).applyQuaternion(turned), lerp(above, FOCUS_METERS, s)),
    up: new Vector3(0, 1, 0).applyQuaternion(turned),
    fieldOfView: lerp(orbit.fieldOfView, open, smoothstep(0.4, 1, s)),
    shift: [
      orbit.shift[0] * (1 - smoothstep(0.1, 0.7, s)),
      orbit.shift[1] * (1 - smoothstep(0.1, 0.7, s)),
    ],
    clearance: Math.min(orbit.clearance, Math.max(1.4, 0.5 * above)),
    focus: Math.max(FOCUS_METERS, above),
    height: orbit.height * (1 - smoothstep(0.1, 0.55, s)),
  };
}
