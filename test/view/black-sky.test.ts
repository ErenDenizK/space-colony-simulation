import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import {
  bareShare,
  BLACK_SKIES,
  blackDay,
  blackSkyOf,
  NO_BLACK_DAY,
  thrownInto,
} from '../../src/view/black-sky.ts';
import { createLook } from '../../src/view/look.ts';

const bareOf = (planet: Planet): number =>
  bareShare(createLook(planet, derivePlanet(planet.parameters)));

describe('a black sky', () => {
  it('belongs to worlds without air, and to none of those that are known here', () => {
    for (const planet of PRESETS) expect(bareOf(planet), planet.id).toBe(0);
    const worlds = Array.from({ length: 80 }, (_, i) => generatePlanet(i + 1));
    for (const planet of worlds) {
      const { pressureBar } = derivePlanet(planet.parameters).site;
      const { hazeOpticalDepth } = planet.parameters;
      if (pressureBar < 1e-5 && hazeOpticalDepth === 0) expect(bareOf(planet), planet.name).toBe(1);
      if (pressureBar > 0.3) expect(bareOf(planet), planet.name).toBe(0);
    }
  });

  it('goes away bit by bit as air comes in', () => {
    const planet = generatePlanet(2);
    const shares = Array.from({ length: 60 }, (_, i) =>
      bareOf({
        ...planet,
        parameters: { ...planet.parameters, pressureBar: 10 ** (-6 + i / 8) },
      }),
    );
    expect(shares[0]).toBe(1);
    expect(shares.at(-1)).toBe(0);
    for (let i = 1; i < shares.length; i += 1) {
      expect(shares[i]!).toBeLessThanOrEqual(shares[i - 1]!);
      expect(shares[i - 1]! - shares[i]!).toBeLessThan(0.45);
    }
  });

  it('changes nothing unless somebody asks for it, and nothing by night', () => {
    expect(blackDay(null, 1, 1)).toEqual(NO_BLACK_DAY);
    for (const way of BLACK_SKIES) {
      expect(blackDay(way, 0, 1)).toEqual(NO_BLACK_DAY);
      expect(blackDay(way, 1, 0)).toEqual(NO_BLACK_DAY);
      expect(blackSkyOf(way)).toBe(way);
    }
    expect(blackSkyOf('nothing')).toBeNull();
    expect(blackSkyOf(null)).toBeNull();
  });

  it('has three ways that differ by what the eye has settled for', () => {
    const [glare, stars, lamps] = BLACK_SKIES.map((way) => blackDay(way, 1, 1));
    expect(glare!.stops).toBeGreaterThan(stars!.stops + 0.8);
    expect(stars!.stops).toBeGreaterThan(lamps!.stops + 0.8);
    expect(stars!.band).toBeGreaterThan(10 * Math.max(glare!.band, lamps!.band));
    expect(lamps!.lamps).toBeGreaterThan(stars!.lamps);
  });
});

describe('light that lit ground throws into a shadow', () => {
  it('has the color of the ground, and is a small part of what the ground gets', () => {
    const [r, g, b] = thrownInto([1, 1, 1], [0.3, 0.15, 0.1], 0.5, 0.05);
    expect(r / g).toBeCloseTo(2);
    expect(g / b).toBeCloseTo(1.5);
    expect(r).toBeLessThan((0.06 * 0.3 * 0.5) / Math.PI);
  });

  it('is gone with the star', () => {
    expect(thrownInto([1, 1, 1], [0.3, 0.3, 0.3], -0.1, 0.05)).toEqual([0, 0, 0]);
  });
});
