/** What a planet is made of, and what follows for its size, its ground, and its metal. */

import { power, smoothstep } from '../math.ts';
import type { PlanetParameters } from './parameters.ts';

/** Below this mass, in Earths, rock is hardly squeezed. */
const SQUEEZED_FROM = 0.2266;

/**
 * Small bodies grow in proportion to their mass, because weak gravity does not press their rock
 * together. The general relation for the radius has an exponent of 1/3.7, and this adds what is
 * missing to 1/3. It meets that relation without a jump at about twice the mass of Mars.
 */
export function smallBodyFactor(massEarth: number): number {
  return massEarth < SQUEEZED_FROM ? power(massEarth / SQUEEZED_FROM, 1 / 3 - 1 / 3.7) : 1;
}

/** Share of the surface under water or ice from which a settlement stands beside it. */
export const SHEET_FROM = 0.12;

/**
 * Whether the ground itself is ice down to a great depth, as on Titan: a planet with much water,
 * too cold to melt it, and little rock on top.
 */
export function isIceBedrock(parameters: PlanetParameters, surfaceKelvin: number): boolean {
  const icy = parameters.groundIceShare > 0.6 || parameters.waterCoverage > SHEET_FROM;
  return parameters.waterShare > 0.1 && icy && surfaceKelvin < 230;
}

/**
 * How well a workshop is supplied with metal, where 1 is usual. On a planet with a lot of water,
 * the rock lies under hundreds of kilometers of ice, and only meteorites bring metal to the top.
 */
export function metalWithinReach(parameters: PlanetParameters): number {
  return 1 - 0.6 * smoothstep(0.04, 0.08, parameters.waterShare);
}
