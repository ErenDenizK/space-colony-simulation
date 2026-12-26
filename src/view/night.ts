/**
 * What an eye makes of the night: how far it opens for it.
 *
 * Nothing here draws. It says in numbers what `Stage.adapt` tells the shaders.
 */

import type { Vector3 } from 'three';
import { smoothstep } from '../core/math.ts';

/** Sine of the star's height over a piece of land, from below which it is night to above which it is day. */
const DAY_SHOWS = { from: -0.1, to: 0.1 };
/** So far outside the frame, or behind the horizon, lit land no longer counts. In radians. */
const BESIDE = { frame: 0.21, horizon: 0.05 };
const STEPS = 60;

/** An eye above a planet, as far as its view of the ground goes. */
export interface Outlook {
  /** From the middle of the planet, in meters. */
  position: Vector3;
  /** Where it looks. */
  toward: Vector3;
  /** Angle between the middle and the corner of its picture, in radians. */
  half: number;
}

/**
 * How far an eye high above a planet has the lit side in sight, from 0 to 1.
 *
 * By day it always has. By night, the walk goes over the ground from the place that the eye looks at
 * toward the star, and the best lit place that is within the horizon and in the picture counts. So an
 * eye that looks down on the night settles for the night, and it closes before the day comes into view.
 *
 * @param star Direction to the star. Null where there is none, so that no side is ever lit.
 */
export function dayInSight(
  { position, toward, half }: Outlook,
  star: Vector3 | null,
  radius: number,
): number {
  if (!star) return 0;
  const below = position.clone().normalize();
  const away = Math.max(position.length(), radius);
  const eye = below.clone().multiplyScalar(away);
  const horizon = Math.acos(radius / away);
  const lit = (place: Vector3): number => smoothstep(DAY_SHOWS.from, DAY_SHOWS.to, place.dot(star));
  // Where the line of sight meets the ground, or else the edge of the planet that is closest to it.
  const ahead = -eye.dot(toward);
  const past = away * away - ahead * ahead;
  const start =
    ahead > 0 && past <= radius * radius
      ? eye.clone().addScaledVector(toward, ahead - Math.sqrt(radius * radius - past))
      : toward
          .clone()
          .addScaledVector(below, -toward.dot(below))
          .setLength(Math.sin(horizon))
          .addScaledVector(below, Math.cos(horizon));
  start.normalize();
  const way = start.angleTo(star);
  let best = lit(below);
  for (let i = 0; i <= STEPS && best < 1; i += 1) {
    // Along the great circle from there to the place below the star.
    const on = (i / STEPS) * way;
    const place = start.clone();
    if (i > 0)
      place
        .multiplyScalar(Math.sin(way - on))
        .addScaledVector(star, Math.sin(on))
        .normalize();
    const hidden = smoothstep(horizon, horizon + BESIDE.horizon, place.angleTo(below));
    const beside = place.clone().multiplyScalar(radius).sub(eye).angleTo(toward);
    const seen = (1 - hidden) * (1 - smoothstep(half, half + BESIDE.frame, beside));
    best = Math.max(best, lit(place) * seen);
  }
  return best;
}
