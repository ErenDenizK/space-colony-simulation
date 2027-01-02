import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import {
  AFAR,
  afarPart,
  afarShare,
  AIM,
  drawersOf,
  LIE_STEPS,
  lieOf,
  toneAt,
} from '../../src/view/afar.ts';
import { LAND_AFAR } from '../../src/view/shaders/afar.ts';
import { directionFromSite, Terrain } from '../../src/view/terrain.ts';
import { buildWorld } from '../../src/view/world.ts';
import { preprocessed } from '../../tools/cost/shader-text.ts';
import { shaderFunctions } from './glsl.ts';

/** Ten kinds of land: with a sea and without, with air and without, with lava, and with much snow. */
const WORLDS = ['maren', 'mars', 'trappist-1e', 'r2', 'r13', 'r17', 'r18', 'r29', 'r34', 'r36'];

/** On r29 the town lies far from its volcanoes, where the mesh has few points, so it gets a finer one. */
const segmentsOf = (name: string): number => (name === 'r29' ? 160 : 120);

const worlds = new Map(
  WORLDS.map((name) => [
    name,
    buildWorld(
      PRESETS.find(({ id }) => id === name) ?? generatePlanet(Number(name.slice(1))),
      segmentsOf(name),
    ),
  ]),
);

const RADIUS = 30_000;

/** Rings around a town on a small planet, with a height for each place. */
function rings(heightAt: (angle: number, turn: number) => number, segments = 180) {
  const radii = Array.from({ length: 120 }, (_, i) => 60 * (1.0615 ** i - 0.5)).filter(
    (r) => r < RADIUS * 3,
  );
  const heights = new Float32Array(1 + radii.length * segments);
  for (const [i, r] of radii.entries())
    for (let j = 0; j < segments; j += 1)
      heights[1 + i * segments + j] = heightAt(
        r / RADIUS,
        ((j + (i % 2) * 0.5) / segments) * 2 * Math.PI,
      );
  return { radii, segments, planet: RADIUS, heights, isLand: () => true };
}

describe('how low a place lies', () => {
  const waves = rings((angle, turn) => 200 * Math.sin(angle * 9) * Math.cos(turn * 3));
  const low = lieOf(waves);

  it('is spread evenly over the land', () => {
    const { radii, segments } = waves;
    for (const share of [0.2, 0.5, 0.8]) {
      let [below, all] = [0, 0];
      for (let i = 0; i < radii.length; i += 1) {
        const area =
          Math.sin(radii[i]! / RADIUS) *
          (radii[Math.min(i + 1, radii.length - 1)]! - radii[Math.max(i - 1, 0)]!);
        for (let j = 0; j < segments; j += 1) {
          all += area;
          if (low[1 + i * segments + j]! < share) below += area;
        }
      }
      expect(below / all).toBeCloseTo(share, 1);
    }
  });

  it('is more in a hollow than on a crest', () => {
    const { heights } = waves;
    const at = (value: number): number => low[heights.indexOf(value)]!;
    expect(at(Math.max(...heights))).toBeLessThan(0.1);
    expect(at(Math.min(...heights))).toBeGreaterThan(0.9);
  });
});

