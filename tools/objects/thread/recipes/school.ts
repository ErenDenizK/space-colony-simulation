/** The place that belongs to everybody. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { LAMPS } from '../../../../objects/src/objects/school/classroom';
import { DOOR, SHOW, SHOW_MIDDLE } from '../../../../objects/src/objects/school/form';
import { GLOBE } from '../../../../objects/src/objects/school/lantern';
import { EDGE_LAMP } from '../../../../objects/src/objects/school/show';
import { definition } from '../../../../objects/src/objects/school/index';
import { doorway, pointOf, type Description, type Recipe } from '../recipe.ts';

/** Lamps outside the classroom are weaker, because part of their light counts in there as well. */
const FAR = [0.6, 0.6, 0.6] as const;

function describe({ lamps = [] }: ColonyObject): Description {
  const door = lamps[1]!;
  return {
    // Each lamp burns on its own, and all of them count for the window, the lantern, and the door.
    // So the place that belongs to everybody is hardly ever dark.
    lamps: [
      ...LAMPS.map((lamp) => ({ at: pointOf(lamp), room: 0, reach: 0.8 })),
      { at: pointOf(LAMPS[0]!.clone().setX(SHOW.x)), room: 0, reach: 1.6 },
      { at: pointOf(EDGE_LAMP.clone().setZ(SHOW.front - 1.6)), room: 0, reach: 1.6 },
      { at: pointOf(GLOBE), room: 0, tint: FAR },
      { at: pointOf(GLOBE), room: 0, tint: FAR },
      { at: pointOf(door.position), room: 0, tint: FAR },
      { at: pointOf(door.position), room: 0, tint: FAR },
    ],
    windows: [
      {
        center: [SHOW.x, SHOW_MIDDLE, SHOW.front - 0.27],
        heading: 0,
        width: SHOW.width - 0.5,
        height: SHOW.top - SHOW.bottom - 0.5,
        room: 0,
      },
      { center: [GLOBE.x, GLOBE.y, GLOBE.z + 1.2], heading: 0, width: 2.2, height: 1.9, room: 0 },
    ],
    rooms: { room: 0, pictures: 0, lookout: 0, porch: 0 },
    shining: { glow: 0, shine: 0, skylight: 0, globe: 0 },
    outside: { room: 0, lamps: [1] },
    door: doorway(DOOR),
  };
}
const LOADS = [
  { straps: 27, seed: 4 },
  { straps: 24, seed: 9 },
];

export const recipes: Recipe[] = LOADS.map(({ straps, seed }, i) => ({
  id: `school-${i}`,
  definition,
  seed,
  values: { straps, wear: 0.4, dust: 0.45, lit: 1 },
  footing: 'soil',
  describe,
}));
