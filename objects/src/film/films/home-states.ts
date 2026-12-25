import { furnish, worldOf } from '../../objects/living/set';
import type { Film } from '../main';

/**
 * One value at a time, from left to right: well, tired and hungry, freezing, and old. The first
 * three are the same woman; `book=1` shows a reader instead of a mug.
 */
export const film: Film = {
  seconds: 12,
  build: async (studio, query) => {
    const isReader = query.get('book') === '1';
    const version = isReader ? 3 : 2;
    const eye = [0, 1.45, 5] as const;
    const world = worldOf(Number(query.get('g') ?? 9.81));
    const key = 5;
    const homes = [
      furnish(
        studio,
        [{ version, x: -1.65, z: 0, heading: 0.15, self: { key, ageYears: 37, tired: 0 } }],
        {
          world,
          celsius: 21,
          eye,
          seed: 8,
        },
      ),
      furnish(
        studio,
        [
          {
            version,
            x: -0.55,
            z: 0,
            heading: 0.08,
            self: { key, ageYears: 37, tired: 0.95, health: 0.45, morale: 0.15 },
          },
        ],
        { world, celsius: 17, eye, seed: 8 },
      ),
      furnish(
        studio,
        [
          {
            version: 5,
            x: 0.55,
            z: 0,
            heading: -0.08,
            self: { key, ageYears: 37, tired: 0.4, morale: 0.3 },
          },
        ],
        { world, celsius: 3, eye, seed: 8 },
      ),
      furnish(
        studio,
        [
          {
            version: isReader ? 14 : 13,
            x: 1.65,
            z: 0,
            heading: -0.15,
            self: { key, ageYears: 79, tired: 0.15 },
          },
        ],
        { world, celsius: 21, eye, seed: 8 },
      ),
    ];
    studio.look([0, 1.45, 7], [0, 0.86, 0], 20, 4);
    return (time) => homes.forEach(({ move }) => move(time));
  },
};
