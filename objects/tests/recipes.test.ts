import { describe, expect, it } from 'vitest';
import { Color, Mesh, MeshStandardMaterial, SkinnedMesh } from 'three';
import * as coil from '../recipes/home-coil';
import * as eaves from '../recipes/home-eaves';
import * as hull from '../recipes/home-hull';
import * as strata from '../recipes/home-strata';
import * as bed from '../recipes/bed';
import { residents } from '../recipes/resident';
import { COVER_BONES } from '../src/body/life/cover';
import { BONES } from '../src/body/life/figure';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { homeVersions } from '../src/homes/versions';

describe('the recipes of the homes', () => {
  it('give every home a door that opens, on the side that its path leads to', async () => {
    const all = [coil, eaves, hull, strata].flatMap(({ recipes }) => recipes);
    const seen = new Set<string>();
    for (const { id, definition, seed, values, footing, describe: tell } of all) {
      // One of each way, hand, and plan is enough.
      const kind = `${definition.id} ${values.hands} ${seed}`;
      if (seen.has(kind)) continue;
      seen.add(kind);
      const surfaces = new SurfaceKit(
        { worldDust: { value: new Color() }, worldDustiness: { value: 1 } },
        new MeshStandardMaterial(),
      );
      const random = createRandom(seed);
      const full = Object.fromEntries(
        Object.entries(definition.parameters ?? {}).map(([name, { initial }]) => [
          name,
          values[name] ?? initial,
        ]),
      );
      const built = await definition.build({ surfaces, random, nightness: 1, footing }, full);
      const { door } = tell(built);
      // Its stairs lead aside.
      if (id.startsWith('home-hull-landed') && !door) continue;
      expect(door, id).toBeDefined();
      expect(door!.outMeters, id).toBeLessThan(6);
      expect(door!.floorMeters, id).toBeLessThan(door!.outMeters);
      expect(door!.at[1], id).toBeGreaterThan(-0.2);
      expect(door!.at[1], id).toBeLessThan(3.2);
    }
  }, 120_000);

  it('make every version once, and nothing else', () => {
    const made = [coil, eaves, hull, strata].flatMap(({ recipes }) => recipes.map(({ id }) => id));
    expect(made.toSorted()).toEqual(
      homeVersions()
        .map(({ id }) => id)
        .toSorted(),
    );
  });
});

describe('the recipes of the people at home', () => {
  it('sculpt everybody without a stool, on the bones that a household writes', async () => {
    const recipes = residents({ skin: 1, hair: 2, top: 3, trousers: 4 });
    expect(recipes.map(({ id }) => id)).toEqual(recipes.map((_, i) => `resident-${i}`));
    const { definition, values, describe: tell, motions } = recipes[2]!;
    const surfaces = new SurfaceKit(
      { worldDust: { value: new Color() }, worldDustiness: { value: 1 } },
      new MeshStandardMaterial(),
    );
    const about = { surfaces, random: createRandom(1), nightness: 1, footing: 'soil' } as const;
    const built = await definition.build(about, values);
    const meshes = built.root.children.filter((part) => part instanceof Mesh);
    expect(meshes.every((mesh) => mesh instanceof SkinnedMesh)).toBe(true);
    const [first] = meshes as SkinnedMesh[];
    expect(first!.skeleton.bones.map(({ name }) => name)).toEqual([...BONES]);
    const { dyed, rooms } = tell(built);
    expect(dyed).toMatchObject({ skin: 1, hair: 2, top: 3, trousers: 4 });
    expect(Object.keys(rooms).toSorted()).toEqual(meshes.map(({ name }) => name).toSorted());
    expect(() => motions(built).calm!.pose(0)).not.toThrow();
  }, 60_000);
});

describe('the recipes of the beds', () => {
  it('name every mesh, and give a blanket no more joints than the page can move', async () => {
    const surfaces = new SurfaceKit(
      { worldDust: { value: new Color() }, worldDustiness: { value: 1 } },
      new MeshStandardMaterial(),
    );
    expect(COVER_BONES).toBeLessThanOrEqual(64);
    for (const { definition, values, describe: tell, motions, footing } of bed.recipes) {
      const about = { surfaces, random: createRandom(1), nightness: 1, footing };
      const built = await definition.build(about, values);
      const meshes: Mesh[] = [];
      built.root.traverse((part) => {
        if (part instanceof Mesh) meshes.push(part);
      });
      expect(Object.keys(tell(built).rooms).toSorted()).toEqual(
        meshes.map(({ name }) => name).toSorted(),
      );
      if (!motions) continue;
      const [cloth] = meshes as SkinnedMesh[];
      expect(cloth!.skeleton.bones.map(({ name }) => name)).toEqual(
        Array.from({ length: COVER_BONES }, (_, i) => `cover-${i}`),
      );
      expect(() => motions(built).calm!.pose(0)).not.toThrow();
    }
  }, 60_000);
});
