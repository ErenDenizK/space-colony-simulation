import { Matrix4, Mesh, PerspectiveCamera, type Group } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { DEEP, LAND, SHORE, SURF } from '../../src/view/open-sea.ts';
import { coastAt } from '../../src/view/shore.ts';
import { FAR_CUT, surfWidening } from '../../src/view/shore-mesh.ts';
import { Stage } from '../../src/view/stage.ts';
import { GROUND_PATCHES } from '../../src/view/terrain-mesh.ts';
import { buildWorld, FINE_SEGMENTS, type WorldData } from '../../src/view/world.ts';

/** A picture of 1512 by 860 pixels, as the milliseconds of this project are measured. */
const SIZE = { width: 1512, height: 860 };
type Place = [x: number, y: number, z: number];

describe.each(['maren', 'r45'])('the surf of %s for an eye far away', (name) => {
  let world: WorldData;
  beforeAll(() => {
    const planet = PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1)));
    world = buildWorld(planet, FINE_SEGMENTS);
  }, 120_000);

  /** Every triangle of the ground with the coarser cut, and its kind. */
  function* triangles(): Generator<[a: number, b: number, c: number, kind: number]> {
    const { indices, farIndices, patches } = world.mesh;
    for (const patch of patches.slice(0, GROUND_PATCHES)) {
      const list = patch.far ? farIndices! : indices;
      let at = (patch.far ?? patch).start;
      for (const [kind, count] of (patch.far ?? patch).kinds!.entries())
        for (const end = at + count; at < end; at += 3)
          yield [list[at]!, list[at + 1]!, list[at + 2]!, kind];
    }
  }

  it('has fewer triangles, and leaves no gap between any two', () => {
    const { mesh } = world;
    const cut = mesh.patches.filter(({ far }) => far);
    expect(cut.length).toBeGreaterThan(5);
    const sum = (of: readonly { count: number }[]): number =>
      of.reduce((all, { count }) => all + count, 0);
    expect(sum(cut.map(({ far }) => far!))).toBeLessThan(0.8 * sum(cut));

    // The ground is closed, so each side belongs to two triangles, once in each direction.
    const sides = new Map<number, number>();
    for (const [a, b, c] of triangles())
      for (const [from, to] of [
        [a, b],
        [b, c],
        [c, a],
      ] as const) {
        const key = Math.min(from, to) * 2 ** 26 + Math.max(from, to);
        sides.set(key, (sides.get(key) ?? 0) + (from < to ? 1 : -1));
      }
    expect([...sides.values()].filter((way) => way !== 0)).toHaveLength(0);
  });

  it('is drawn by a program that knows what lies between the corners', () => {
    const { mesh, lay } = world;
    const found = [0, 0, 0, 0];
    const wrong: string[] = [];
    for (const [a, b, c, kind] of triangles()) {
      found[kind]! += 1;
      if (kind === SHORE) continue;
      for (const [u, v] of [
        [0.5, 0.5],
        [0.5, 0],
        [0, 0.5],
        [1 / 3, 1 / 3],
      ] as const) {
        const [x, y, z] = [0, 1, 2].map(
          (axis) =>
            mesh.positions[a * 3 + axis]! * u +
            mesh.positions[b * 3 + axis]! * v +
            mesh.positions[c * 3 + axis]! * (1 - u - v),
        ) as Place;
        const coast = coastAt(lay!, x, z);
        if (!coast || y < -world.frame.distance) continue;
        // Nobody sees the bed of open water, and no water stands on dry land.
        if (kind === LAND ? coast.sea < 0 : coast.sea > -1.5) wrong.push(`${kind} at ${x}, ${z}`);
      }
    }
    for (const kind of [LAND, SHORE, SURF, DEEP]) expect(found[kind]).toBeGreaterThan(0);
    expect(wrong).toEqual([]);
  });

  /** How much the waves widen for an eye at one place that looks at another. */
  function widening(eye: Place, target: Place): number {
    const camera = new PerspectiveCamera(36, SIZE.width / SIZE.height, 1, 1e5);
    camera.position.set(...eye);
    camera.lookAt(...target);
    camera.updateMatrixWorld();
    const { projectionMatrix: lens, matrixWorldInverse } = camera;
    return surfWidening(world.mesh.surfPlaces!, {
      eye,
      toClip: new Matrix4().multiplyMatrices(lens, matrixWorldInverse).elements,
      lens: [lens.elements[0]!, lens.elements[5]!],
      pixelsPerRadian: SIZE.height / 2 / Math.tan((18 * Math.PI) / 180),
    });
  }

  it('comes on a hill and not in the town, and the waves widen little by little on the way', () => {
    expect(widening([375, 220, 375], [0, 0, 0])).toBe(FAR_CUT);
    const { surfPlaces } = world.mesh;
    const [x, y, z] = surfPlaces!.slice(0, 3) as unknown as Place;
    expect(widening([x + 60, y + 30, z], [x, y, z])).toBe(1);

    // Up from the town, and around on the hill: steps of 15 cm, and of a 50th of a degree.
    const steps = [
      Array.from({ length: 4000 }, (_, i) =>
        widening([0.1 * i + 60, 0.06 * i + 35, 0.1 * i + 60], [0, 0, 0]),
      ),
      Array.from({ length: 18_000 }, (_, i) => {
        const turn = (i / 9000) * Math.PI;
        return widening([200, 120, 200], [200 + Math.sin(turn), 119.8, 200 + Math.cos(turn)]);
      }),
    ];
    for (const all of steps) {
      expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(0.5);
      for (let i = 1; i < all.length; i += 1)
        expect(Math.abs(all[i]! - all[i - 1]!), `step ${i}`).toBeLessThan(0.1);
    }
  });

  it('takes the place of the other only when the waves are as wide as its triangles', () => {
    type Inside = {
      fitSurf: (pixelsPerRadian: number) => void;
      widening: number;
      isFarCut: boolean;
    };
    const stage = Object.create(Stage.prototype) as Inside;
    const part = new Mesh();
    part.userData = { near: [0, 30], far: [90, 12] };
    part.geometry.setDrawRange(0, 30);
    const camera = new PerspectiveCamera(36, SIZE.width / SIZE.height, 1, 1e5);
    Object.assign(stage, {
      ...{ camera, world, widening: 1, isFarCut: false },
      terrain: { children: [part] } as unknown as Group,
    });
    const seen = new Set<string>();
    for (const i of [0, 100, 200, 230, 260, 300, 400, 260, 100]) {
      camera.position.set(i + 1, 0.6 * i + 2, i + 1);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld();
      stage.fitSurf(SIZE.height / 2 / Math.tan((18 * Math.PI) / 180));
      const { start, count } = part.geometry.drawRange;
      const isFar = stage.widening === FAR_CUT;
      expect([start, count]).toEqual(isFar ? [90, 12] : [0, 30]);
      seen.add(`${count}`);
    }
    expect([...seen]).toContain('12');
    expect([...seen]).toContain('30');
  });
});
