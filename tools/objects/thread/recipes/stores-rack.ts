/** The open shelf for spare parts, from full to empty. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { CRATES, definition } from '../../../../objects/src/objects/stores-rack/index';
import { RACK_STEPS } from '../../../../src/view/objects/racks.ts';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0, 1] },
  };
}

export const recipes: Recipe[] = Array.from({ length: RACK_STEPS + 1 }, (_, step) => ({
  id: `stores-rack-${step}`,
  definition,
  seed: 1,
  values: { crates: (step / RACK_STEPS) * CRATES, wear: 0.4, dust: 0.3, lit: 1 },
  footing: 'soil',
  describe,
}));
