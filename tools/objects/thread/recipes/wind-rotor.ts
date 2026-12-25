/** The rotor of the wind turbine, with its hub at the origin and its axis along z. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../buildings/wind-rotor/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0] },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'wind-rotor',
    definition,
    seed: 1,
    values: { wear: 0.4, lit: 1 },
    // It never touches the ground.
    footing: 'deck',
    describe,
  },
];
