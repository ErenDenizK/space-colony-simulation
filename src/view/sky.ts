/** Where the star stands, seen from the settlement. */

import { Vector3 } from 'three';
import type { PlanetParameters } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { tune } from './tune.ts';

/** How many times faster twilight passes in the picture than its small planet would let it. */
const TWILIGHT_PACE = 2.4;

/** Heights of the drawn air and radius of the drawn planet as in `look.ts`, before thin air makes the rim thin. */
export function rounderBy({
  radiusKilometers,
  scaleHeightKilometers,
}: Pick<PlanetFacts, 'radiusKilometers' | 'scaleHeightKilometers'>): number {
  const drawn =
    Math.min(60_000, Math.max(26_000, 46_000 * Math.sqrt(radiusKilometers / 6371))) /
    Math.min(1500, Math.max(600, 560 + 29 * scaleHeightKilometers));
  // Heights of the air over the horizon grow with the square of the angle, so all angles of a dusk go with this root.
  return Math.sqrt(Math.max(1, radiusKilometers / Math.max(scaleHeightKilometers, 1e-3) / drawn));
}

/**
 * Lowers a star that is below the horizon.
 *
 * The picture's planet is small and its air is deep in comparison, so light
 * would reach over the horizon for half of the night. A star that sinks faster
 * gives the length of dusk that the real planet has.
 */
export function sinkBelowHorizon(direction: Vector3, pace = TWILIGHT_PACE): Vector3 {
  if (direction.y >= 0) return direction;
  const depth = Math.asin(Math.min(1, -direction.y));
  const quarter = Math.PI / 2;
  const sunk =
    (quarter * (1 - Math.exp((-pace * depth) / quarter))) / (1 - Math.exp(-pace));
  const level = Math.hypot(direction.x, direction.z) || 1e-6;
  const flat = Math.cos(sunk) / level;
  return direction.set(direction.x * flat, -Math.sin(sunk), direction.z * flat);
}

/**
 * Direction to the star with x to the east, y up, and z to the south.
 * `clock` runs from 0 at midnight to 1. The date is an equinox.
 */
export function starDirection(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  clock: number,
): Vector3 {
  const pace =
    tune('old', 0) || facts.site.pressureBar < 1e-3 ? TWILIGHT_PACE : rounderBy(facts);
  return sinkBelowHorizon(trueDirection(parameters, facts, clock), pace);
}

export function trueDirection(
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

/** Direction in which a giant stands over the horizon, as an angle around y. Null if none does. */
export function giantBearing(parameters: PlanetParameters, facts: PlanetFacts): number | null {
  // Lower than this, hills hide most of it.
  if (!facts.giant || facts.giant.heightDegrees < 4) return null;
  const latitude = (parameters.siteAngleDegrees * Math.PI) / 180;
  const turn = (parameters.siteTurnDegrees * Math.PI) / 180;
  return Math.atan2(-Math.sin(turn), Math.sin(latitude) * Math.cos(turn));
}

/** Height of the star, as a sine, when a planet appears: enough light to see what the place is. */
const ARRIVAL_SINE = 0.34;

/**
 * Hour of the first picture, with the star at a height that is given as a sine. It is an evening,
 * unless a giant stands in the west. The star would then stand beside it, and only a thin part of
 * the giant would be lit, so that world begins with its morning.
 */
export function arrivalClock(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  sine = ARRIVAL_SINE,
): number {
  const evening = eveningClock(parameters, facts, sine);
  const giant = giantBearing(parameters, facts);
  if (giant === null || parameters.tidallyLocked) return evening;
  const star = trueDirection(parameters, facts, evening);
  return Math.cos(giant - Math.atan2(star.x, star.z)) > 0 ? 1 - evening : evening;
}

/** Hour, from 0 to 1, at which a giant covers the star over the settlement. Null if none does. */
export function eclipseClock(parameters: PlanetParameters, facts: PlanetFacts): number | null {
  if (!facts.star || !facts.giant || facts.giant.eclipseHours <= 0) return null;
  // A giant that stands below the horizon covers the star only at night.
  if (facts.giant.heightDegrees < 4) return null;
  return 0.5 + parameters.siteTurnDegrees / 360;
}

/** Hour of the evening at which the star stands at a height, given as a sine. */
export function eveningClock(
  parameters: PlanetParameters,
  facts: PlanetFacts,
  sine: number,
): number {
  let best = 0.8;
  let miss = Infinity;
  for (let i = 0; i <= 200; i += 1) {
    const clock = 0.5 + i / 400;
    const d = Math.abs(trueDirection(parameters, facts, clock).y - sine);
    if (d < miss) {
      miss = d;
      best = clock;
    }
  }
  return best;
}
