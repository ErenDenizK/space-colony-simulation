/** Where ore becomes metal: the strongest light among the works. */

import { DOOR, FRONT, MOUTH } from '../../../../objects/src/objects/foundry/form';
import { LAMPS } from '../../../../objects/src/objects/foundry/hearth';
import { definition } from '../../../../objects/src/objects/foundry/index';
import type { ColonyObject } from '../../../../objects/src/contract';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

/** Next to an ordinary warm lamp, molten metal is far redder, and brighter. */
const FIRE = [2.7, 1.12, 0.27] as const;
/**
 * The mouth is as wide as three windows, and the scene limits the light of each. Molten metal is
 * far brighter than a lamp, so each of them counts twice on the ground in front.
 */
const PANES = 3;

function describe({ lamps = [] }: ColonyObject): Description {
  const door = lamps[1]!;
  return {
    lamps: [
      ...LAMPS.map((lamp) => ({ at: pointOf(lamp), room: 0, reach: 0.6, tint: FIRE })),
      // The door belongs to the same shift, so that it is never dark while the fire burns.
      { at: pointOf(door.position), room: 0 },
      { at: pointOf(door.position), room: 0 },
    ],
    windows: Array.from({ length: 2 * PANES }, (_, i) => ({
      center: [MOUTH.x + (((i % PANES) + 0.5) / PANES - 0.5) * MOUTH.width, MOUTH.y, FRONT] as const,
      heading: 0,
      width: MOUTH.width / PANES,
      height: MOUTH.height,
      room: 0,
    })),
    rooms: { room: 0, porch: 0 },
    shining: { melt: 0, hot: 0, ember: 0, glow: 0 },
    outside: { room: 0, lamps: [0, 1] },
    door: doorway(DOOR),
  };
}

const LOADS = [
  { ore: 0.9, stock: 0.85, ride: 0.55, seed: 4 },
  { ore: 0.35, stock: 0.4, ride: 0.12, seed: 9 },
];

export const recipes: Recipe[] = LOADS.map(({ seed, ...load }, i) => ({
  id: `foundry-${i}`,
  definition,
  seed,
  values: { ...load, wear: 0.7, dust: 0.55, lit: 1 },
  footing: 'soil',
  describe,
}));
