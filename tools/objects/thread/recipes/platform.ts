/** The deck below its envelope, on worlds without a ground. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { definition } from '../../../../objects/src/objects/platform/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps }: ColonyObject): Description {
  const [gate, left, right, room, belly, work] = lamps!;
  return {
    lamps: [
      { at: pointOf(room!.position), room: 0 },
      ...[belly!, left!, right!, gate!, work!].map(({ position }) => ({
        at: pointOf(position),
        room: 1,
      })),
    ],
    windows: [],
    rooms: { room: 0 },
    shining: { glow: 1, lamp: 1, dim: 1, envelope: 1, ridge: 1 },
    outside: { room: 1, lamps: [0, 1, 2, 4, 5] },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'platform',
    definition,
    seed: 1,
    values: { length: 34, wear: 0.35, dust: 0.3, lit: 1 },
    footing: 'deck',
    describe,
  },
];
