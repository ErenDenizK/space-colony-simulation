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
  sidedNight,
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

  it('takes over evenly as the day begins', () => {
    for (const way of BLACK_SKIES) {
      const days = Array.from({ length: 201 }, (_, i) => blackDay(way, 1, i / 200));
      expect(days[0]!.rules).toBe(0);
      expect(days.at(-1)!.rules).toBe(1);
      for (let i = 1; i < days.length; i += 1) {
        expect(days[i]!.rules - days[i - 1]!.rules).toBeLessThan(0.03);
        expect(Math.abs(days[i]!.stops - days[i - 1]!.stops)).toBeLessThan(0.05);
      }
    }
  });

  it('has three ways that differ by what the eye has settled for', () => {
    const [glare, stars, lamps] = BLACK_SKIES.map((way) => blackDay(way, 1, 1));
    expect(glare!.stops).toBeGreaterThan(stars!.stops + 0.8);
    expect(stars!.stops).toBeGreaterThan(lamps!.stops + 0.8);
    expect(stars!.band).toBeGreaterThan(10 * Math.max(glare!.band, lamps!.band));
    expect(lamps!.lamps).toBeGreaterThan(stars!.lamps);
  });
});

describe('a night with a side', () => {
  const shares = Array.from({ length: 21 }, (_, i) => i / 20);

  it('gives level ground the same light, whatever shares of it come from one side', () => {
    for (const dome of shares) {
      const { beam, dome: even } = sidedNight(dome, 1);
      expect((1 - dome) * beam + dome * even).toBeCloseTo(1.5);
      expect(beam / even).toBeCloseTo(3.4 / 0.6);
    }
  });

  it('changes nothing for an eye in orbit, and grows evenly on the way down', () => {
    for (const dome of shares) {
      expect(sidedNight(dome, 0)).toEqual({ beam: 1, dome: 1 });
      const beams = shares.map((near) => sidedNight(dome, near).beam);
      for (let i = 2; i < beams.length; i += 1)
        expect(beams[i]! - beams[i - 1]!).toBeCloseTo(beams[1]! - beams[0]!);
    }
  });
});
