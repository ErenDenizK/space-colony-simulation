/** Rows of a field of solar sails. `src/view/settlement.ts` puts a dozen of them side by side. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/solar-field/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0] },
  };
}

const make = (id: string, seed: number, bays: number, rolled = 0): Recipe => ({
  id,
  definition,
  seed,
  values: { bays, rolled, wear: 0.4, dust: 0.4, lit: 1 },
  footing: 'soil',
  describe,
});

export const recipes: Recipe[] = [
  make('solar-field-0', 1, 21),
  make('solar-field-1', 4, 19),
  make('solar-field-2', 7, 21, 0.4),
];
