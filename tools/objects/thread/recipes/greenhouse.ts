/** Greenhouses. Their crops grow behind clear film, and lamps feed them by night. */

import type { ColonyObject } from '../../../../objects/src/contract';
import { greenhouseDoorway, lockLamp } from '../../../../objects/src/objects/greenhouse/door';
import { Hull } from '../../../../objects/src/objects/greenhouse/form';
import { definition } from '../../../../objects/src/objects/greenhouse/index';
import { pointOf, type Description, type Recipe } from '../recipe.ts';

/**
 * The page lets the lamps of a greenhouse burn low, because the star shines on its beds as well. No
 * star gets into the lock, so its lamp is about as bright as one at the door of a home.
 */
const LOCK_TINT = [6, 6, 6] as const;

function describe({ lamps }: ColonyObject, { values }: Recipe): Description {
  const hull = new Hull(values.length!, 0);
  const beds = lamps!.slice(0, 5);
  const [left, right] = [beds[2]!.position.x, beds[0]!.position.x];
  const middle = (left + right) / 2;
  const reach = (right - left) / 2 + 0.6;
  const door = lamps!.at(-1)!.position;
  // Light that plants can use is whiter than that of a lamp at home.
  const tint = [1, 1.18, 1.5] as const;
  return {
    lamps: [
      { at: [middle, 2.35, 0.36], room: 0, reach, tint },
      { at: pointOf(lockLamp(hull)), room: 2, tint: LOCK_TINT },
      { at: pointOf(door), room: 1 },
    ],
    windows: [
      { center: [middle, 1.3, 2.1], heading: 0, width: 2 * reach, height: 1.5, room: 0 },
      { center: [middle, 1.5, -2.4], heading: Math.PI, width: 2 * reach, height: 1, room: 0 },
      { center: [door.x + 0.3, 1.5, door.z], heading: Math.PI / 2, width: 1.5, height: 2, room: 1 },
    ],
    clear: [0, 1],
    rooms: { room: 0, plants: 0, porch: 1, lock: 2, 'inner-left': 2, 'inner-right': 2, 'film inner': 0, 'film outer': 0 },
    shining: { glow: 0 },
    door: greenhouseDoorway(hull),
    outside: { room: 1, lamps: [5] },
  };
}

const make = (id: string, seed: number, length: number, blanket: number, growth: number): Recipe => ({
  id,
  definition,
  seed,
  values: { length, blanket, growth, wear: 0.35, dust: 0.35, lit: 1 },
  footing: 'soil',
  describe,
});

export const recipes: Recipe[] = [
  make('greenhouse-0', 1, 10, 0.25, 0.95),
  make('greenhouse-1', 3, 10, 0.45, 0.6),
];
