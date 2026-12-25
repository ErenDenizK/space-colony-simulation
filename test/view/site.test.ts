/** Where a town is founded. */

import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
import { buildCloudMap } from '../../src/view/clouds.ts';
import { climateAt, createLook } from '../../src/view/look.ts';
import { chooseSite, coastShape, type Site } from '../../src/view/site.ts';
import { giantBearing } from '../../src/view/sky.ts';
import { Terrain, directionFromSite, frameAt } from '../../src/view/terrain.ts';

/** A world with a sea, and the town on it, founded as the page founds it. */
function founded(planet: Planet): { terrain: Terrain; site: Site } {
  const { parameters } = planet;
  const facts = derivePlanet(parameters);
  const terrain = new Terrain(createLook(planet, facts));
  const giant = giantBearing(parameters, facts);
  const site = chooseSite(terrain, parameters.siteAngleDegrees, parameters.tidallyLocked, giant);
  return { terrain, site };
}

describe('the site of a town', () => {
  it('is dry, unless the sea is frozen, and above the largest waves', () => {
    const lots = Array.from({ length: 40 }, (_, i) => i + 1);
    let shores = 0;
    for (const planet of [...PRESETS, ...lots.map(generatePlanet)]) {
      const look = createLook(planet, derivePlanet(planet.parameters));
      if (look.sea.kind === 'none' || look.cloudWorld) continue;
      const { terrain, site } = founded(planet);
      const { up, against } = site;
      if (climateAt(look.climate.ice, up[1]) > 0.5) continue;
      shores += 1;
      expect(terrain.sample(up, 2).aboveSea, planet.name).toBeGreaterThan(2);
      // Leveling the ground for the town must not drown it either.
      terrain.prepare(up, 190, 430);
      const town = terrain.sample(up, 2).aboveSea;
      expect(town, planet.name).toBeGreaterThan(1 + look.sea.stormReach);
      // It has not fled from the sea either.
      if (PRESETS.includes(planet)) expect(against, planet.name).toBe('shore');
      if (against === 'shore') expect(town, planet.name).toBeLessThan(15);
    }
    expect(shores).toBeGreaterThan(3);
  });

  it('lies on a coast that has shape on the map', () => {
    for (const id of ['trappist-1e', 'maren']) {
      const { terrain, site } = founded(findPreset(id));
      expect(coastShape(terrain, site.up), id).toBeGreaterThan(0.5);
    }
    // A world without water has no coast.
    const { terrain, site } = founded(findPreset('mars'));
    expect(coastShape(terrain, site.up)).toBe(0);
  });

  it('shows its coast from space, where the sky has a gap that is wide enough', () => {
    for (const id of ['trappist-1e', 'maren']) {
      const planet = findPreset(id);
      const { terrain, site } = founded(planet);
      const { look } = terrain;
      const frame = frameAt(site.up, look.radius);
      const { data, width, height, turn } = buildCloudMap(look, planet.parameters, frame)!;
      const isVeiled = (degrees: number, angle: number): boolean => {
        const r = Math.tan((degrees * Math.PI) / 180) * look.radius;
        const d = directionFromSite(frame, Math.sin(angle) * r, 0, Math.cos(angle) * r);
        const row = Math.floor((Math.asin(d[1]) / Math.PI + 0.5) * height);
        const round = (Math.atan2(d[2], d[0]) + turn) / (Math.PI * 2) + 0.5;
        const column = Math.floor((round - Math.floor(round)) * width);
        return data[row * width + column]! > (1 - look.cloud.coverage) * 255;
      };
      let veiled = 0;
      let all = 0;
      for (const degrees of [3, 6, 9, 12])
        for (let i = 0; i < 40; i += 1) {
          all += degrees;
          if (isVeiled(degrees, (i / 40) * Math.PI * 2)) veiled += degrees;
        }
      expect(veiled / all, id).toBeLessThan(0.45);
    }
  });

  it('has a bed of sand before it, over which waves can arrive', () => {
    const { terrain, site } = founded(findPreset('trappist-1e'));
    const { up, front } = site;
    terrain.prepare(up, 190, 430);
    const frame = frameAt(up, terrain.look.radius);
    const ahead = Array.from({ length: 30 }, (_, i) => {
      const r = 10 * i;
      const d = directionFromSite(frame, Math.sin(front) * r, 0, Math.cos(front) * r);
      return terrain.sample(d, 2).aboveSea;
    });
    const wet = ahead.filter((height) => height < 0);
    expect(wet.length).toBeGreaterThan(8);
    expect(Math.min(...wet)).toBeGreaterThan(-5);
  });
});
