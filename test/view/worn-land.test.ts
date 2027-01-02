import { DataUtils } from 'three';
import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { wearDown } from '../../src/view/erosion.ts';
import { createLook } from '../../src/view/look.ts';
import { chooseSite } from '../../src/view/site.ts';
import { giantBearing } from '../../src/view/sky.ts';
import { frameAt, Terrain, type SiteFrame } from '../../src/view/terrain.ts';
import { changeOf, directionOnMap, wearLand, wearOf, wornLift } from '../../src/view/worn-land.ts';

const WEAR = { water: 3, slides: 0.5, creep: 0.3, fills: 0.5, rises: 0.1, steps: 8 };

/** A tilted plain with bumps, and a few closed hollows in it. */
function plain(cells: number, wide: number): Float32Array {
  return Float32Array.from({ length: cells * cells }, (_, at) => {
    const [x, z] = [(at % cells) * wide, Math.floor(at / cells) * wide];
    return (
      0.05 * x +
      12 * Math.sin(x / 310) * Math.cos(z / 270) +
      6 * Math.sin(x / 71) * Math.sin(z / 53)
    );
  });
}

/** Cells inside that lie lower than all eight around them. */
function hollows(heights: Float32Array, cells: number): number {
  let count = 0;
  for (let row = 1; row < cells - 1; row += 1)
    for (let i = 1; i < cells - 1; i += 1) {
      const at = row * cells + i;
      const around = [-1, 0, 1].flatMap((b) => [-1, 0, 1].map((a) => at + b * cells + a));
      if (around.every((one) => one === at || heights[one]! > heights[at]!)) count += 1;
    }
  return count;
}

describe('water on a square of land', () => {
  const [cells, wide] = [96, 40];
  const land = plain(cells, wide);
  const dry = new Uint8Array(cells * cells);
  const { heights, streams } = wearDown(land, dry, cells, wide, WEAR);

  it('leaves it by the border, and none of it is lost', () => {
    let out = 0;
    for (let at = 0; at < streams.length; at += 1) {
      const [i, row] = [at % cells, Math.floor(at / cells)];
      if (i === 0 || row === 0 || i === cells - 1 || row === cells - 1) out += streams[at]!;
    }
    expect(out / (cells * wide) ** 2).toBeCloseTo(1, 4);
  });

  it('leaves fewer closed hollows than there were', () => {
    expect(hollows(land, cells)).toBeGreaterThan(20);
    expect(hollows(heights, cells)).toBeLessThan(0.5 * hollows(land, cells));
  });

  it('gathers in valleys that lie lower than the land beside them', () => {
    let [lower, places] = [0, 0];
    for (let row = 2; row < cells - 2; row += 1)
      for (let i = 2; i < cells - 2; i += 1) {
        const at = row * cells + i;
        if (streams[at]! < 1.5e5) continue;
        const mean =
          (heights[at - 2]! +
            heights[at + 2]! +
            heights[at - 2 * cells]! +
            heights[at + 2 * cells]!) /
          4;
        places += 1;
        if (heights[at]! < mean) lower += 1;
      }
    expect(places).toBeGreaterThan(100);
    expect(lower / places).toBeGreaterThan(0.85);
  });

  it('touches neither the sea nor the border', () => {
    const sea = dry.slice();
    for (let at = 0; at < sea.length; at += 1) if (at % cells < 20) sea[at] = 1;
    const worn = wearDown(land, sea, cells, wide, WEAR).heights;
    for (let at = 0; at < sea.length; at += 1)
      if (sea[at] || at < cells) expect(worn[at]).toBe(land[at]);
  });
});

function landOf(planet: Planet): { terrain: Terrain; frame: SiteFrame } {
  const facts = derivePlanet(planet.parameters);
  const terrain = new Terrain(createLook(planet, facts));
  const { siteAngleDegrees, tidallyLocked } = planet.parameters;
  const giant = giantBearing(planet.parameters, facts);
  const { up } = chooseSite(terrain, siteAngleDegrees, tidallyLocked, giant);
  terrain.prepare(up, 190, 430);
  const frame = frameAt(up, terrain.look.radius + terrain.sample(up, 1).height);
  return { terrain, frame };
}

describe('the worn land around a town', () => {
  it.each([
    ['a dry world', findPreset('mars')],
    ['a world with a sea', findPreset('maren')],
    ['a world drawn by lot', generatePlanet(95825)],
    ['a world with craters beside its sea', generatePlanet(1098)],
  ])('of %s spares the town and the coast, and is the same each time', (_, planet) => {
    const { terrain, frame } = landOf(planet);
    const radius = terrain.look.radius;
    const worn = wearLand(terrain, frame)!;
    for (let angle = 0; angle < 6.2; angle += 0.5)
      for (const away of [0, 300, 850]) {
        const [x, z] = [Math.sin(angle) * away, Math.cos(angle) * away];
        expect(
          Math.abs(wornLift(worn, frame, radius, directionOnMap(frame, radius, x, z), 2)),
        ).toBeLessThan(0.01);
      }
    let changed = 0;
    for (let angle = 0; angle < 6.2; angle += 0.1)
      for (const away of [2500, 5000, 9000, 20000]) {
        const d = directionOnMap(frame, radius, Math.sin(angle) * away, Math.cos(angle) * away);
        terrain.change = null;
        const before = terrain.sample(d, 0.011 * away);
        terrain.change = changeOf(worn, frame, terrain.look);
        const after = terrain.sample(d, 0.011 * away);
        // No land sinks into the sea, and nothing rises from it.
        if (terrain.look.sea.kind !== 'none') expect(after.aboveSea > 0).toBe(before.aboveSea > 0);
        if (Math.abs(after.height - before.height) > 2) changed += 1;
      }
    expect(changed).toBeGreaterThan(40);
    expect(worn.values.every((value) => Number.isFinite(DataUtils.fromHalfFloat(value)))).toBe(
      true,
    );
    terrain.change = null;
    expect(wearLand(terrain, frame)!.values).toEqual(worn.values);
  });

  it('follows from what a world is', () => {
    const wears = (planet: Planet): ReturnType<typeof wearOf> =>
      wearOf(createLook(planet, derivePlanet(planet.parameters)));
    expect(wears(generatePlanet(2)).water).toBe(0);
    const { terrain, frame } = landOf(generatePlanet(2));
    expect(wearLand(terrain, frame)).toBeNull();
    expect(wears(findPreset('maren')).water).toBeGreaterThan(2);
    expect(wears(findPreset('starless')).water).toBeLessThan(wears(findPreset('maren')).water);
  });
});
