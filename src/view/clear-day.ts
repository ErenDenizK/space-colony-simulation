/**
 * A day on which a town can be seen. The weather over it follows from the day, so the first view of a
 * world may be a gray deck. Whoever has not asked for a day is shown one close by on which the sky is open.
 */

import type { PlanetFacts } from '../core/planet/physics.ts';
import { openToward } from './clouds.ts';
import type { Vector } from './terrain.ts';
import { knownStorms, stormDepthOn, type StormRecord } from './weather.ts';
import { coursesOver, WeatherField } from './weather-field.ts';
import { rankOf } from './weather-ranks.ts';
import type { WorldData } from './world.ts';

/** Days between two looks at the sky. Clouds need about half a day to pass. */
const STEP = 0.25;
/**
 * Share of the sky in the picture that has to be open. In 24 pictures of three worlds, Maren was gray below
 * 0.12 and showed its giant and its stars above 0.68. How much light of the star came through said nothing.
 */
const CLEAR = 0.5;
/** A storm of dust or cloud that is deeper than this can be seen from the town. */
const CALM = 0.05;
/**
 * What of the sky the eye sees that looks over the town from its hill: so far to both sides, in radians,
 * and from the hills up to the edge of the picture, as sines. The rest of the sky counts for nothing, because
 * a deck in front of an eye is gray even where the sky behind it is open.
 */
const PICTURE = {
  aside: [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6],
  up: [0.1, 0.2, 0.32, 0.45],
} as const;
const looksAlong = (heading: number): Vector[] =>
  PICTURE.up.flatMap((up) =>
    PICTURE.aside.map((aside): Vector => {
      const flat = Math.sqrt(1 - up * up);
      return [Math.sin(heading + aside) * flat, up, Math.cos(heading + aside) * flat];
    }),
  );

/** What the sky over a town follows from. */
export interface Sky {
  world: Pick<WorldData, 'look' | 'clouds'>;
  facts: PlanetFacts;
  /** The luck of the colony. */
  seed: number;
  record: StormRecord;
  /** Where the eye looks from its hill, as an angle around y. See `ShownColony.outlook`. */
  heading: number;
}

/** How open the sky in the picture is on a day, from 0 to 1. */
export function opennessOn(
  { world: { look, clouds }, facts, seed, record, heading }: Sky,
  day: number,
): number {
  // Whoever lives in the clouds has none above.
  if (!clouds || look.floatHeight > 0) return 1;
  const { kind, ranks } = clouds;
  const courses = coursesOver(kind, facts, seed, knownStorms(look, record, day), day);
  const field = new WeatherField({ ...kind, key: [...kind.key, seed] }, day, courses, ranks);
  const { east, up, south } = field.town;
  const rankAt = ([x, y, z]: Vector): number => {
    const along = (axis: 0 | 1 | 2): number => east[axis] * x + up[axis] * y + south[axis] * z;
    return rankOf(field.normalAt([along(0), along(1), along(2)]));
  };
  const looks = looksAlong(heading);
  return looks.reduce((sum, toward) => sum + openToward(rankAt, look, toward), 0) / looks.length;
}

const isClear = (sky: Sky, day: number): boolean =>
  stormDepthOn(sky.record, day) <= CALM && opennessOn(sky, day) >= CLEAR;

/** The first clear day from one day on, or that day itself if there is none within so many days. */
export function clearDayFrom(sky: Sky, day: number, within: number): number {
  for (let later = 0; later <= within; later += STEP)
    if (isClear(sky, day + later)) return day + later;
  return day;
}
