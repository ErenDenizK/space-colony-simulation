/** The house that anybody finds in the dark. */

import { BAY, BAYS, BEACON, DOOR } from '../../../../objects/src/objects/clinic/form';
import { definition } from '../../../../objects/src/objects/clinic/index';
import { LAMPS } from '../../../../objects/src/objects/clinic/ward';
import type { ColonyObject } from '../../../../objects/src/contract';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

function describe({ lamps = [] }: ColonyObject): Description {
  const door = lamps[lamps.length - 1]!;
  const beacon = pointOf(BEACON);
  return {
    lamps: [
      ...LAMPS.map((lamp) => ({ at: pointOf(lamp), room: 0, reach: 0.7 })),
      // The hood and the door burn as long as any lamp of the ward does. Whoever needs help at
      // night has to find them.
      { at: beacon, room: 0 },
      { at: beacon, room: 0 },
      { at: pointOf(door.position), room: 0 },
    ],
    windows: BAYS.map(({ x, width }) => ({
      center: [x, BAY.y, BAY.front - 0.16],
      heading: 0,
      width: width - 0.36,
      height: BAY.height - 0.36,
      room: 0,
    })),
    rooms: { room: 0, halo: 0, porch: 0 },
    shining: { skylight: 0, shine: 0, screen: 0, beacon: 0, glow: 0 },
    outside: { room: 0, lamps: [0, lamps.length - 1] },
    door: doorway(DOOR),
  };
}

const LOADS = [
  { beds: 3, seed: 3 },
  { beds: 2, seed: 8 },
];

export const recipes: Recipe[] = LOADS.map(({ beds, seed }, i) => ({
  id: `clinic-${i}`,
  definition,
  seed,
  values: { beds, wear: 0.25, dust: 0.4, lit: 1 },
  footing: 'soil',
  describe,
}));
