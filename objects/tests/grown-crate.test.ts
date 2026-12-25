import {
  Box3,
  Color,
  DoubleSide,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Raycaster,
  Vector3,
} from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { FINISH } from '../../src/view/objects/model';
import { AT, readObject, STRIDE } from '../../tools/objects/thread/raw';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { definition, describeGrown } from '../src/objects/grown-crate';
import { DOORWAY, houseTop, shiftOf, WORLD } from '../src/objects/grown-crate/site';
import { definition as house } from '../src/objects/house';
import { HouseForm } from '../src/objects/house/form';

/**
 * Whether the picture can lay the additions over a house. Everything is built in plain Node and
 * read with the tool's own reader. The houses are those of the page, with their seeds, from
 * `tools/objects/thread/recipes/house.ts`.
 */
const SHAPES = [
  { bays: 6, windows: 1, seed: 27 },
  { bays: 4, windows: 2, seed: 50 },
  { bays: 7, windows: 2, seed: 53 },
  { bays: 5, windows: 1, seed: 29 },
  { bays: 6, windows: 2, seed: 81 },
  { bays: 5, windows: 2, seed: 73 },
];
const MOST_TRIANGLES = 90_000;
const MOST_MESHES = 8;
const MOST_SECONDS = 3;
/** The space that a settlement keeps free for a house. */
const MOST_WIDTH = 15;
const MOST_DEPTH = 11;
/** Where the eye ends, seen from the middle of the window, in meters. */
const EYE = new Vector3(0.88, 0.15, 3.7);
/** The page builds its houses on soil, on decks too, so world 3 has to fit both. */
const cases = SHAPES.flatMap((shape) =>
  Object.entries(WORLD).flatMap(([name, world]) =>
    [1, 2].map((stage) => ({ ...shape, name, world, stage })),
  ),
);

const ground = new MeshStandardMaterial({ side: DoubleSide });
const contextOf = (seed: number, footing: 'soil' | 'deck' = 'soil') => ({
  surfaces: new SurfaceKit(
    { worldDust: { value: new Color() }, worldDustiness: { value: 1 } },
    ground,
  ),
  random: createRandom(seed),
  nightness: 1,
  footing,
});

const range = (from: number, to: number, count: number): number[] =>
  Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);

/** What lies between two points, the nearest first. Shade that is only painted does not count. */
function between(root: Object3D, from: Vector3, to: Vector3) {
  const way = to.clone().sub(from);
  return new Raycaster(from, way.clone().normalize(), 0, way.length())
    .intersectObject(root)
    .filter(({ object }) => object.name !== 'contact');
}

const isClear = (object: Object3D): boolean => {
  const { material } = object as Mesh;
  return !Array.isArray(material) && material.transparent;
};

