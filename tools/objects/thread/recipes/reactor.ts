/** The reactor. Its bags stand on the ground, so it also holds together on a deck without soil. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../buildings/reactor/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: lamps!.map((_, i) => i) },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'reactor',
    definition,
    seed: 1,
    values: { open: 1, wear: 0.4, dust: 0.4, lit: 1 },
    footing: 'soil',
    describe,
  },
];
