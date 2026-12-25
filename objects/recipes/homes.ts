import { Box3, type Matrix4, Mesh, type Object3D, Vector3 } from 'three';
import type { ColonyObject, Footing, ObjectDefinition, ParameterValues } from '../src/contract';
import type { HomeDescription, HomeModule, Point } from '../src/homes/description';
import { homeVersions, type BuiltWay } from '../src/homes/versions';

/** The shape of `Doorway` in `src/view/objects/manifest.ts`. */
export interface HomeDoorway {
  motion: string;
  at: Point;
  heading: number;
  floorMeters: number;
  outMeters: number;
  inMeters: number;
}

/** The shape of `Recipe` in `tools/objects/thread/recipe.ts`, as far as a home needs it. */
export interface HomeRecipe {
  id: string;
  definition: ObjectDefinition;
  seed: number;
  values: ParameterValues;
  footing: Footing;
  describe: (built: ColonyObject) => Omit<HomeDescription, 'door'> & { door?: HomeDoorway };
}

/** Steps and ramps go this far out for each meter that they climb. */
const RUN = 1.5;

/**
 * The way through a door, from its leaf and from where the path meets the ground. A home has none
 * without a leaf that moves, or where stairs lead aside: people here walk straight out of a door.
 */
export function doorwayOf({ root, motions }: ColonyObject, path: Point): HomeDoorway | undefined {
  const { door } = motions ?? {};
  if (!door) return undefined;
  const places = (moment: number): Map<Object3D, Matrix4> => {
    door.pose(moment);
    root.updateMatrixWorld(true);
    const found = new Map<Object3D, Matrix4>();
    root.traverse((part) => part instanceof Mesh && found.set(part, part.matrixWorld.clone()));
    return found;
  };
  // Whatever stands elsewhere once the door is open belongs to its leaf.
  const open = places(door.seconds);
  const box = new Box3();
  for (const [part, place] of places(0))
    if (!open.get(part)!.equals(place)) box.expandByObject(part, true);
  if (box.isEmpty()) return undefined;
  const middle = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const [ahead, aside] = [path[2] - middle.z, path[0] - middle.x];
  // A leaf is flat, so it faces along its thin side, toward the path.
  const front = size.z < size.x;
  const heading = front ? (ahead < 0 ? Math.PI : 0) : (Math.sign(aside) * Math.PI) / 2;
  const outMeters = Math.max(0.6, Math.abs(front ? ahead : aside));
  const climb = Math.max(0, box.min.y - path[1]);
  if (climb > outMeters) return undefined;
  return {
    motion: 'door',
    at: [middle.x, box.min.y, middle.z],
    heading,
    floorMeters: Math.max(0.3, outMeters - climb * RUN),
    outMeters,
    inMeters: 1.1,
  };
}

/** All versions of one way to build. Each way has a file of its own, so that it is made alone. */
export const recipesFor = (way: BuiltWay, { definition, describeHome }: HomeModule): HomeRecipe[] =>
  homeVersions()
    .filter((version) => version.way === way)
    .map(({ id, values, footing, seed }) => ({
      id,
      definition,
      seed,
      values,
      footing,
      describe: (built) => {
        const { door: path, ...rest } = describeHome(built, values, footing);
        const door = doorwayOf(built, path);
        return door ? { ...rest, door } : rest;
      },
    }));
