/** Tanks in quilted coats, with one long window that shows how much water there is. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { DOOR, SIGHT } from '../../../../objects/src/objects/water-plant/form';
import { definition, SIGHT_LAMP } from '../../../../objects/src/objects/water-plant/index';
import { MELT_LAMP } from '../../../../objects/src/objects/water-plant/melter';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

/** Light that has passed through water. The scene multiplies it with the color of a warm lamp. */
const THROUGH_WATER = [0.12, 0.5, 1.1] as const;

function describe({ lamps = [] }: ColonyObject): Description {
  const [door, tap] = lamps;
  return {
    lamps: [
      { at: pointOf(SIGHT_LAMP), room: 0, tint: THROUGH_WATER },
      { at: pointOf(MELT_LAMP), room: 1, tint: [0.8, 0.55, 0.35] },
      { at: pointOf(door!.position), room: 2 },
      { at: pointOf(tap!.position), room: 2 },
    ],
    windows: [
      {
        center: [SIGHT.x, SIGHT.y, SIGHT.front - 0.16],
        heading: 0,
        width: SIGHT.width - 0.27,
        height: SIGHT.height - 0.27,
        room: 0,
      },
    ],
    rooms: { sight: 0, melt: 1, porch: 2 },
    shining: { water: 0, air: 0, warm: 1, glow: 2 },
    outside: { room: 2, lamps: [0, 1] },
    door: doorway(DOOR),
  };
}

const LOADS = [
  { level: 0.72, ice: 0.8, cans: 5, seed: 3 },
  { level: 0.42, ice: 0.35, cans: 3, seed: 8 },
];

export const recipes: Recipe[] = LOADS.map(({ seed, ...load }, i) => ({
  id: `water-plant-${i}`,
  definition,
  seed,
  values: { ...load, wear: 0.4, dust: 0.5, lit: 1 },
  footing: 'soil',
  describe,
}));
