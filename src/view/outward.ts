/**
 * The way from orbit out into the system, until the settled world is a point beside its star.
 *
 * It goes on where the way down begins, with the same even pace: the distance grows by a constant
 * factor per step. The eye turns around the settled world, then around the giant that holds it, if
 * there is one, and at last around the star. Those points melt into each other, so nothing jumps,
 * and the settled world stays in the picture all the time.
 */

import { Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../core/math.ts';
import { ease, fieldOfViewFor } from './descent.ts';
import type { EyePose } from './stage.ts';

export interface OutwardPath {
  /** Center of the settled world, and its radius, in meters of the picture. */
  center: Vector3;
  radius: number;
  /** From the center to the star. Null without one. */
  star: Vector3 | null;
  /** From the center to the giant that holds this world. */
  giant: Vector3 | null;
  /** The direction that the plane of the orbits faces. */
  plane: Vector3;
  /** Radius of the widest orbit that has to fit into the picture. */
  reach: number;
  /** How far the world has gone around its star since the eye left, in radians. */
  spun: number;
}

/** Height of the eye above the plane of the orbits, at the end. */
const LOOK_DOWN = (50 * Math.PI) / 180;
/** Least angle around the plane between the eye and the giant, so that it never blocks the view. */
const BESIDE_GIANT = (75 * Math.PI) / 180;
/** Where the way ends without a star, in radii. */
const LONELY = 10_000;
/** Seconds for each time that the distance grows tenfold. The way down takes about as long. */
const SECONDS_PER_DECADE = 4.4;

/** Turns one direction toward another. */
function swing(from: Vector3, to: Vector3, share: number): Vector3 {
  const angle = Math.acos(clamp(from.dot(to), -1, 1));
  if (angle < 1e-6) return from.clone();
  return from
    .clone()
    .multiplyScalar(Math.sin((1 - share) * angle) / Math.sin(angle))
    .addScaledVector(to, Math.sin(share * angle) / Math.sin(angle));
}

/** The part of a direction that lies in a plane. */
function within(direction: Vector3, plane: Vector3): Vector3 {
  return direction.clone().addScaledVector(plane, -direction.dot(plane));
}

/** Half of what the eye sees from top to bottom and from side to side, as tangents. */
function halfView(aspect: number): { high: number; wide: number } {
  const high = Math.tan((fieldOfViewFor(aspect) * Math.PI) / 360);
  return { high, wide: high * aspect };
}

/** Distance of the eye from the middle of the system at the end. */
function farthest(path: OutwardPath, aspect: number): number {
  if (!path.star) return path.radius * LONELY;
  const { high, wide } = halfView(aspect);
  return (
    path.reach * (1.12 * Math.max(1 / wide, Math.sin(LOOK_DOWN) / high) + 0.6 * Math.cos(LOOK_DOWN))
  );
}

/** Seconds that the whole way takes at the pace of the way down. */
export function outwardSeconds(path: OutwardPath, start: EyePose, aspect: number): number {
  const from = start.position.distanceTo(path.center);
  return SECONDS_PER_DECADE * Math.log10(farthest(path, aspect) / from);
}

/** The eye at one point of the way, from 0 in orbit to 1 at the end. `start` is the eye in orbit. */
export function outwardPose(path: OutwardPath, start: EyePose, u: number, aspect: number): EyePose {
  const { center, star, giant, plane } = path;
  const out = start.position.clone().sub(center);
  const from = out.length();
  out.divideScalar(from);
  const end = farthest(path, aspect);
  const distance = from * Math.pow(end / from, ease(u));

  // The eye stays on the side of the plane on which it is.
  const north = plane.clone().multiplyScalar(out.dot(plane) >= 0 ? 1 : -1);
  let level = within(out, plane);
  if (level.length() < 0.05 && star) level = within(star.clone().normalize().negate(), plane);
  level.normalize();
  if (giant) {
    const toGiant = within(giant.clone().normalize(), plane).normalize();
    const angle = Math.acos(clamp(level.dot(toGiant), -1, 1));
    if (angle < BESIDE_GIANT) {
      const side = plane.clone().cross(toGiant);
      const sign = level.dot(side) >= 0 ? 1 : -1;
      level = toGiant
        .multiplyScalar(Math.cos(BESIDE_GIANT))
        .addScaledVector(side, sign * Math.sin(BESIDE_GIANT));
    }
  }
  const last = north
    .clone()
    .multiplyScalar(Math.sin(LOOK_DOWN))
    .addScaledVector(level, Math.cos(LOOK_DOWN));
  const direction = swing(out, last, smoothstep(0.03, 0.8, u));

  // What the eye turns around: this world, then its giant, then the star.
  const share = (scale: number, d: number): number => d ** 3 / (d ** 3 + scale ** 3);
  /** 0 in orbit and 1 at the end, and a half where the eye is about that far away. */
  const reached = (scale: number): number =>
    (share(scale, distance) - share(scale, from)) / (share(scale, end) - share(scale, from));
  const pivot = center.clone();
  const toStar = star ? reached(0.55 * end) : 0;
  if (star) pivot.addScaledVector(star, toStar);
  if (giant) {
    // On a narrow screen the eye turns to the giant later, or its moon would leave the picture.
    const late = Math.max(2.2, 0.66 / halfView(aspect).wide);
    pivot.addScaledVector(giant, reached(late * giant.length()) * (1 - toStar));
  }

  const settle = smoothstep(0, 0.3, u);
  const up = swing(new Vector3(0, 1, 0), north, smoothstep(0.1, 0.8, u));
  // While years pass out here, the stars stand still and the planets go around.
  const spin = path.spun * smoothstep(0.35, 1, u);
  if (spin !== 0) for (const one of [direction, up]) one.applyAxisAngle(plane, -spin);
  const target = start.target.clone().lerp(center, settle).sub(center).add(pivot);
  const position = pivot.addScaledVector(direction, distance);
  return {
    position,
    target,
    up,
    fieldOfView: start.fieldOfView,
    shift: [start.shift[0] * (1 - settle), start.shift[1] * (1 - settle)],
    clearance: lerp(start.clearance, distance, settle),
    focus: distance,
    height: start.height,
    outside: smoothstep(0.3, 0.92, u),
  };
}
