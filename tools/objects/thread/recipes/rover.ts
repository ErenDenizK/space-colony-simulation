/** The rover, seen on the ways between the buildings. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/rover/index';
import { CAB, WINDOW, WINDOW_CENTER } from '../../../../objects/src/objects/rover/form';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  return {
    lamps: [{ at: [CAB.center.x, 2.3, 0], room: 0 }],
    windows: [
      {
        center: pointOf(WINDOW_CENTER),
        heading: Math.PI / 2,
        width: WINDOW.width,
        height: WINDOW.height,
        room: 0,
      },
    ],
    rooms: { room: 0 },
    shining: { cover: 0, dish: 0, headlight: 0, lantern: 0, cabGlow: 0, tail: 0, seam: 0 },
    skip: ['beam'],
    outside: { room: 0, lamps: lamps!.map((_, i) => i) },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'rover',
    definition,
    seed: 2,
    values: { load: 0.8, wear: 0.4, dust: 0.4, lit: 1, steer: 0 },
    footing: 'soil',
    // It drives along x in its design.
    turns: -1,
    describe,
  },
];
