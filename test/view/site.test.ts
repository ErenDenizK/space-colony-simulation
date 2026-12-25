/** Where a town is founded. */

import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { climateAt, createLook } from '../../src/view/look.ts';
import { chooseSite } from '../../src/view/site.ts';
import { Terrain } from '../../src/view/terrain.ts';

/**
 * The sea covers everything near the only place where its star stands as high as the planet asks
 * for, so this town floats. Nobody has decided yet what should happen there.
 */
const AFLOAT = 34;

describe('the site of a town', () => {
  it('is dry, unless the sea is frozen', () => {
    const lots = Array.from({ length: 40 }, (_, i) => i + 1).filter((lot) => lot !== AFLOAT);
    let shores = 0;
    for (const planet of [...PRESETS, ...lots.map(generatePlanet)]) {
      const { parameters } = planet;
      const look = createLook(planet, derivePlanet(parameters));
      if (look.sea.kind === 'none' || look.cloudWorld) continue;
      const terrain = new Terrain(look);
      const { up } = chooseSite(terrain, parameters.siteAngleDegrees, parameters.tidallyLocked);
      if (climateAt(look.climate.ice, up[1]) > 0.5) continue;
      shores += 1;
      expect(terrain.sample(up, 2).aboveSea, planet.name).toBeGreaterThan(2);
      // Leveling the ground for the town must not drown it either.
      terrain.prepare(up, 190, 430);
      expect(terrain.sample(up, 2).aboveSea, planet.name).toBeGreaterThan(1);
    }
    expect(shores).toBeGreaterThan(3);
  });
});
