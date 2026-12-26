/**
 * The way from one view to another. It rises just as high as makes the whole of it feel even: over a
 * long way the eye goes up, sees where it is going, and comes down there.
 *
 * After van Wijk and Nuij, "Smooth and efficient zooming and panning", 2003.
 */

import { Vector3 } from 'three';
import { clamp, lerp } from '../../core/math.ts';
import { copyOf, square, turnBy, type Orbit } from './orbit.ts';

/** How much the eye prefers to rise over moving sideways. The authors found about this in a trial. */
const RISES = 1.42;
/** Seconds for each unit of the way, as somebody feels it, and the limits of a flight. */
const PACE = 0.62;
const SHORTEST = 0.7;
const LONGEST = 9;

export interface Flight {
  seconds: number;
  /** The view at a share of the way, from 0 to 1. */
  at: (share: number) => Orbit;
}

/** Eases in and out. */
const eased = (t: number): number => t * t * t * (t * (6 * t - 15) + 10);

/** Shortest way around from one angle to another. */
export const shortest = (from: number, to: number): number =>
  ((((to - from) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;

export function flight(from: Orbit, to: Orbit, radius: number, hurry = 1): Flight {
  const axis = new Vector3().crossVectors(from.up, to.up);
  const angle = Math.atan2(axis.length(), from.up.dot(to.up));
  if (axis.lengthSq() < 1e-20) axis.copy(from.ahead).cross(from.up);
  axis.normalize();

  // The same turn of the globe brings the first view over the last place. What is left is a turn there.
  const there = copyOf(from);
  turnBy(there, axis, angle);
  const spin = Math.atan2(
    new Vector3().crossVectors(there.ahead, to.ahead).dot(to.up),
    there.ahead.dot(to.ahead),
  );

  const [w0, w1] = [from.size, to.size];
  const way = angle * radius;
  const rho2 = RISES * RISES;
  let length: number;
  let view: (s: number) => { size: number; share: number };
  if (way < 1e-3 * Math.min(w0, w1)) {
    const k = Math.log(w1 / w0);
    length = Math.abs(k) / RISES;
    view = (s) => ({
      size: w0 * Math.exp(length > 0 ? (k * s) / length : 0),
      share: length > 0 ? s / length : 1,
    });
  } else {
    const b = (w: number, sign: 1 | -1): number =>
      (w1 * w1 - w0 * w0 + sign * rho2 * rho2 * way * way) / (2 * w * rho2 * way);
    // The same as `log(sqrt(b² + 1) - b)`, without losing all digits where b is large.
    const [r0, r1] = [-Math.asinh(b(w0, 1)), -Math.asinh(b(w1, -1))];
    length = (r1 - r0) / RISES;
    view = (s) => ({
      size: (w0 * Math.cosh(r0)) / Math.cosh(RISES * s + r0),
      share: (w0 / (rho2 * way)) * (Math.cosh(r0) * Math.tanh(RISES * s + r0) - Math.sinh(r0)),
    });
  }
  const turning = 0.5 * Math.abs(spin) + 0.6 * Math.abs(to.lean - from.lean);
  const seconds = clamp((PACE * Math.max(length, turning)) / hurry, SHORTEST, LONGEST);
  return {
    seconds,
    at(t) {
      const s = eased(clamp(t, 0, 1));
      if (t >= 1) return copyOf(to);
      const { size, share } = view(s * length);
      const orbit = copyOf(from);
      turnBy(orbit, axis, angle * clamp(share, 0, 1));
      orbit.ahead.applyAxisAngle(orbit.up, spin * s);
      square(orbit);
      orbit.size = size;
      orbit.lift = lerp(from.lift, to.lift, s);
      orbit.lean = lerp(from.lean, to.lean, s);
      orbit.over = lerp(from.over, to.over, s);
      orbit.round = from.round + shortest(from.round, to.round) * s;
      return orbit;
    },
  };
}
