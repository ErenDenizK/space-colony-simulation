/** The wind turbine. Its rotor turns while it works. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/wind-turbine/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    rooms: { bay: 0 },
    shining: { glow: 0, pilot: 0, beacon: 0 },
    outside: { room: 0, lamps: lamps!.map((_, i) => i) },
  };
}

const make = (id: string, seed: number, values: Record<string, number>): Recipe => ({
  id,
  definition,
  seed,
  values: { wear: 0.4, dust: 0.4, lit: 1, ...values },
  footing: 'soil',
  describe,
});

export const recipes: Recipe[] = [
  make('wind-turbine-0', 1, { angle: 19 }),
  make('wind-turbine-1', 2, { angle: 74 }),
];
