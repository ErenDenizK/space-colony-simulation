/** People on the bench at the lookout. The last one is a child. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/sitter/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: lamps!.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    rooms: { face: 0 },
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0] },
  };
}

const make = (pose: number, seed: number, accent: number, seat: number): Recipe => ({
  id: `sitter-${pose}`,
  definition,
  seed,
  values: { pose, seat, accent, wear: 0.5, dust: 0.5, lit: 1 },
  footing: 'soil',
  describe,
});

export const recipes: Recipe[] = [
  // Sits on the bare metal, a little lower than the others on their cushion.
  make(0, 3, 0, 0.449),
  make(1, 5, 1, 0.462),
  make(2, 8, 2, 0.462),
  make(3, 11, 3, 0.462),
];
