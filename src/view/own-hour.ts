/**
 * The hour of a world: where its light stands when somebody comes for the first time, and how it goes on.
 *
 * Every world used to open at one dusk. But air decides how long light stays after a star has set, dust and
 * clouds decide how much of it ever arrives, and a giant may take it away at noon. So the same height of the
 * star is a blue evening here, a black picture there, and a flat one elsewhere. This looks for the hour at
 * which lamps and sky are about equally strong, which is when a photographer would come.
 */

import { clamp, lerp, smoothstep } from '../core/math.ts';
import type { PlanetParameters } from '../core/planet/parameters.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import { lightAtSite } from './air.ts';
import { horizonFrom, lastLightOn, type Watcher } from './last-light.ts';
import { luxOf } from './lid.ts';
import { eclipseClock, starDirection, trueDirection } from './sky.ts';
import type { WorldData } from './world.ts';

const sineOf = (degrees: number): number => Math.sin((degrees * Math.PI) / 180);

/**
 * Heights of the star at which a world opens, in degrees (chosen by eye, see `docs/look/light.md`). In clean
 * air, the sky goes on after the star has set. Dust glows most around a star that is still up. Without air,
 * nothing is left once it has set, so the last of it has to lie on the ground.
 */
const OPENS = { clean: -5, dusty: 3, airless: 2 } as const;
/** Depth of dust between which its glow takes over from the blue of clean air. Smog counts as well. */
const DUST = { from: 0.15, to: 0.55 } as const;
/** Light that the sky alone gives, as a share of the light at noon, between which a world has a dusk. */
const DUSK = { none: 1e-5, whole: 1e-3 } as const;
/**
 * Level ground gets at least so many lux, or the picture would be black. Where a faint star or thick smog
 * never give that much, the star stands as high as it may. Lamps stand out against it, see `lid.ts`.
 */
const LEAST_LUX = 120;
/** No world opens with its star higher than this, in degrees, or it would be no evening. */
const HIGHEST = 19;

/**
 * Without air, nothing but the last of the star lights the land, so so much of what is in view still has it.
 * The rest lies in the dark, where lamps are seen.
 */
const LAST_LIGHT = { share: 0.3 } as const;
/** In dust, the star goes down to the ridge: so far above it, and not higher than this, all in degrees. */
const ON_RIDGE = { above: 1, highest: 9 } as const;

/** What the hour of a world follows from. */
export interface Place {
  parameters: PlanetParameters;
  facts: PlanetFacts;
  world: Pick<WorldData, 'look' | 'air'>;
  /** The eye on its hill, or null where nobody knows the land. */
  watcher: Watcher | null;
  /** Whether a giant stands in the picture from that hill. */
  seesGiant: boolean;
}

/** Whether a star rises and sets there. Everywhere else, no hour differs from another. */
export const hasHours = ({ parameters, facts }: Pick<Place, 'parameters' | 'facts'>): boolean =>
  facts.star !== null && !parameters.tidallyLocked;

/** How much light the sky still gives once the star has set, from 0 without air to 1. */
function duskOf({ look, air }: Place['world']): number {
  const { sky } = lightAtSite(look, air, look.floatHeight, sineOf(OPENS.clean));
  return smoothstep(Math.log(DUSK.none), Math.log(DUSK.whole), Math.log(sky[1] + 1e-12));
}

/**
 * The hour at which a world opens, from 0 at midnight to 1. It is an evening, because people are up then and
 * their windows are lit, or an eclipse. Null where no star rises and sets.
 */
export function openingClock(place: Place): number | null {
  const { parameters, facts, world, watcher } = place;
  if (!hasHours(place)) return null;
  const { look, air } = world;
  const dusk = duskOf(world);
  const eclipse = eclipseClock(parameters, facts);
  // Under a black sky, the giant before the star is a ring of fire. In air, it would only be a dark day.
  if (place.seesGiant && eclipse !== null && dusk < 0.5) return eclipse;
  const noon = trueDirection(parameters, facts, 0.5).y;
  // At an equinox, the height of a star falls from that of noon as the cosine of the hour.
  const clockAt = (at: number): number =>
    0.5 + Math.acos(clamp(at / Math.max(noon, 1e-6), -1, 1)) / (2 * Math.PI);
  const towardAt = (at: number): number => {
    const { x, z } = trueDirection(parameters, facts, clockAt(at));
    return Math.atan2(x, z);
  };

  let airless = sineOf(OPENS.airless);
  let dusty = sineOf(OPENS.dusty);
  const dust = smoothstep(DUST.from, DUST.to, facts.site.hazeAbove);
  if (watcher && dusk < 1) {
    const last = lastLightOn(watcher, towardAt(airless), LAST_LIGHT.share);
    airless = clamp(last, airless, sineOf(HIGHEST));
  }
  if (watcher && dust > 0) {
    const { x, y, z } = watcher;
    const ridge = horizonFrom(watcher, [x, y, z], towardAt(dusty));
    dusty = clamp(ridge + sineOf(ON_RIDGE.above), dusty, sineOf(ON_RIDGE.highest));
  }
  let sine = Math.min(noon, lerp(airless, lerp(sineOf(OPENS.clean), dusty, dust), dusk));
  // The picture lets a star sink faster than it does, so the light is asked for where it has it.
  const isBlack = (at: number): boolean =>
    luxOf(look, air, starDirection(parameters, facts, clockAt(at)).y, 0, 1) < LEAST_LUX;
  const most = Math.min(noon, sineOf(HIGHEST));
  while (sine < most && isBlack(sine)) sine = Math.min(most, sine + 0.01);
  return clockAt(sine);
}
