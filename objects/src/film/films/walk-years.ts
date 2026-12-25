import type { Film } from '../main';
import { enter, secondsTo, somebody, WORLDS } from './walk-one';

/**
 * One weight, three pasts: landed last week, five years here, and born here. On the light world
 * (`world=moon`, the default) or any other.
 */
export const film: Film = {
  seconds: 8,
  build: async (studio, query) => {
    const world = WORLDS[(query.get('world') ?? 'moon') as keyof typeof WORLDS];
    const cast = [
      somebody({ ageYears: 26, yearsHere: 0.02 }),
      somebody({ ageYears: 26, yearsHere: 5 }),
      somebody({ ageYears: 26, bornHere: true }),
    ];
    const walkers = await Promise.all(
      cast.map((self, i) =>
        enter(studio, self, world, { accent: i, seed: 3, line: [0, 0, 90, 0] }),
      ),
    );
    const apart = 2.5;
    studio.look([0, 1.3, 14.5], [0, 0.95, 0], 20, 7);
    const starts = walkers.map(({ journey }) => secondsTo(journey, 6));
    return (time) => {
      walkers.forEach(({ journey, show }, i) => {
        const from = starts[i]!;
        const a = journey.at(from).x;
        const b = journey.at(from + film.seconds).x;
        show(from + time, a + ((b - a) * time) / film.seconds - (i - 1) * apart);
      });
    };
  },
};
