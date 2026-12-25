/** Homes for up to five people. */

import { FLOOR_METERS, HouseForm } from '../../../../objects/src/objects/house/form';
import { BAY_LAMP, DOOR_LAMP, LOCK_LAMP } from '../../../../objects/src/objects/house/crate';
import { definition } from '../../../../objects/src/objects/house/index';
import { planRoom } from '../../../../objects/src/objects/house/room';
import type { Point } from '../../../../src/view/objects/manifest.ts';
import type { ColonyObject } from '../../../../objects/src/contract';
import type { Description, Recipe } from '../recipe.ts';

/** Four shapes of a home, so that a street does not repeat one house. */
const SHAPES = [
  { bays: 6, windows: 1, seed: 1 },
  { bays: 4, windows: 2, seed: 5 },
  { bays: 7, windows: 2, seed: 8 },
  { bays: 5, windows: 1, seed: 11 },
];

function describe(_: ColonyObject, { values, footing }: Recipe): Description {
  const form = new HouseForm({ bays: values.bays!, windows: values.windows!, footing });
  const plan = planRoom(form);
  const shift = -((7.9 - form.lengthMeters) / 2 + (footing === 'deck' ? 0.33 : 0));
  const moved = (x: number, y: number, z: number): Point => [x + shift, y, z];
  return {
    lamps: [
      { at: moved(plan.lantern.x, plan.lantern.y - 0.1, plan.lantern.z), room: 0 },
      { at: moved(plan.bed - 3.6, 3.44, -0.06), room: 0 },
      { at: moved(plan.living - 1.2, 1.95, -1.1), room: 0 },
      { at: moved(plan.bed - 3.4, 1.9, -0.9), room: 0 },
      { at: moved(plan.living - 0.4, 1.7, 1), room: 0 },
      { at: moved(BAY_LAMP.x, BAY_LAMP.y, BAY_LAMP.z), room: 1 },
      { at: moved(LOCK_LAMP.x, LOCK_LAMP.y, LOCK_LAMP.z), room: 2 },
      { at: moved(DOOR_LAMP.x, DOOR_LAMP.y - 0.22, DOOR_LAMP.z - 0.1), room: 3 },
    ],
    windows: form.openings.map(({ center, width, height, side }) => ({
      center: moved(center.x, center.y, center.z),
      heading: side === 1 ? 0 : Math.PI,
      width,
      height,
      room: 0,
    })),
    stands: [
      { at: moved(plan.living - 2.05, FLOOR_METERS, 0.55), heading: 0.6, seated: false },
      { at: moved(plan.living - 0.55, FLOOR_METERS, 0.5), heading: -0.5, seated: false },
    ],
    rooms: { room: 0, bay: 1, lock: 2, porch: 3 },
    shining: { skylight: 0, lantern: 0, glow: 0 },
  };
}

export const recipes: Recipe[] = SHAPES.map(({ seed, ...shape }, i) => ({
  id: `house-${i}`,
  definition,
  seed,
  values: { ...shape, wear: 0.4, dust: 0.5, lit: 1 },
  footing: 'soil',
  describe,
}));
