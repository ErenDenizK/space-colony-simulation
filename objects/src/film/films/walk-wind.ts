import type { Film } from '../main';
import { enter, secondsTo, somebody, WORLDS } from './walk-one';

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
    if (across) studio.look([14.5, 1.3, 0], [0, 0.92, 0], 20, 7);
    else studio.look([0, 1.3, 14.5], [0, 0.92, 0], 20, 7);
    const starts = walkers.map(({ journey }) => secondsTo(journey, 6));
    return (time) => {
      walkers.forEach(({ journey, show }, i) => {
        const from = starts[i]!;
        const a = journey.at(from).x;
        const b = journey.at(from + film.seconds).x;
        const mean = a + ((b - a) * time) / film.seconds;
        const place = (i - 1.5) * apart;
        if (across) show(from + time, mean, -place);
        else show(from + time, mean - place);
      });
    };
  },
};
