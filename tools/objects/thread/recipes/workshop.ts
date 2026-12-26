/** The hall that stands open, with a rail out of its mouth. */

import { DOOR, MOUTH } from '../../../../objects/src/objects/workshop/form';
import { definition } from '../../../../objects/src/objects/workshop/index';
import { LAMPS } from '../../../../objects/src/objects/workshop/shop';
import type { ColonyObject } from '../../../../objects/src/contract';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps = [] }: ColonyObject): Description {
  const door = lamps[1]!;
  return {
    lamps: [
      ...LAMPS.map((lamp) => ({ at: pointOf(lamp), room: 0, reach: 0.9 })),
      // The door belongs to the hall, so that it is hardly ever dark there.
      { at: pointOf(door.position), room: 0 },
      { at: pointOf(door.position), room: 0 },
    ],
    // The gate has no glass. The scene lets no opening throw more light than a window of five
    // square meters, so the gate is several side by side.
    windows: [-4.1, -2, 0.1, 2.2].map((x) => ({
      center: [MOUTH.x + x, 2.6, MOUTH.z] as const,
      heading: 0,
      width: 2,
      height: 4.6,
      room: 0,
    })),
    rooms: { room: 0, porch: 0 },
    shining: { shine: 0, transom: 0, glow: 0 },
    outside: { room: 0, lamps: [0, 1] },
    door: doorway(DOOR),
  };
}

const LOADS = [
  { stock: 0.85, seed: 5 },
  { stock: 0.35, seed: 11 },
];

export const recipes: Recipe[] = LOADS.map(({ stock, seed }, i) => ({
  id: `workshop-${i}`,
  definition,
  seed,
  values: { stock, wear: 0.65, dust: 0.55, lit: 1 },
  footing: 'soil',
  describe,
}));
