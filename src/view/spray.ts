/** Places above the surf where spray can fly up. The shader decides when it does. */

import { RandomStream } from '../core/random.ts';
import { coastAt, type Lay } from './shore.ts';
import { SHORE_STONES } from './shore-stones.ts';

/** Most puffs that can be in the air at once. */
export const SPRAY_PUFFS = 1800;
/** Puffs that fly up at each stone in the surf. */
const PUFFS_AT_STONE = 14;
/** Depth of the water where even the waves of a storm have broken, in meters. */
const DEEPEST = 9;

/**
 * Where each puff begins, drawn by lot from the water around a town: x, z, height above the sea, and
 * when waves arrive there, then the share of the waves and three numbers of its own. The first ones
 * belong to the stones that `pickStones` has picked, and hold the number of the stone and -1 instead.
 */
export function sprayPlaces(lay: Lay): {
  place: Float32Array<ArrayBuffer>;
  chance: Float32Array<ArrayBuffer>;
  count: number;
} {
  const place = new Float32Array(SPRAY_PUFFS * 4);
  const chance = new Float32Array(SPRAY_PUFFS * 4);
  const random = new RandomStream('spray');
  let count = 0;
  for (; count < SHORE_STONES * PUFFS_AT_STONE; count += 1) {
    place[count * 4] = count % SHORE_STONES;
    chance.set([-1, random.uniform(), random.uniform(), random.uniform()], count * 4);
  }
  for (let tries = 0; tries < SPRAY_PUFFS * 60 && count < SPRAY_PUFFS; tries += 1) {
    const reach = lay.half * 0.79;
    const [x, z] = [random.between(-reach, reach), random.between(-reach, reach)];
    const coast = coastAt(lay, x, z);
    if (!coast || coast.sea > -0.5 || coast.sea < -DEEPEST || coast.reach < 0.3) continue;
    place.set([x, z, coast.sea, coast.arrival], count * 4);
    chance.set([coast.reach, random.uniform(), random.uniform(), random.uniform()], count * 4);
    count += 1;
  }
  return { place, chance, count };
}
