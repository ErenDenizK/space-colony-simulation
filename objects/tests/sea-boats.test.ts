/** What the skiff and the weed rack must keep to, whoever owns them and whatever the season. */
import { Box3, Color, type Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { ObjectDefinition } from '../src/contract';
import { createRandom } from '../src/kit/random';
import { SurfaceKit } from '../src/kit/surfaces';
import { PartBin } from '../src/kit/shapes';
import {
  KEEL,
  outwardAt,
  placeOnSkin,
  roomAt,
  skinAt,
  SOLE,
  THWART,
} from '../src/objects/skiff/form';
import { definition as skiff } from '../src/objects/skiff/index';
import { definition as rack } from '../src/objects/weed-rack/index';
import { blade } from '../src/objects/weed-rack/kelp';

async function meshesOf(definition: ObjectDefinition, variant: number): Promise<Map<string, Mesh>> {
  const world = { worldDust: { value: new Color() }, worldDustiness: { value: 0 } };
  const { root } = await definition.build(
    {
      surfaces: new SurfaceKit(world, new MeshStandardMaterial()),
      random: createRandom(variant + 1),
      nightness: 0,
      footing: 'deck',
    },
    { variant },
  );
  return new Map(root.children.map((child) => [child.name, child as Mesh]));
}

interface Triangle {
  middle: Vector3;
  /** As long as twice its area. */
  normal: Vector3;
}

function trianglesOf({ geometry }: Mesh): Triangle[] {
  const { index, attributes } = geometry;
  const corner = (i: number): Vector3 =>
    new Vector3().fromBufferAttribute(attributes.position!, index!.getX(i));
  return Array.from({ length: index!.count / 3 }, (_, i) => {
    const [a, b, c] = [corner(i * 3), corner(i * 3 + 1), corner(i * 3 + 2)];
    const normal = b.clone().sub(a).cross(c.clone().sub(a));
    return { middle: a.add(b).add(c).divideScalar(3), normal };
  });
}

const boxOf = (meshes: Iterable<Mesh>): Box3 => {
  const box = new Box3();
  for (const mesh of meshes) box.expandByObject(mesh);
  return box;
};

describe('the hull of a skiff', () => {
  it('has its widest place behind the middle, and closes at the stem', () => {
    const widths = Array.from({ length: 21 }, (_, i) => skinAt(i / 20, 1).x);
    const widest = widths.indexOf(Math.max(...widths));
    expect(widest).toBeGreaterThan(5);
    expect(widest).toBeLessThan(10);
    expect(widths.at(-1)).toBeLessThan(0.03);
  });

  it('leans outward everywhere, so that a wave lifts it', () => {
    for (let i = 0; i <= 20; i += 1)
      for (let k = 1; k <= 10; k += 1) {
        const [below, here] = [skinAt(i / 20, (k - 1) / 10), skinAt(i / 20, k / 10)];
        expect(here.x).toBeGreaterThanOrEqual(below.x - 1e-9);
        expect(here.y).toBeGreaterThan(below.y);
        expect(outwardAt(i / 20, k / 10).x).toBeGreaterThan(0);
      }
  });

  it('finds the place of a height on the skin again', () => {
    for (const [z, y] of [
      [-1.6, 0.2],
      [0, 0.35],
      [1.4, 0.3],
    ] as const) {
      const { t, s } = placeOnSkin(z, y);
      expect(skinAt(t, s).y).toBeCloseTo(y, 3);
      expect(skinAt(t, s).z).toBeCloseTo(z, 3);
    }
  });

  it('has boards above the water, and thwarts above the boards with room for legs', () => {
    expect(SOLE).toBeGreaterThan(0.06);
    expect(THWART - SOLE).toBeGreaterThan(0.2);
    expect(roomAt(-0.3, THWART)).toBeGreaterThan(0.55);
  });
});

describe.each([0, 1, 2, 3])('skiff %i', (variant) => {
  it('is as large as the page expects, and tied to the beam of a raft', async () => {
    const meshes = await meshesOf(skiff, variant);
    const { rope, steel, cast } = Object.fromEntries(meshes) as Record<string, Mesh>;
    const hull = boxOf([meshes.get('wood')!]);
    expect(hull.min.y).toBeCloseTo(KEEL, 2);
    expect(hull.max.z - hull.min.z).toBeGreaterThan(4.3);
    expect(hull.max.z).toBeLessThan(2.3);
    expect(hull.max.x).toBeLessThan(0.8);
    // On the side of the raft, only the lines and their posts reach over the water.
    expect(boxOf([steel!]).max.x).toBeLessThan(0.8);
    const lines = boxOf([rope!]);
    expect(lines.max.x).toBeLessThan(1.4);
    expect(lines.max.y).toBeLessThan(2.45);
    // Led far ahead and far astern, they let her rise and fall.
    expect(lines.max.z).toBeGreaterThan(3.2);
    expect(lines.min.z).toBeLessThan(-3.2);
    expect(boxOf([cast!]).max.x).toBeLessThan(1.37);
  });

  it('has fenders between its side and the pipe of the raft', async () => {
    const rope = trianglesOf((await meshesOf(skiff, variant)).get('rope')!);
    // The pipe reaches out to here. See `RAFT` in the kit.
    const pipe = 1.1;
    for (const [from, to] of [
      [0.75, 1.2],
      [-1.35, -0.9],
    ] as const) {
      const low = rope.filter(
        ({ middle: { x, y, z } }) => x > 0 && y > 0.1 && y < 0.5 && z > from && z < to,
      );
      const reach = Math.max(...low.map(({ middle }) => middle.x));
      expect(reach).toBeGreaterThan(skinAt(placeOnSkin((from + to) / 2, 0.4).t, 1).x + 0.08);
      expect(reach).toBeLessThan(pipe);
    }
  });

  it('shows no water between its boards', async () => {
    const wood = trianglesOf((await meshesOf(skiff, variant)).get('wood')!);
    for (let z = -1.9; z < 1.65; z += 0.17)
      for (const share of [-0.9, -0.45, 0, 0.45, 0.9]) {
        const x = share * roomAt(z, SOLE);
        const covers = wood.some(
          ({ middle, normal }) =>
            normal.y > 0 && middle.y > SOLE - 0.03 && Math.hypot(middle.x - x, middle.z - z) < 0.35,
        );
        expect(covers).toBe(true);
      }
  });
});

describe('cloth', () => {
  it('over the spare boat faces the sky, and its hem faces away from the boat', async () => {
    const cloth = trianglesOf((await meshesOf(skiff, 3)).get('cloth')!);
    const cover = cloth.filter(({ middle }) => Math.abs(middle.x) < 0.5 && middle.z > 0.1);
    expect(cover.length).toBeGreaterThan(100);
    const inward = cover.filter(({ middle, normal }) => normal.y < 0 && normal.x * middle.x < 0);
    expect(inward).toHaveLength(0);
  });

  it('of the closed sacks faces outward', async () => {
    const cloth = trianglesOf((await meshesOf(rack, 2)).get('cloth')!);
    // The one that has fallen over lies along x, before the other two, which are flat where they touch.
    const feet = [new Vector3(2.98, 0, -0.2), new Vector3(2.46, 0, -0.24)];
    const low = cloth.filter(
      ({ middle: { x, y, z } }) =>
        x > 2.2 && Math.abs(x - 2.72) > 0.03 && z < 0.1 && y > 0.05 && y < 0.3,
    );
    expect(low.length).toBeGreaterThan(60);
    for (const { middle, normal } of low) {
      const [out] = feet
        .map((foot) => middle.clone().sub(foot).setY(0))
        .sort((a, b) => a.length() - b.length());
      expect(normal.dot(out!)).toBeGreaterThan(0);
    }
  });
});

describe('weed', () => {
  it('has two sides, and each faces its own way', () => {
    const parts = new PartBin();
    const path = Array.from({ length: 6 }, (_, i) => new Vector3(0, -i * 0.1, 0));
    const facing = new Vector3(0, 0, 1);
    blade(parts, { path, facing, width: 0.1, dry: 0, ruffle: 0 }, createRandom(3));
    const all = trianglesOf(parts.mesh('weed', new MeshStandardMaterial()));
    const [front, back] = [1, -1].map((side) => all.filter(({ normal: { z } }) => z * side > 0));
    expect(front!.length + back!.length).toBe(all.length);
    // One in front of the other, or they would flicker.
    expect(Math.min(...front!.map(({ middle }) => middle.z))).toBeGreaterThan(0);
    expect(Math.max(...back!.map(({ middle }) => middle.z))).toBeLessThanOrEqual(0);
  });

  it.each([0, 1, 2])('stays off the deck where people walk: season %i', async (variant) => {
    const weed = trianglesOf((await meshesOf(rack, variant)).get('weed')!);
    const hung = weed.filter(({ middle }) => middle.x < 0.8);
    expect(Math.min(...hung.map(({ middle }) => middle.y))).toBeGreaterThan(0.04);
  });

  it('flies farther with the wind, the drier it is', async () => {
    const reach = async (variant: number): Promise<number> => {
      const weed = trianglesOf((await meshesOf(rack, variant)).get('weed')!);
      const tips = weed.filter(({ middle: { x, y } }) => x < 0.8 && y < 0.8);
      return tips.reduce((sum, { middle }) => sum + middle.z, 0) / tips.length;
    };
    expect(await reach(2)).toBeGreaterThan(await reach(0));
  });
});

describe.each([0, 1, 2])('rack %i', (variant) => {
  it('stands on the deck and stays within its corner', async () => {
    const box = boxOf((await meshesOf(rack, variant)).values());
    expect(box.min.y).toBeGreaterThan(-0.01);
    expect(box.max.y).toBeLessThan(2.05);
    expect(box.max.x).toBeLessThan(3.45);
    expect(Math.max(-box.min.z, box.max.z)).toBeLessThan(0.75);
  });
});
