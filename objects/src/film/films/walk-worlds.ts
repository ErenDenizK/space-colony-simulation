import type { Film } from '../main';
import { enter, secondsTo, somebody, WORLDS } from './walk-one';

/**
 * The same person on seven worlds, from the weakest gravity to the strongest. Everybody is seen by a
 * camera of their own that moves at their mean speed, so nothing but the walk tells them apart.
 */
export const film: Film = {
  seconds: 6,
  build: async (studio) => {
    const names = ['moon', 'thick', 'mars', 'windy', 'trappist', 'dark', 'giant'] as const;
    const walkers = await Promise.all(
      names.map((name, i) => enter(studio, somebody(), WORLDS[name], { accent: i % 4, seed: 3 })),
    );
    const apart = 1.45;
    const middle = ((names.length - 1) / 2) * apart;
    studio.look([0, 1.3, 14.5], [0, 0.92, 0], 22.5, 7);
    const starts = walkers.map(({ journey }) => secondsTo(journey, 6));
    return (time) => {
      walkers.forEach(({ journey, show }, i) => {
        const from = starts[i]!;
        const a = journey.at(from);
        const b = journey.at(from + film.seconds);
        const mean = a.x + ((b.x - a.x) * time) / film.seconds;
        show(from + time, mean - (i * apart - middle));
      });
    };
  },
};
