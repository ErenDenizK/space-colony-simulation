/** The ship that brings people and goods. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/ship/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  const [room, door, work] = lamps!;
  return {
    lamps: [
      { at: pointOf(room!.position), room: 0 },
      { at: pointOf(door!.position), room: 1 },
      { at: pointOf(work!.position), room: 1 },
    ],
    windows: [
      { center: [door!.position.x, 3.1, 2.6], heading: 0, width: 1.5, height: 2, room: 1 },
      { center: [4, 3.4, 1.2], heading: Math.PI / 2, width: 1.1, height: 1, room: 0 },
    ],
    rooms: { room: 0, porch: 1 },
    shining: { glow: 1, cloak: 0 },
    outside: { room: 1, lamps: [1, 2] },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'ship',
    definition,
    seed: 1,
    values: { cargo: 0.7, wear: 0.5, dust: 0.5, lit: 1 },
    // Its pad keeps the soil away, so no blast heaps any up around it.
    footing: 'deck',
    describe,
  },
];
