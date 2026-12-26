/** The well that brings heat up from the rock, with its turbine. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { CRATE, OPENING, SHIFT_Z } from '../../../../objects/src/objects/heat-well/form';
import { definition } from '../../../../objects/src/objects/heat-well/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  const [work, bay] = lamps!;
  return {
    lamps: [
      { at: pointOf(work!.position), room: 0 },
      { at: pointOf(bay!.position), room: 1 },
    ],
    windows: [
      {
        center: [
          CRATE.x + OPENING.x,
          CRATE.lift + CRATE.height / 2 + OPENING.y,
          CRATE.width / 2 + SHIFT_Z,
        ],
        heading: 0,
        width: OPENING.width,
        height: OPENING.height,
        room: 1,
      },
    ],
    rooms: { bay: 1 },
    shining: { glow: 0 },
    outside: { room: 0, lamps: [0, 1] },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'heat-well',
    definition,
    seed: 1,
    values: { wear: 0.4, dust: 0.4, lit: 1 },
    footing: 'soil',
    describe,
  },
];