describe('grown crate', () => {
  const houses = new Map<number, Object3D>();
  beforeAll(async () => {
    for (const { seed, bays, windows } of SHAPES) {
      const values = { bays, windows, wear: 0.4, dust: 0.5, lit: 1 };
      const { root } = await house.build(contextOf(seed), values);
      root.updateMatrixWorld(true);
      houses.set(seed, root);
    }
  }, 60_000);

  it.each(cases)(
    '$bays bays, $windows windows, $name, stage $stage',
    { timeout: 30_000 },
    async ({ bays, windows, seed, world, stage }) => {
      const values = { bays, windows, stage, world };
      const start = performance.now();
      const built = await definition.build(contextOf(seed), values);
      expect((performance.now() - start) / 1000).toBeLessThan(MOST_SECONDS);

      const about = describeGrown(built, values, 'soil');
      const { corners, indices } = readObject(built.root, {
        ground,
        rooms: about.rooms,
        lamps: about.shining,
      });
      // With a second copy of three.js the reader knows no mesh, and every check below would pass.
      expect(indices.length / 3, 'triangles that the reader found').toBeGreaterThan(5000);
      expect(indices.length / 3).toBeLessThan(MOST_TRIANGLES);
      expect(corners.every(Number.isFinite)).toBe(true);
      const names: string[] = [];
      built.root.traverse((part) => {
        if (part instanceof Mesh) names.push(part.name);
      });
      expect(names.length).toBeLessThanOrEqual(MOST_MESHES);
      expect(names.every(Boolean)).toBe(true);
      expect(new Set(names).size).toBe(names.length);

      const low = new Vector3(Infinity, Infinity, Infinity);
      const high = low.clone().negate();
      const place = new Vector3();
      const form = new HouseForm({ bays, windows, footing: 'soil' });
      const shift = shiftOf(form, 'soil');
      const doorway = new Box3(
        new Vector3(DOORWAY.left + 0.15 + shift, 0.4, 2.05),
        new Vector3(DOORWAY.right - 0.15 + shift, 2.2, 6.5),
      );
      for (let i = 0; i < corners.length; i += STRIDE) {
        place.fromArray(corners, i);
        expect(doorway.containsPoint(place), `${place.toArray().join()} in the doorway`).toBe(
          false,
        );
        // Heaped soil may run out farther than the house.
        if (corners[i + AT.finish] === FINISH.soil) continue;
        low.min(place);
        high.max(place);
      }
      expect(2 * Math.max(high.x, -low.x)).toBeLessThanOrEqual(MOST_WIDTH);
      expect(2 * Math.max(high.z, -low.z)).toBeLessThanOrEqual(MOST_DEPTH);

      const { center, width, height } = form.window!;
      const middle = center.clone().add(new Vector3(shift, 0, 0));
      const eye = middle.clone().add(EYE);
      const first = houses.get(seed)!;
      for (const u of range(-0.5, 0.5, 4))
        for (const v of range(-0.5, 0.5, 2)) {
          const glass = middle.clone().add(new Vector3(u * width, v * height, 0));
          expect(between(built.root, eye, glass).map(({ object }) => object.name)).toEqual([]);
          // Behind the glass one sees the room, and nothing that was heaped against it.
          const far = eye.clone().lerp(glass, 2.2);
          const inside = between(built.root, eye, far).filter(
            ({ point }) => point.z > -1.75 && point.z < 1.8,
          );
          if (inside.length === 0) continue;
          const wall = between(first, eye, far).find(({ object }) => !isClear(object));
          const added = inside.filter(({ distance }) => distance < (wall?.distance ?? Infinity));
          expect(added.map(({ object, point }) => [object.name, ...point.toArray()])).toEqual([]);
        }

      // Corners tell of what is thin, and lines of what is wide.
      for (const x of range(DOORWAY.left + 0.25, DOORWAY.right - 0.25, 3))
        for (const y of [0.5, 1.2, 2.1])
          expect(
            between(
              built.root,
              new Vector3(x + shift, y, 6.5),
              new Vector3(x + shift, y, 2.05),
            ).map(({ object, point }) => `${object.name} ${point.toArray().join()}`),
          ).toEqual([]);
    },
  );

  it.each(cases.filter(({ world, stage }) => world <= WORLD.thinIce && stage === 2))(
    'lies under a hill: $bays bays, $windows windows, $name',
    async ({ bays, windows, seed, world, stage }) => {
      const { root } = await definition.build(contextOf(seed), { bays, windows, stage, world });
      root.updateMatrixWorld(true);
      const form = new HouseForm({ bays, windows, footing: 'soil' });
      const shift = shiftOf(form, 'soil');
      for (const x of range(form.shiftAlong(1, 4) + 0.3, 2.8, 8))
        for (const z of [-1.8, -1.2, -0.5]) {
          const at = new Vector3(x + shift, 9, z);
          const [top] = between(root, at, at.clone().setY(0));
          expect(top!.point.y - houseTop(form, x, z)).toBeGreaterThan(0.15);
        }
    },
  );

  it('is the same every time and fits a deck', async () => {
    for (const stage of [1, 2]) {
      const values = { bays: 7, windows: 2, stage, world: WORLD.floating };
      const [one, two] = await Promise.all(
        [0, 1].map(async () => {
          const { root } = await definition.build(contextOf(53, 'deck'), values);
          return readObject(root, { ground, rooms: {}, lamps: {} }).corners;
        }),
      );
      expect(one).toEqual(two);
      for (let i = 0; i < one!.length; i += STRIDE)
        expect(Math.abs(one![i]!)).toBeLessThanOrEqual(MOST_WIDTH / 2);
    }
  });
});
