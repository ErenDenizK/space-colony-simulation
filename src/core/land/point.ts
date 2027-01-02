/**
 * A place on a planet that somebody has chosen, or that the program proposes.
 *
 * It is given as on a globe: degrees north and degrees east. On a tidally locked planet, the north
 * pole of this globe lies below the star, because the picture and the climate have it there too. On a
 * moon, longitude 0 is the side over which its giant stands. Elsewhere longitude 0 means nothing.
 */

import { asin, atan2, clamp, cos, DEGREES, sin } from '../math.ts';
import { hasGiant } from '../planet/neighbors.ts';
import type { Planet, PlanetParameters, Point } from '../planet/parameters.ts';
import type { Vector } from './terrain.ts';

/** No frame has a direction at a pole, and the year of the core ends one degree before it. */
export const FARTHEST_NORTH = 88;

/** Four decimals of a degree are about 8 cm on the planets of the picture, nearer than anybody looks. */
const rounded = (degrees: number): number => Number(degrees.toFixed(4));

/** The nearest place that can be entered. A locked planet has only its day side so far. */
export function enterable(
  { latitude, longitude }: Point,
  { tidallyLocked }: PlanetParameters,
): Point {
  const turned = longitude - 360 * Math.floor((longitude + 180) / 360);
  return {
    latitude: clamp(
      latitude,
      tidallyLocked ? 90 - FARTHEST_NORTH : -FARTHEST_NORTH,
      FARTHEST_NORTH,
    ),
    longitude: turned,
  };
}

/** The direction from the middle of the planet, in the axes of `terrain.ts`. */
export function directionOf({ latitude, longitude }: Point): Vector {
  const [north, east] = [latitude * DEGREES, longitude * DEGREES];
  // Seen from above the north pole, x turns away from z on the way to the east.
  return [cos(north) * cos(east), sin(north), -cos(north) * sin(east)];
}

export function pointOf([x, y, z]: Vector): Point {
  return { latitude: asin(clamp(y, -1, 1)) / DEGREES, longitude: atan2(-z, x) / DEGREES };
}

/**
 * The same planet for whoever lands at a place. Its star, its seasons, and its giant stand there as they
 * have to. South of the equator the angle is below 0, so that the star stands in the north at noon.
 */
export function landedAt(planet: Planet, point: Point): Planet {
  const home = homeOf(planet);
  const { latitude, longitude } = enterable(point, planet.parameters);
  const { tidallyLocked, siteTurnDegrees } = home.parameters;
  return {
    ...home,
    parameters: {
      ...home.parameters,
      siteAngleDegrees: tidallyLocked ? 90 - latitude : latitude,
      // The farther east, the farther a giant that never moves has gone down in the west.
      siteTurnDegrees: hasGiant(home.parameters) ? longitude : siteTurnDegrees,
    },
    landing: {
      point: { latitude, longitude },
      angleDegrees: home.parameters.siteAngleDegrees,
      turnDegrees: siteTurnDegrees,
    },
  };
}

/**
 * The planet as it is before anybody has chosen a place. Its ground follows from this one, or the hills
 * would change with whoever looks at them.
 */
export function homeOf(planet: Planet): Planet {
  const { landing, ...rest } = planet;
  if (!landing) return planet;
  const { angleDegrees: siteAngleDegrees, turnDegrees: siteTurnDegrees } = landing;
  return { ...rest, parameters: { ...rest.parameters, siteAngleDegrees, siteTurnDegrees } };
}

/**
 * A planet whose parameters somebody has changed while a place was chosen on it. The place stays, unless
 * they have asked for another one.
 */
export function editedPlanet(planet: Planet, parameters: PlanetParameters): Planet {
  const { landing, ...rest } = planet;
  if (!landing) return { ...rest, parameters };
  const { siteAngleDegrees, siteTurnDegrees } = planet.parameters;
  const isOtherAngle = parameters.siteAngleDegrees !== siteAngleDegrees;
  const isOtherTurn = parameters.siteTurnDegrees !== siteTurnDegrees;
  // A planet that begins to face its star has another globe, and no place on it is the same.
  const isOtherGlobe = parameters.tidallyLocked !== planet.parameters.tidallyLocked;
  if (isOtherAngle || isOtherTurn || isOtherGlobe)
    return {
      ...rest,
      parameters: {
        ...parameters,
        siteAngleDegrees: isOtherAngle ? parameters.siteAngleDegrees : landing.angleDegrees,
        siteTurnDegrees: isOtherTurn ? parameters.siteTurnDegrees : landing.turnDegrees,
      },
    };
  const home = {
    ...parameters,
    siteAngleDegrees: landing.angleDegrees,
    siteTurnDegrees: landing.turnDegrees,
  };
  return landedAt({ ...rest, parameters: home }, landing.point);
}

/** Reads a place from an address, such as `-12.4_133.1`. Null if it is none. */
export function readPoint(text: string): Point | null {
  const match = /^(-?\d{1,2}(?:\.\d+)?)_(-?\d{1,3}(?:\.\d+)?)$/.exec(text);
  if (!match) return null;
  const [latitude, longitude] = [Number(match[1]), Number(match[2])];
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

export function writePoint({ latitude, longitude }: Point): string {
  return [latitude, longitude].map((degrees) => String(rounded(degrees))).join('_');
}
