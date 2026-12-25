import { furnish, worldOf } from '../../objects/living/set';
import type { Film } from '../main';

const WORLDS = [3.7, 9.81, 14.3];

/**
 * The same child and the same woman with a mug under 3.7, 9.8, and 14.3 m/s2, from left to right.
 * With `child=small` it is the small one with a rabbit, and `born=1` were all born there.
 */
export const film: Film = {
  seconds: 12,
  build: async (studio, query) => {
    const bornHere = query.get('born') === '1';
    const child = query.get('child') === 'small' ? 18 : 17;
    const homes = WORLDS.map((gravity, i) => {
      const x = (i - 1) * 2.05;
      const [near, far] = [
        furnish(
          studio,
          [
            {
              version: child,
              x: x + 0.45,
              z: 0,
              self: { key: 8, ageYears: child === 17 ? 10 : 5, bornHere, yearsHere: 4, tired: 0 },
            },
          ],
          { seed: 48, world: worldOf(gravity), celsius: 21, eye: [x, 1.4, 6] },
        ),
        furnish(
          studio,
          [
            {
              version: 2,
              x: x - 0.45,
              z: 0.1,
              heading: 0.25,
              self: { key: 5, ageYears: 38, bornHere, yearsHere: 4 },
              dyes: { top: 0x4e6152 },
            },
          ],
          { seed: 51, world: worldOf(gravity), celsius: 21, eye: [x, 1.4, 6] },
        ),
      ];
      return (time: number): void => {
        near.move(time);
        far.move(time);
      };
    });
    studio.look([0.1, 1.3, 9], [0.1, 0.95, 0], 21, 4.5);
    return (time) => homes.forEach((move) => move(time));
  },
};
