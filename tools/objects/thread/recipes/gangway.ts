/** A covered way between two floating decks. */

import { definition } from '../../../../buildings/gangway/index';
import { EAVES, floorAt, PARAPET, SPAN } from '../../../../buildings/gangway/form';
import type { ColonyObject } from '../../../../objects/src/contract';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps = [] }: ColonyObject): Description {
  return {
    lamps: lamps.map(({ position }) => ({ at: pointOf(position), room: 0 })),
    // The open strip on both sides shows from afar that the way is lit.
    windows: [-1, 1].flatMap((side) =>
      [-2.6, 2.6].map((z) => ({
        center: [side * (SPAN.width / 2), floorAt(z) + (PARAPET + EAVES) / 2, z] as const,
        heading: (side * Math.PI) / 2,
        width: 4.6,
        height: EAVES - PARAPET,
        room: 0,
      })),
    ),
    shining: { glow: 0 },
    outside: { room: 0, lamps: lamps.map((_, i) => i) },
  };
}

export const recipes: Recipe[] = [
  {
    id: 'gangway',
    definition,
    seed: 1,
    values: { wear: 0.3, dust: 0, lit: 1 },
    footing: 'deck',
    describe,
  },
];
