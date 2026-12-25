/** Recipes for the homes that people build from what they find. See `objects/src/homes/`. */

import { Color } from 'three';
import type { HomeDescription, HomeModule } from '../../../objects/src/homes/description';
import type { BuiltWay } from '../../../objects/src/homes/versions';
import type { ObjectLamp } from '../../../src/view/objects/manifest.ts';
import { BROWN_LOAM } from '../../../src/view/objects/model.ts';
import { MADE_HOMES } from '../homes.ts';
import type { Recipe } from './recipe.ts';

/**
 * Soil that walls are drawn with. The picture puts the soil of the planet in its place, by the
 * share that `EARTH` gives. It is the color that the designs take where they know no planet.
 */
const LOAM = new Color(...BROWN_LOAM);
/**
 * How much of the color of a wall is that soil, by the name of its mesh. Rammed walls are little
 * else, and coils are bound with something pale.
 */
const EARTH = { strata: 0.8, shell: 0.2 };

/** In every home, the first lamp of the design hangs behind the window, and the next at the door. */
const DOOR_LAMP = 1;
/** The first lamps belong to one person each. */
const PEOPLE = 5;

/**
 * Some homes have a den with a window and no lamp. It gets the one of the last person, so that no
 * window stays dark for a whole life.
 */
function lampsOf({ lamps, windows }: HomeDescription): ObjectLamp[] {
  const lit = new Set(lamps.map(({ room }) => room));
  const den = windows.find(({ room }) => !lit.has(room));
  if (!den) return lamps;
  const { center, heading, room } = den;
  const at = [
    center[0] - Math.sin(heading) * 0.9,
    center[1] + 0.25,
    center[2] - Math.cos(heading) * 0.9,
  ] as const;
  return lamps.map((lamp, i) => (i === PEOPLE - 1 ? { at, room } : lamp));
}

/** All versions of one way to build that are worth their bytes. */
export const homeRecipes = (
  wanted: BuiltWay,
  { definition, describeHome }: HomeModule,
): Recipe[] =>
  MADE_HOMES.filter(({ way }) => way === wanted).map(
    ({ id, values, footing, seed }) => ({
      id,
      definition,
      seed,
      values,
      footing,
      soil: LOAM,
      describe: (built) => {
        const { door, ...rest } = describeHome(built, values, footing);
        const lamps = lampsOf({ door, ...rest });
        const earth = Object.fromEntries(
          Object.entries(EARTH).filter(
            ([name]) => values.matter === 0 && built.root.getObjectByName(name),
          ),
        );
        return {
          ...rest,
          lamps,
          earth,
          doorstep: door,
          outside: { room: rest.lamps.at(-1)!.room, lamps: [DOOR_LAMP] },
        };
      },
    }),
  );
