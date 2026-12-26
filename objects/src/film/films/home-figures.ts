import { furnish, worldOf } from '../../objects/living/set';
import { FIGURE_COUNT, sitterOf } from '../../objects/living/figures';
import type { Film } from '../main';

/**
 * All twenty figures at home, each busy with its own things. Options: `only=2,3` for some of them,
 * `g` for the weight in m/s2, `turn` for the side that is seen in degrees, `near` for a closer eye,
 * `tired`, `celsius`, `age`, `years` on this world, `born=1` for those who were born there, `wind`
 * outside in m/s, and `high` for the height that is looked at.
 */
export const film: Film = {
  seconds: 12,
  build: async (studio, query) => {
    const number = (name: string, otherwise: number): number =>
      Number(query.get(name) ?? otherwise);
    const only = query.get('only')?.split(',').map(Number);
    const list = only ?? Array.from({ length: FIGURE_COUNT }, (_, i) => i);
    const columns = Math.min(number('columns', 7), list.length);
    const rows = Math.ceil(list.length / columns);
    const turn = (number('turn', 14) * Math.PI) / 180;
    const households = list.map((version, i) => {
      const { life } = sitterOf(version);
      const age = life.build.startsWith('old') ? 74 : life.build === 'child' ? 10 : 5;
      const isChild = life.build.includes('child');
      return furnish(
        studio,
        [
          {
            version,
            x: ((i % columns) - (columns - 1) / 2) * 1.15,
            z: -Math.floor(i / columns) * 1.7,
            heading: turn,
            self: {
              ageYears: number('age', isChild || age === 74 ? age : 36),
              tired: number('tired', 0.1),
              yearsHere: number('years', 6),
              bornHere: number('born', 0) === 1,
            },
          },
        ],
        {
          world: { ...worldOf(number('g', 9.81)), windSpeed: number('wind', 0) },
          celsius: number('celsius', life.doing === 'cold' ? 8 : 21),
          eye: [0, 1.5, 6],
          seed: version + 1,
        },
      );
    });
    const { aspect } = studio.camera;
    const wide = Math.max(columns * 1.15, (rows * 1.1 + 1.2) * aspect) * number('near', 1);
    const away = 7;
    const fov = (Math.atan(wide / 2 / away / aspect) * 360) / Math.PI;
    const middle = number('high', 0.85);
    const steep = rows > 1 ? 3.6 : 1.5;
    studio.look([0, steep, away], [0, middle, rows > 1 ? -1.6 : 0], fov, wide);
    return (time) => households.forEach(({ move }) => move(time));
  },
};
