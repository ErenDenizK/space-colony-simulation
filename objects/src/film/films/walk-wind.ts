import type { Film } from '../main';
import { abreast, enter, secondsTo, somebody, WORLDS } from './walk-one';

/**
 * Wind that comes from the right, against the chest. From left to right: calm air, the wind of an
 * ordinary day, a storm in the same dense air, and a storm of 30 m/s in the thin air of Mars, which
 * moves nobody. `side=1` lets it blow across the way, seen from the front.
 */
export const film: Film = {
  seconds: 8,
  build: async (studio, query) => {
    const { trappist, mars } = WORLDS;
    const across = query.get('side') === '1';
    // In the picture from the front the wind blows from the left to the right.
    const windHeading = across ? Math.PI : -Math.PI / 2;
    const skies = [
      { ...trappist, windSpeed: 0 },
      { ...trappist, windSpeed: 9 },
      { ...trappist, storm: 0.6 },
      { ...mars, windSpeed: 30 },
    ].map((sky) => ({ ...sky, windHeading }));
    const walkers = await Promise.all(
      skies.map((world, i) => enter(studio, somebody(), world, { accent: i, seed: 3 })),
    );
    const apart = across ? 1.9 : 2.1;
    studio.look([0, 2.5, 14.5], [0, 0.92, 0], 20, 7);
    return abreast(
      studio,
      walkers.map((walker, i) => ({
        walker,
        from: secondsTo(walker.journey, 6),
        atX: (i - 1.5) * apart,
      })),
      film.seconds,
      apart - 0.1,
      across,
    );
  },
};
