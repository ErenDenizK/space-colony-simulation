/** From where one looks at a very small planet, and where its star stands. */

import { clamp } from '../../core/math.ts';
import type { PlanetParameters } from '../../core/planet/parameters.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';
import { trueDirection } from '../../view/sky.ts';
import { frameAt, type SiteFrame, type Vector } from '../../view/terrain.ts';

/** The eye far above a planet: three directions along the planet's own axes. */
export interface Eye {
  right: Vector;
  up: Vector;
  /** From the middle of the planet to the eye. */
  toward: Vector;
}

/** What the large picture has chosen for a planet, see `ColonyView.sideOf`. */
export interface Side {
  /** Direction from the middle of the planet to its settlement. */
  site: Vector;
  /** How far its clouds have turned around it, in radians. */
  cloudTurn: number;
}

/** A direction that is written anew for each pixel, because thousands of new ones would cost time. */
export type Place = [number, number, number];

/**
 * The eye hangs west of the settlement by this angle. In the evening, when most visits begin, the
 * star then stands far enough aside to show that this is a ball.
 */
const WEST = 0.32;
/**
 * Latitude of the eye, as a share of the settlement's, and its limits. Over the equator, no crescent
 * would be left at midnight.
 */
const TOWARD_SITE = 0.6;
const LATITUDES = [0.36, 0.5] as const;
/** The planet's axis leans to the right by this angle, so that evening light falls from above. */
const LEAN = 0.42;
/** Angle between the eye and a star that never moves, and where that star stands in the picture. */
const FIXED_PHASE = 1.12;
const FIXED_STAR = 2.5;
/** Where the brighter side of the night sky stands around a planet without a star: right, up, front. */
const NIGHT_SIDE: Vector = [-0.67, 0.52, 0.53];

const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const sum = (a: Vector, x: number, b: Vector, y: number): Vector => [
  a[0] * x + b[0] * y,
  a[1] * x + b[1] * y,
  a[2] * x + b[2] * y,
];

/** A direction by its latitude and longitude, both in radians. */
function placeAt(latitude: number, longitude: number): Vector {
  const flat = Math.cos(latitude);
  return [flat * Math.cos(longitude), Math.sin(latitude), flat * Math.sin(longitude)];
}

/** What stands for it as long as nobody has chosen. Of the settlement, the latitude is known. */
export function likelySide({ tidallyLocked, siteAngleDegrees }: PlanetParameters): Side {
  const angle = (siteAngleDegrees * Math.PI) / 180;
  return { site: placeAt(tidallyLocked ? Math.PI / 2 - angle : angle, 0), cloudTurn: 0 };
}

/** An eye that has the settlement on its side of the planet, a little off the middle. */
export function eyeOver(site: Vector, { tidallyLocked }: PlanetParameters): Eye {
  const latitude = Math.asin(clamp(site[1], -1, 1));
  // Longitudes grow toward the west here, as in `view/site.ts`.
  const longitude = Math.atan2(site[2], site[0]) + WEST;
  const side = latitude < 0 ? -1 : 1;
  const toward = placeAt(
    tidallyLocked
      ? Math.PI / 2 - FIXED_PHASE
      : side * clamp(Math.abs(latitude) * TOWARD_SITE, ...LATITUDES),
    longitude,
  );
  const { east, south } = frameAt(toward, 1);
  const north: Vector = [-south[0], -south[1], -south[2]];
  // The star of a locked planet stands over its north pole, so the picture turns with it.
  const turn = tidallyLocked ? Math.PI / 2 - FIXED_STAR : LEAN;
  return {
    right: sum(east, Math.cos(turn), north, Math.sin(turn)),
    up: sum(north, Math.cos(turn), east, -Math.sin(turn)),
    toward,
  };
}

/** Direction to the star along the planet's axes, at an hour of the settlement. */
export function starOver(
  site: Vector,
  parameters: PlanetParameters,
  facts: PlanetFacts,
  clock: number,
): Vector {
  const { x, y, z } = trueDirection(parameters, facts, clock);
  const { east, up, south }: SiteFrame = frameAt(site, 1);
  return [0, 1, 2].map((i) => east[i]! * x + up[i]! * y + south[i]! * z) as unknown as Vector;
}

/** The same for the faint light of a sky without any star nearby. */
export function nightSideOf({ right, up, toward }: Eye): Vector {
  return sum(sum(right, NIGHT_SIDE[0], up, NIGHT_SIDE[1]), 1, toward, NIGHT_SIDE[2]);
}

/** A direction as the picture has it: to the right, upward, and toward the eye. */
export function seenFrom({ right, up, toward }: Eye, direction: Vector): Vector {
  return [dot(right, direction), dot(up, direction), dot(toward, direction)];
}

/**
 * Writes the direction from the middle of the planet to a place of the disc into `out`. Beyond the
 * edge of the disc, the edge counts.
 */
export function lookAt({ right, up, toward }: Eye, x: number, y: number, out: Place): void {
  const away = Math.max(Math.sqrt(x * x + y * y), 1);
  const u = x / away;
  const v = y / away;
  const w = Math.sqrt(Math.max(1 - u * u - v * v, 0));
  out[0] = right[0] * u + up[0] * v + toward[0] * w;
  out[1] = right[1] * u + up[1] * v + toward[1] * w;
  out[2] = right[2] * u + up[2] * v + toward[2] * w;
}
