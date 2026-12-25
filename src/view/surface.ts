/**
 * What the ground of one world is made of and what keeps changing it.
 *
 * In nature, one surface turns into another for a reason: wind carries, water wets and sorts,
 * slopes shed, feet press. Everything that draws ground, or stands something on it, reads its
 * numbers here, so that a beach, a drift behind a house, and the foot of a hill obey the same world.
 */

import { deriveFooting, type Footing } from '../core/planet/footing.ts';
import type { Planet } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { windAtSea } from './afloat.ts';
import { windwardAloft } from './aloft.ts';
import type { Site } from './site.ts';

export interface Surface {
  footing: Footing;
  /**
   * Direction toward which the wind blows, as an angle around y. One wind lays ripples, piles
   * drifts, turns rotors, and drives the waves.
   */
  wind: number;
  windMetersPerSecond: number;
}

export function surfaceOf(
  planet: Planet,
  facts: PlanetFacts,
  { front, against }: Pick<Site, 'front' | 'against'>,
): Surface {
  return {
    footing: deriveFooting(planet.parameters, facts),
    // By the water, the wind of the day comes from the sea. Elsewhere, homes turn their backs to it.
    // In the air, whole towns turn, until all envelopes point into it.
    wind: facts.landless
      ? windAtSea(front)
      : facts.site.kind === 'floating'
        ? windwardAloft(front) + Math.PI
        : against === 'shore'
          ? front + Math.PI + 0.35
          : front + 0.5,
    windMetersPerSecond: facts.site.windMetersPerSecond,
  };
}
