/** The seat at the lookout: on the ground, on ice, and on a deck. */

import type { ColonyObject, Footing } from '../../../../objects/src/contract';
import { definition } from '../../../../buildings/lookout-bench/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0] },
  };
}

const make = (id: string, footing: Footing): Recipe => ({
  id,
  definition,
  seed: 1,
  values: { wear: 0.5, dust: 0.4, lit: 1 },
  footing,
  describe,
});

export const recipes: Recipe[] = [
  make('lookout-bench', 'soil'),
  make('lookout-bench-ice', 'ice'),
  make('lookout-bench-deck', 'deck'),
];
