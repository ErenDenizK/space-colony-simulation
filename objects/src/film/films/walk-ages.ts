import type { Film } from '../main';
import { enter, secondsTo, somebody, WORLDS } from './walk-one';

/**
 * One world, five people: a child who was born here, a grown person, an old one, a worn-out one, and
 * the same worn-out one catching breath. Mars unless the query says `world=`.
 */
export const film: Film = {
  seconds: 7,
  build: async (studio, query) => {
    const world = WORLDS[(query.get('world') ?? 'mars') as keyof typeof WORLDS];
    const cast = [
      somebody({ key: 12, ageYears: 9, bornHere: true, suitKilograms: 18, morale: 0.9, tired: 0 }),
      somebody({ key: 3 }),
      somebody({ key: 8, female: true, ageYears: 82, yearsHere: 30 }),
      somebody({ key: 5, tired: 0.95, morale: 0.3 }),
    ];
    const walkers = await Promise.all(
      cast.map((self, i) => enter(studio, self, world, { accent: i % 4, seed: i + 1 })),
    );
    // The last one again, from the moment when they bend over to rest.
    const spent = await enter(studio, cast[3]!, world, { accent: 3, seed: 4 });
    let pause = 0;
    for (let t = 6; t < spent.journey.seconds - 9; t += 0.1) {
      const { speed, pose } = spent.journey.at(t);
      if (speed < 0.05 && pose.chestTurn[0] > 0.8) {
        pause = t - 2;
        break;
      }
    }
    const apart = 1.7;
    studio.look([0, 1.3, 14.5], [0, 0.92, 0], 20, 7);
    const starts = walkers.map(({ journey }) => secondsTo(journey, 6));
    const rest = spent.journey.at(pause + 2).x;
    return (time) => {
      walkers.forEach(({ journey, show }, i) => {
        const from = starts[i]!;
        const a = journey.at(from).x;
        const b = journey.at(from + film.seconds).x;
        show(from + time, a + ((b - a) * time) / film.seconds - (i - 2) * apart);
      });
      spent.show(pause + time, rest - 2 * apart);
    };
  },
};