describe('the land from far above', () => {
  it.each(WORLDS)('sends back as much light on %s as the simulation reckons with', (name) => {
    const { tones, look } = worlds.get(name)!;
    const hasSea = look.sea.kind !== 'none' && look.sea.coverage > 0.2;
    // Where both kinds of ground are pale, no share of them is dark enough. It must not be paler than that.
    const [aim, off] = hasSea ? [AIM.sea, 0.061] : [AIM.dry, 0.055];
    expect(Math.abs(tones.mean - aim)).toBeLessThan(off);
  });

  it('is wet only where a sea and clouds give it rain', () => {
    expect(worlds.get('maren')!.tones.wet).toBeGreaterThan(0.9);
    for (const name of ['mars', 'r2', 'r13', 'r29']) expect(worlds.get(name)!.tones.wet).toBe(0);
  });

  it('is darker in wet hollows than under dust, and has no edge between them', () => {
    const { tones, look } = worlds.get('maren')!;
    const light = (low: number): number =>
      toneAt({ low, level: 1, wall: 0 }, tones, look.ground).reduce((sum, c) => sum + c, 0);
    expect(light(1)).toBeLessThan(0.6 * light(0));
    for (let i = 0; i < 100; i += 1)
      expect(Math.abs(light((i + 1) / 100) - light(i / 100))).toBeLessThan(0.05 * light(0));
  });

  it.each(['maren', 'mars', 'r29'])('has the same colors on %s in the shader', (name) => {
    const { tones, look } = worlds.get(name)!;
    const { strata } = look.ground;
    const rock = [0, 1, 2].map(
      (c) => strata.reduce((sum, one) => sum + one[c]!, 0) / strata.length,
    );
    const { toneAfar } = shaderFunctions(LAND_AFAR, ['toneAfar'], {
      uTones: ['vec4', [tones.dust, tones.wet, tones.slope, tones.cut]],
      uPatch: ['vec3', [...look.ground.patch]],
      uRubble: ['vec3', rock],
    });
    for (let i = 0; i < 200; i += 1) {
      const place = {
        low: (i * 0.37) % 1,
        level: 1 - 0.12 * ((i * 0.61) % 1),
        wall: i % 5 ? 0 : 0.6,
        blown: (i * 0.23) % 1,
      };
      const steep = Math.sqrt(1 - place.level ** 2) / place.level;
      const color = toneAfar!(place.low, place.blown, place.level, steep, place.wall, 1, [
        ...look.ground.plain,
      ]);
      toneAt(place, tones, look.ground).forEach((c, k) =>
        expect((color as number[])[k]).toBeCloseTo(c, 5),
      );
    }
  });

  it('leaves the views from the town and from a hill alone', () => {
    expect(AFAR.from).toBeGreaterThanOrEqual(4_000);
    expect(afarShare(AFAR.from)).toBe(0);
    expect(afarShare(AFAR.to)).toBe(1);
  });

  it.each(['mars', 'r29'])('covers mesas and volcanoes on %s like the land around them', (name) => {
    const { mesh, look, frame } = worlds.get(name)!;
    const terrain = new Terrain(look);
    let [sum, count] = [0, 0];
    for (let i = 0; i < mesh.cover.length / 4; i += 1) {
      const low = mesh.cover[i * 4 + 3]!;
      if (low === 255) continue;
      const [x, y, z] = mesh.positions.subarray(i * 3, i * 3 + 3);
      if (terrain.sample(directionFromSite(frame, x!, y!, z!), 40).raised < 150) continue;
      sum += low / LIE_STEPS;
      count += 1;
    }
    expect(count).toBeGreaterThan(100);
    // By their height alone, it would be 0.13 and 0.02, and each of them a patch of one color.
    expect(sum / count).toBeGreaterThan(0.25);
  });

  it('keeps islands that rise from the sea out of the wet', () => {
    const { mesh, look, frame } = worlds.get('maren')!;
    const terrain = new Terrain(look);
    let [sum, count] = [0, 0];
    for (let i = 0; i < mesh.cover.length / 4; i += 1) {
      const low = mesh.cover[i * 4 + 3]!;
      if (low === 255 || mesh.sea[i]! < 100) continue;
      const [x, y, z] = mesh.positions.subarray(i * 3, i * 3 + 3);
      const place = terrain.sample(directionFromSite(frame, x!, y!, z!), 40);
      if (place.height - terrain.seaLevel < 200) continue;
      if (place.height - place.raised > terrain.seaLevel - 20) continue;
      sum += low / LIE_STEPS;
      count += 1;
    }
    expect(count).toBeGreaterThan(10);
    // Without the cone, there would be no land but the floor of a sea, the lowest of all.
    expect(sum / count).toBeLessThan(0.6);
  });

  it.each(WORLDS)('has no spot at the far end of %s', (name) => {
    const { mesh } = worlds.get(name)!;
    const { segments } = mesh;
    // Behind it come only fallen blocks.
    const last =
      mesh.positions.length / 3 -
      mesh.cover.filter((low, i) => i % 4 === 3 && low === 255).length -
      1;
    const ring = Array.from({ length: segments }, (_, j) => mesh.cover[(last - 1 - j) * 4 + 3]!);
    const mean = ring.reduce((all, one) => all + one, 0) / segments;
    expect(Math.abs(mesh.cover[last * 4 + 3]! - mean)).toBeLessThan(1);
  });

  it('gives each part of the ground a program that has what its places need', () => {
    const met = new Set<string>();
    for (const share of [0, 0.02, 0.2, 0.5, 0.8, 0.98, 1])
      for (const above of [5_000, 12_000, 30_000]) {
        const { afarAt } = shaderFunctions(preprocessed(LAND_AFAR, { AFAR: '1' }), ['afarAt'], {
          uAfar: ['float', share],
          uCenter: ['vec3', [0, 0, 0]],
          uRadius: ['float', RADIUS],
          cameraPosition: ['vec3', [0, RADIUS + above, 0]],
        });
        for (const [nearest, farthest] of [
          [1, 1.02],
          [1.1, 1.4],
          [1.5, 3],
          [3, 9],
        ].map((pair) => pair.map((one) => one * above))) {
          const part = afarPart(share, above, nearest!, farthest!);
          met.add(part);
          for (let i = 0; i <= 20; i += 1) {
            const value = afarAt!(nearest! + ((farthest! - nearest!) * i) / 20) as number;
            if (part === 'none') expect(value).toBe(0);
            if (part === 'all') expect(value).toBe(1);
          }
        }
      }
    expect([...met].sort()).toEqual(['all', 'none', 'some']);
  });

  it('keeps its number apart from the mark of a fallen block', () => {
    const { mesh } = worlds.get('mars')!;
    // The shader takes what is above one half for a block.
    expect(LIE_STEPS / 255).toBeLessThan(0.5);
    let blocks = 0;
    for (let i = 3; i < mesh.cover.length; i += 4) {
      const value = mesh.cover[i]!;
      expect(value <= LIE_STEPS || value === 255).toBe(true);
      if (value === 255) blocks += 1;
    }
    expect(blocks).toBeGreaterThan(0);
  });
});

