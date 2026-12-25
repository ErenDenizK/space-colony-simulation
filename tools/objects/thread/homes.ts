/** Recipes for the homes that people build from what they find. See `objects/src/homes/`. */

import { Color, DoubleSide, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import type { HomeDescription, HomeModule } from '../../../objects/src/homes/description';
import type { BuiltWay } from '../../../objects/src/homes/versions';
import type { Doorway, ObjectLamp, Point } from '../../../src/view/objects/manifest.ts';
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

/** Height of the hips over the floor, and the highest step that somebody takes, in meters. */
const HIPS = 1.1;
const STEP = 0.38;
/** How finely the way to a door is felt out, and how long it may be, in meters. */
const FEEL = 0.05;
const LONGEST_WAY = 4.5;
/** A sill at the foot of a leaf is no floor. Only what lies this far before it is, in meters. */
const BEFORE_LEAF = 0.3;

/**
 * Where people go in. A design says only where the path begins, so this walks from there toward the
 * house, up its steps, until something stands in the way at the height of the hips.
 */
function doorwayOf(root: Object3D, [startX, , startZ]: Point, heading: number): Doorway {
  root.updateMatrixWorld(true);
  root.traverse((child) => {
    // A ray has to find the back of a leaf as well.
    if (child instanceof Mesh) for (const one of [child.material].flat()) one.side = DoubleSide;
  });
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const ray = new Raycaster();
  const from = (meters: number, y: number): Vector3 =>
    new Vector3(startX - sin * meters, y, startZ - cos * meters);
  const [down, on] = [new Vector3(0, -1, 0), new Vector3(-sin, 0, -cos)];
  const floors = [0];
  const standing = (): number => Math.min(...floors.slice(-1 - Math.round(BEFORE_LEAF / FEEL)));
  for (let gone = 0; gone < LONGEST_WAY; gone += FEEL) {
    const floor = floors.at(-1)!;
    ray.set(from(gone, standing() + HIPS), on);
    ray.far = FEEL;
    if (ray.intersectObject(root, true).length > 0) break;
    ray.set(from(gone + FEEL, floor + STEP), down);
    ray.far = 2 * STEP;
    // Between two steps there may be nothing at all.
    floors.push(ray.intersectObject(root, true)[0]?.point.y ?? floor);
  }
  const floor = standing();
  const way = (floors.length - 1) * FEEL;
  const edge = floors.findIndex((y) => y > floor - 0.05) * FEEL;
  return {
    at: [startX - sin * way, floor, startZ - cos * way],
    heading,
    floorMeters: way - edge,
    outMeters: way,
    inMeters: 0.8,
  };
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
        const about = describeHome(built, values, footing);
        const { door, ...rest } = about;
        const lamps = lampsOf(about);
        const [x, , z] = lamps.at(-1)!.at;
        // A wall that winds has its door on the slant, below a lamp. All others look ahead.
        const heading = wanted === 'strata' ? Math.atan2(door[0] - x, door[2] - z) : 0;
        const earth = Object.fromEntries(
          Object.entries(EARTH).filter(
            ([name]) => values.matter === 0 && built.root.getObjectByName(name),
          ),
        );
        return {
          ...rest,
          lamps,
          earth,
          door: doorwayOf(built.root as Object3D, door, heading),
          outside: { room: rest.lamps.at(-1)!.room, lamps: [DOOR_LAMP] },
        };
      },
    }),
  );
