/** Crates of cells that carry a settlement through the night. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/battery-bank/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: lamps!.map((_, i) => i) },
  };
}

const make = (id: string, seed: number, crates: number, full: number): Recipe => ({
  id,
  definition,
  seed,
  values: { crates, full, wear: 0.4, dust: 0.4, lit: 1 },
  footing: 'soil',
  describe,
});

export const recipes: Recipe[] = [
  make('battery-bank-0', 1, 4, 0.8),
  make('battery-bank-1', 3, 3, 0.6),
];
