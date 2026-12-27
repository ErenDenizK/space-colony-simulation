/** The antenna in the middle of every settlement. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/antenna/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    rooms: { bay: 0 },
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0, 1] },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'antenna',
    definition,
    seed: 1,
    values: { panels: 4, tilt: 52, wear: 0.4, dust: 0.4, lit: 1 },
    footing: 'soil',
    describe,
  },
];
