/** The cleanest house of the town, with one long window. */

import { LAMPS } from '../../../../objects/src/objects/electronics-works/clean-room';
import { DOOR, SLIT } from '../../../../objects/src/objects/electronics-works/form';
import { definition } from '../../../../objects/src/objects/electronics-works/index';
import type { ColonyObject } from '../../../../objects/src/contract';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

/**
 * Small parts have to be told apart by their color, so the light is a true white. The scene
 * multiplies this with the warm color of its ordinary lamps, and this takes that warmth away. Many
 * lamps burn in this room, so each is weaker than a lamp at home.
 */
const WHITE = [0.32, 0.54, 1.3] as const;

const describe = (staffed: boolean) => ({ lamps = [] }: ColonyObject): Description => {
  const door = lamps[lamps.length - 1]!;
  return {
    lamps: [
      ...LAMPS.map((lamp) => ({ at: pointOf(lamp), room: 0, reach: 1, tint: WHITE })),
      // The door belongs to the same room, so that it is hardly ever dark there.
      { at: pointOf(door.position), room: 0 },
      { at: pointOf(door.position), room: 0 },
    ],
    windows: [
      {
        center: [SLIT.x, SLIT.y, SLIT.front - 0.16],
        heading: 0,
        width: SLIT.width - 0.36,
        height: SLIT.height - 0.3,
        room: 0,
      },
    ],
    rooms: { room: 0, porch: 0, ...(staffed ? { people: 0 } : {}) },
    shining: { shine: 0, cyan: 0, ember: 0, glow: 0 },
    outside: { room: 0, lamps: lamps.map((_, i) => i) },
    door: doorway(DOOR),
  };
};

const LOADS = [
  { people: 4, seed: 2 },
  { people: 3, seed: 7 },
];

/** With `staffed`, people sit at the benches. The scene shows that only while somebody works there. */
const version = (staffed: boolean) => (load: (typeof LOADS)[number], i: number): Recipe => ({
  id: `${staffed ? 'staffed-' : ''}electronics-works-${i}`,
  definition,
  seed: load.seed,
  values: { people: staffed ? load.people : 0, wear: 0.1, dust: 0.25, lit: 1 },
  footing: 'soil',
  describe: describe(staffed),
});

export const recipes: Recipe[] = [...LOADS.map(version(false)), ...LOADS.map(version(true))];
