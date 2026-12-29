import {
  BoxGeometry,
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  Raycaster,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import type { ColonyObject, Footing, ObjectDefinition } from '../src/contract';
import type { HomeModule } from '../src/homes/description';
import type { HomeDoorway } from '../src/homes/doorway';
import { homeVersions } from '../src/homes/versions';
import { hangOn, pushed, swingSeconds } from '../src/kit/moving-door';
import { createRandom } from '../src/kit/random';
import { PartBin } from '../src/kit/shapes';
import { SurfaceKit } from '../src/kit/surfaces';
import { greenhouseDoorway } from '../src/objects/greenhouse/door';
import { Hull } from '../src/objects/greenhouse/form';
import { definition as greenhouse } from '../src/objects/greenhouse/index';
import { houseDoorway } from '../src/objects/house/door';
import { definition as house } from '../src/objects/house/index';

/**
 * Whether people can walk into a home: its shut leaf is in their way, its open leaf is not, and they
 * stop before the back wall of the lock. Each design is walked with rays at the height of a chest.
 */
const modules = import.meta.glob<HomeModule>('../src/objects/home-*/index.ts', { eager: true });

interface Case {
  id: string;
  definition: ObjectDefinition;
  values: Record<string, number>;
  footing: Footing;
  doorwayOf: (built: ColonyObject, values: Record<string, number>) => HomeDoorway | undefined;
}

const crates: Case[] = [
  {
    ...{ id: 'house', definition: house, values: {}, footing: 'soil' },
    doorwayOf: ({ root }) => houseDoorway(root.position.x),
  },
  {
    ...{ id: 'greenhouse', definition: greenhouse, values: {}, footing: 'soil' },
    doorwayOf: (_, { length }) => greenhouseDoorway(new Hull(length!, 0)),
  },
];

/** One home of each way, by those who landed and by those who were born there. */
const ways = homeVersions()
  .filter(({ id }) => /(soil-|hull.*-)usual-1$/.test(id))
  .map(({ id, way, values, footing }): Case => {
    const { definition, describeHome } = modules[`../src/objects/home-${way}/index.ts`]!;
    const doorwayOf: Case['doorwayOf'] = (built, all) => describeHome(built, all, footing).door;
    return { id, definition, values, footing, doorwayOf };
  });

const CHEST_METERS = 1.25;
const SHOULDER_METERS = 0.2;

async function build({ definition, values: given, footing }: Case): Promise<{
  built: ColonyObject;
  values: Record<string, number>;
}> {
  const surfaces = new SurfaceKit(
    { worldDust: { value: new Color() }, worldDustiness: { value: 1 } },
    new MeshStandardMaterial(),
  );
  const values = Object.fromEntries(
    Object.entries(definition.parameters ?? {}).map(([key, { initial }]) => [
      key,
      given[key] ?? initial,
    ]),
  );
  const context = { surfaces, random: createRandom(7), nightness: 1, footing };
  const built = await definition.build(context, values);
  built.root.traverse((child) => {
    if (child instanceof Mesh) for (const m of [child.material].flat()) m.side = DoubleSide;
  });
  return { built, values };
}

/** Meters from a place on the way to the first thing before somebody who walks in. */
function freeFrom(root: Object3D, door: HomeDoorway, outMeters: number, side = 0): number {
  const [sin, cos] = [Math.sin(door.heading), Math.cos(door.heading)];
  const from = new Vector3(
    door.at[0] + sin * outMeters + cos * side,
    door.at[1] + (door.sillMeters ?? 0) + CHEST_METERS,
    door.at[2] + cos * outMeters - sin * side,
  );
  root.updateMatrixWorld(true);
  const ray = new Raycaster(from, new Vector3(-sin, 0, -cos), 0, 9);
  return ray.intersectObject(root, true)[0]?.distance ?? Infinity;
}

describe('doors of homes', () => {
  it('has a home of every way', () => expect(ways).toHaveLength(8));

  it.each([...crates, ...ways])(
    'of $id let people in',
    async (one) => {
      const { built, values } = await build(one);
      const door = one.doorwayOf(built, values)!;
      const motion = built.motions![door.motion]!;
      const before = 0.4;

      motion.pose(0);
      expect(freeFrom(built.root, door, before)).toBeLessThan(before + 0.3);

      motion.pose(motion.seconds);
      for (const side of [-SHOULDER_METERS, 0, SHOULDER_METERS])
        expect(freeFrom(built.root, door, before, side)).toBeGreaterThan(before + door.inMeters);
      // Behind an open door there is a room, and nobody looks through the house.
      expect(freeFrom(built.root, door, before)).toBeLessThan(before + 3);

      expect(motion.loops).toBe(false);
      expect(motion.seconds).toBeGreaterThan(1);
      expect(motion.seconds).toBeLessThan(4);
    },
    60_000,
  );

  it.each(crates)(
    'of $id: one is shut while the other opens',
    async (one) => {
      const { built, values } = await build(one);
      const { at, heading, sillMeters = 0 } = one.doorwayOf(built, values)!;
      const { door, inner } = built.motions!;
      const places = (): Map<string, number[]> => {
        const found = new Map<string, number[]>();
        built.root.updateMatrixWorld(true);
        built.root.traverse(({ uuid, matrixWorld }) => found.set(uuid, matrixWorld.toArray()));
        return found;
      };
      door!.pose(0);
      const shut = places();
      inner!.pose(0);
      expect(places()).toEqual(shut);
      inner!.pose(inner!.seconds);
      expect(places()).not.toEqual(shut);
      const outside = { motion: 'door', at, heading, sillMeters } as HomeDoorway;
      expect(freeFrom(built.root, outside, 0.4)).toBeLessThan(0.7);
      // Whichever played last, the first moment of the other puts everything back.
      door!.pose(0);
      expect(places()).toEqual(shut);
    },
    60_000,
  );
});

describe('moving a door', () => {
  it('takes longer the heavier the leaf is, and never swings past its end', () => {
    expect(swingSeconds(80, 1, 1.5)).toBeGreaterThan(swingSeconds(20, 1, 1.5));
    const way = Array.from({ length: 21 }, (_, i) => pushed(i / 20));
    expect([way[0], way[20], pushed(2)]).toEqual([0, 1, 1]);
    for (let i = 1; i < way.length; i += 1) expect(way[i]).toBeGreaterThan(way[i - 1]!);
  });

  it('leaves the parts where they were built', () => {
    const [root, parts] = [new Mesh(), new PartBin()];
    parts.add('leaf', new BoxGeometry(1, 2, 0.1).translate(3, 1, 2), new Color(1, 1, 1));
    const groups = { leaf: new MeshBasicMaterial() };
    const node = hangOn(root as never, parts, {
      name: 'hinge',
      pin: new Vector3(2.5, 0, 2),
      groups,
    });
    root.updateMatrixWorld(true);
    const mesh = node.children[0] as Mesh;
    mesh.geometry.computeBoundingBox();
    const middle = mesh.geometry.boundingBox!.getCenter(new Vector3());
    expect(mesh.localToWorld(middle).toArray()).toEqual([3, 1, 2]);
  });
});
