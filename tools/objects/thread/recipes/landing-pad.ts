/** Where ships come down: baked tiles, tied mats, a ring of bags, and eight lamps. */

import { definition } from '../../../../buildings/landing-pad/index';
import type { ColonyObject } from '../../../../objects/src/contract';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps = [] }: ColonyObject): Description {
  return {
    lamps: lamps.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    // From a hill, they are eight points of light in a ring.
    windows: lamps.map(({ position: { x, y, z } }) => ({
      center: [x, y - 0.06, z] as const,
      heading: Math.atan2(-x, -z),
      width: 0.42,
      height: 0.12,
      room: 0,
    })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: lamps.map((_, i) => i) },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'landing-pad',
    definition,
    seed: 5,
    values: { scorch: 0.7, wear: 0.6, dust: 0, lit: 1 },
    footing: 'soil',
    describe,
  },
];