describe('what draws a part of the ground', () => {
  const twinsOf = (one: string): Record<'some' | 'all', string> => ({
    some: `${one}+some`,
    all: `${one}+all`,
  });
  const [paged, grounds] = [
    ['smooth page', 'page'],
    ['smooth', 'rough'],
  ];

  it('is the smallest program that will do, and then those that can do more', () => {
    expect(drawersOf('none', paged!, grounds!, twinsOf).slice(0, 4)).toEqual([
      ...['smooth page', 'page', 'smooth page+some', 'page+some'],
    ]);
    expect(drawersOf('some', paged!, grounds!, twinsOf)[0]).toBe('smooth page+some');
  });

  it('is the same from orbit, whether the land has pages or not', () => {
    const first = (pages: string[]): string[] =>
      drawersOf('all', pages, grounds!, twinsOf).slice(0, 2);
    expect(first(paged!)).toEqual(['smooth+all', 'rough+all']);
    expect(first(paged!)).toEqual(first([]));
  });

  it('is the ground itself from orbit where a card is spared the smallest, and never a page before that', () => {
    expect(drawersOf('all', paged!, grounds!, twinsOf).slice(2)).toEqual([
      ...['smooth+some', 'rough+some', 'smooth page+some', 'page+some', 'smooth', 'rough'],
    ]);
  });

  it('is itself where no eye sees it from far above', () => {
    expect(drawersOf('some', [], ['blocks'], () => undefined)).toEqual(['blocks']);
  });
});
