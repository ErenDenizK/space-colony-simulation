/** Where the star stands, seen from the settlement. */

import { Vector3 } from 'three';
import type { PlanetParameters } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';

/**
 * Direction to the star with x to the east, y up, and z to the south.
 * `clock` runs from 0 at midnight to 1. The date is an equinox.
 */
export function starDirection(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  clock: number,
): Vector3 {
  if (!facts.star) return new Vector3(0, 1, 0);
  if (parameters.tidallyLocked) {
    // The pole of the picture's planet points at the star, so the star stands in the north.
    const height = ((90 - parameters.siteAngleDegrees) * Math.PI) / 180;
    return new Vector3(0, Math.sin(height), -Math.cos(height));
  }
  const latitude = (parameters.siteAngleDegrees * Math.PI) / 180;
  const hour = (clock - 0.5) * Math.PI * 2;
  return new Vector3(
    -Math.sin(hour),
    Math.cos(latitude) * Math.cos(hour),
    Math.sin(latitude) * Math.cos(hour),
  );
}

/** Hour at which the star stands a little below the horizon in the evening. */
export function eveningClock(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  sine: number,
): number {
  let best = 0.8;
  let miss = Infinity;
  for (let i = 0; i <= 200; i += 1) {
    const clock = 0.5 + i / 400;
    const d = Math.abs(starDirection(parameters, facts, clock).y - sine);
    if (d < miss) {
      miss = d;
      best = clock;
    }
  }
  return best;
}
