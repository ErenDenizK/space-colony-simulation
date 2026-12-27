import type { Film } from '../main';
import { abreast, enter, secondsTo, somebody, WORLDS } from './walk-one';

/**
 * The same person on seven worlds, from the weakest gravity to the strongest. Everybody is seen by a
 * camera of their own that moves at their mean speed, so nothing but the walk tells them apart. The lines on the
 * ground are a meter apart.
 */
export const film: Film = {
  seconds: 6,
  build: async (studio) => {
    const names = ['moon', 'thick', 'mars', 'windy', 'trappist', 'dark', 'giant'] as const;
    const walkers = await Promise.all(
      names.map((name, i) => enter(studio, somebody(), WORLDS[name], { accent: i % 4, seed: 3 })),
    );
    const apart = 1.6;
    const middle = ((names.length - 1) / 2) * apart;
    studio.look([0, 2.5, 14.5], [0, 0.92, 0], 25, 7.5);
    return abreast(
      studio,
      walkers.map((walker, i) => ({
        walker,
        from: secondsTo(walker.journey, 6),
        atX: i * apart - middle,
      })),
      film.seconds,
      apart - 0.1,
    );
  },
};
