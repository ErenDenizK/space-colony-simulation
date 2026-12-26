/** Where a town is founded. */

import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';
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
      // Without any land, the town floats.
      if (look.sea.kind === 'none' || look.cloudWorld || look.landless) continue;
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
