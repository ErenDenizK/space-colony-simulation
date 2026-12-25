/** The buried shelter of worlds where nobody would live above the ground. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/airlock/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  const [door, left, right, chamber] = lamps!;
  return {
    lamps: [
      { at: pointOf(chamber!.position), room: 0 },
      { at: pointOf(door!.position), room: 1 },
      { at: pointOf(left!.position), room: 1 },
      { at: pointOf(right!.position), room: 1 },
    ],
    windows: [{ center: [0, 1.5, 1], heading: 0, width: 1.6, height: 2, room: 1 }],
    rooms: { chamber: 0, porch: 1 },
    shining: { glow: 1, signal: 1 },
    outside: { room: 1, lamps: [0, 1, 2] },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'airlock',
    definition,
    seed: 4,
    values: { open: 0, wear: 0.4, dust: 0.5, lit: 1 },
    footing: 'soil',
    describe,
  },
];
