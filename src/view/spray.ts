/** Places above the surf where spray can fly up. The shader decides when it does. */

import { RandomStream } from '../core/random.ts';
import { coastAt, type Lay } from './shore.ts';
import { SHORE_STONES } from './shore-stones.ts';

/** Most puffs that can be in the air at once. */
export const SPRAY_PUFFS = 1800;
/** Puffs that fly up at each stone in the surf. */
const PUFFS_AT_STONE = 14;
/** Most puffs that fly up at cliffs. */
const PUFFS_AT_CLIFFS = 420;
/** Depth of the water where even the waves of a storm have broken, in meters. */
const DEEPEST = 9;

/**
 * Where each puff begins, drawn by lot from the water around a town: x, z, height above the sea, and
 * when waves arrive there, then the share of the waves and three numbers of its own. The first ones
 * belong to the stones that `pickStones` has picked, and hold the number of the stone and -1 instead.
 * Where a wave hits a cliff, 2 is added to the share.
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
  const cliffs = cliffFeet(lay);
  for (let i = Math.min(cliffs.length, PUFFS_AT_CLIFFS); i > 0; i -= 1) {
    const [x, z] = random.pick(cliffs);
    const at = [x + random.between(-1.5, 1.5), z + random.between(-1.5, 1.5)] as const;
    const coast = coastAt(lay, ...at)!;
    place.set([...at, Math.min(coast.sea, -0.5), coast.arrival], count * 4);
    chance.set([coast.reach + 2, random.uniform(), random.uniform(), random.uniform()], count * 4);
    count += 1;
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

/** Places where deep water meets steep land, in meters. */
function cliffFeet(lay: Lay): [number, number][] {
  const feet: [number, number][] = [];
  const step = (2 * lay.half) / lay.size;
  const last = lay.half * 0.78;
  for (let z = -last; z < last; z += step)
    for (let x = -last; x < last; x += step) {
      const coast = coastAt(lay, x, z)!;
      if (coast.sea > -0.8 || coast.sea < -DEEPEST || coast.reach < 0.3) continue;
      const beside = [
        [step, 0],
        [-step, 0],
        [0, step],
        [0, -step],
      ].some(([dx, dz]) => coastAt(lay, x + dx!, z + dz!)!.sea > 0.8);
      if (beside) feet.push([x, z]);
    }
  return feet;
}
