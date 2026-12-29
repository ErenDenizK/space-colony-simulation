import type { Film } from '../main';
import { abreast, enter, secondsTo, somebody, WORLDS } from './walk-one';

/**
 * One weight, four pasts: landed last week, five years here, thirty years here, and born here. On the
 * light world (`world=moon`, the default) or any other. Under great weight `view=front` shows more: who has sore knees lurches.
 */
export const film: Film = {
  seconds: 8,
  build: async (studio, query) => {
    const world = WORLDS[(query.get('world') ?? 'moon') as keyof typeof WORLDS];
    const cast = [
      somebody({ ageYears: 26, yearsHere: 0.02 }),
      somebody({ ageYears: 26, yearsHere: 5 }),
      somebody({ ageYears: 56, yearsHere: 30 }),
      somebody({ ageYears: 26, bornHere: true }),
    ];
    const walkers = await Promise.all(
      cast.map((self, i) =>
        enter(studio, self, world, { accent: i, seed: 3, line: [0, 0, 90, 0] }),
      ),
    );
    const front = query.get('view') === 'front';
    const apart = front ? 1.8 : 2.3;
    studio.look([0, 2.5, 14.5], [0, 0.95, 0], 24, 7.5);
    return abreast(
      studio,
      walkers.map((walker, i) => ({
        walker,
        from: secondsTo(walker.journey, 6),
        atX: (i - 1.5) * apart,
      })),
      film.seconds,
      apart - 0.1,
      front,
    );
  },
};
