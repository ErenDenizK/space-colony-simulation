/** Three tied balls, and the window behind which water becomes bubbles. */

import { CELL_LAMPS } from '../../../../objects/src/objects/oxygen-plant/cells';
import { DOOR, FRONT, WINDOW } from '../../../../objects/src/objects/oxygen-plant/form';
import { definition } from '../../../../objects/src/objects/oxygen-plant/index';
import type { ColonyObject } from '../../../../objects/src/contract';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

/** A little cooler than a lamp at home, because half of this light comes through water. */
const CLEAR = [0.6, 0.78, 1.15] as const;

function describe({ lamps = [] }: ColonyObject): Description {
  const door = lamps[0]!;
  return {
    lamps: [
      ...CELL_LAMPS.map((lamp) => ({ at: pointOf(lamp), room: 0, reach: 0.7, tint: CLEAR })),
      { at: pointOf(door.position), room: 0 },
      { at: pointOf(door.position), room: 0 },
    ],
    windows: [
      {
        center: [WINDOW.x, WINDOW.y, FRONT],
        heading: 0,
        width: WINDOW.width - 0.27,
        height: WINDOW.height - 0.27,
        room: 0,
      },
    ],
    rooms: { room: 0, porch: 0 },
    shining: { cells: 0, bubbles: 0, glow: 0 },
    outside: { room: 0, lamps: [0] },
    door: doorway(DOOR),
  };
}

const LOADS = [
  { fill: 2.45, bottles: 7, seed: 2 },
  { fill: 1.6, bottles: 3, seed: 6 },
];

export const recipes: Recipe[] = LOADS.map(({ seed, ...load }, i) => ({
  id: `oxygen-plant-${i}`,
  definition,
  seed,
  values: { ...load, wear: 0.35, dust: 0.45, lit: 1 },
  footing: 'soil',
  describe,
}));
