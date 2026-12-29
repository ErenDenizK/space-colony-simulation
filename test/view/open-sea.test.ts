import { Material } from 'three';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { climateAt } from '../../src/view/look.ts';
import { NearGround } from '../../src/view/near-ground.ts';
import { OPEN_SEA_FRAGMENT, OPEN_SEA_VERTEX } from '../../src/view/shaders/open-sea.ts';
import { icesNear, SHORE, standsOnShore } from '../../src/view/open-sea.ts';
import { highestMark } from '../../src/view/sea-marks.ts';
import { buildWorld, type WorldData } from '../../src/view/world.ts';

const SEAS = PRESETS.filter(({ id }) => ['maren', 'trappist-1e'].includes(id));

/** No wave has changed the ground above this height, in meters. */
const markOf = ({ sea, lay, ice, look, frame }: WorldData): number =>
  highestMark(sea!, lay!, ice, icesNear(look.climate, frame.up[1]));

describe('the ground, sorted by what the sea does to it', () => {
  it.each(SEAS.map((planet) => [planet.id, planet] as const))(
    'keeps every triangle of %s, and puts only deep water without ice into the open sea',
    (_, planet) => {
      const world = buildWorld(planet, 160);
      const { mesh, look, frame } = world;
      const mark = markOf(world);
      let water = 0;
      let until = 0;
      for (const { start, count, kinds } of mesh.patches) {
        const [land, shore, surf, deep] = kinds!;
        expect(land + shore + surf + deep).toBe(count);
        expect(start).toBe(until);
        until = start + count;
        for (let at = start; at < start + land; at += 1)
          expect(mesh.sea[mesh.indices[at]!]!).toBeGreaterThan(mark);
        for (let at = start + land + shore; at < start + count; at += 1) {
          const corner = mesh.indices[at]!;
          expect(mesh.sea[corner]!).toBeLessThan(-2);
          const [x, y, z] = [0, 1, 2].map((axis) => mesh.positions[corner * 3 + axis]!);
          const above = y! + frame.distance;
          const along =
            (frame.east[1] * x! + frame.up[1] * above + frame.south[1] * z!) /
            Math.hypot(x!, above, z!);
          expect(climateAt(look.climate.ice, along)).toBeLessThan(0.25);
          water += 1;
        }
      }
      expect(until).toBe(mesh.indices.length);
      if (planet.id === 'maren') expect(water).toBeGreaterThan(0);
    },
  );
});

describe('a town so low that waves reach its ground', () => {
  const byId = (id: string) => PRESETS.find((one) => one.id === id)!;

  it('is told from one beside the sea, and from one without a sea', () => {
    const { mesh } = buildWorld(byId('maren'), 160);
    expect(standsOnShore(mesh)).toBe(false);
    expect(standsOnShore({ ...mesh, kinds: mesh.kinds!.map(() => SHORE) })).toBe(true);
    expect(standsOnShore(buildWorld(byId('mars'), 160).mesh)).toBe(false);
  });
});

describe('the finer ground around the eye', () => {
  it('is sorted the same way, tile by tile, and loses no triangle', () => {
    const world = buildWorld(
      PRESETS.find(({ id }) => id === 'maren')!,
      160,
    );
    const { mesh } = world;
    const mark = markOf(world);
    const near = new NearGround(31.25, 1.25);
    const materials = [new Material(), new Material(), new Material()];
    near.setGround(mesh, materials);
    const { geometry } = near.mesh;
    const all = (): string => [...geometry.index!.array].sort((a, b) => a - b).join();
    const before = all();
    const used = new Set<number>();
    for (const [x, z] of [
      [0, 0],
      [-150, 0],
      [150, 0],
      [0, 150],
      [0, -150],
      [300, 300],
    ] as const) {
      near.show(x, z, 31.25);
      expect(all()).toBe(before);
      let until = 0;
      for (const { start, count, materialIndex } of geometry.groups) {
        expect(start).toBe(until);
        until = start + count;
        used.add(materialIndex!);
        const { array } = geometry.getAttribute('sea');
        for (let at = start; at < until; at += 1) {
          const height = array[geometry.index!.array[at]!]!;
          if (materialIndex === 0) expect(height).toBeGreaterThan(mark);
          if (materialIndex === 2) expect(height).toBeLessThan(-2);
        }
      }
      expect(until).toBe(geometry.index!.count);
    }
    expect([...used].sort()).toEqual([0, 1, 2]);
  });
});

describe('the light on open water', () => {
  it('is never continued beyond the edge of a triangle, where it could fall below zero', () => {
    for (const name of ['vBeam', 'vSky', 'vNight', 'vWater']) {
      expect(OPEN_SEA_VERTEX).toContain(`centroid out vec3 ${name};`);
      expect(OPEN_SEA_FRAGMENT).toContain(`centroid in vec3 ${name};`);
    }
    for (const name of ['vBeam', 'vSky', 'vNight'])
      expect(OPEN_SEA_FRAGMENT).toContain(`max(${name}, 0.0)`);
  });
});
