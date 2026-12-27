import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { seasonOn } from '../../src/core/planet/seasons.ts';

function marsWith(changes: Partial<PlanetParameters>) {
  return derivePlanet({ ...findPreset('mars').parameters, ...changes });
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

describe('the seasons', () => {
  it('keep their yearly means', () => {
    const { seasons } = marsWith({ eccentricity: 0.4 }).site;
    expect(mean(seasons.light)).toBeCloseTo(1, 6);
    expect(Math.abs(mean(seasons.kelvin))).toBeLessThan(0.5);
  });

  it('do not exist on a round orbit without a leaning axis', () => {
    const { seasons } = marsWith({ eccentricity: 0, axialTiltDegrees: 0 }).site;
    expect(seasons.winterLight).toBeCloseTo(1, 6);
    expect(seasons.swingKelvin).toBeCloseTo(0, 6);
  });

  it('grow with the lean of the axis and with the stretch of the orbit', () => {
    const light = (changes: Partial<PlanetParameters>): number =>
      marsWith(changes).site.seasons.winterLight;
    expect(light({ axialTiltDegrees: 45 })).toBeLessThan(light({ axialTiltDegrees: 25 }));
    expect(light({ eccentricity: 0.5, axialTiltDegrees: 0 })).toBeLessThan(
      light({ eccentricity: 0.1, axialTiltDegrees: 0 }),
    );
    expect(marsWith({ eccentricity: 0.5, axialTiltDegrees: 0 }).site.seasons.reason).toBe('orbit');
  });

  it('bring the polar night', () => {
    const facts = marsWith({ siteAngleDegrees: 80 });
    expect(facts.site.seasons.winterLight).toBe(0);
    const { yearDays } = facts;
    const days = Array.from({ length: 200 }, (_, i) => (i * (yearDays ?? 0)) / 200);
    const dark = days.filter((day) => seasonOn(facts.site.seasons, yearDays, day).light === 0);
    expect(dark.length).toBeGreaterThan(40);
  });

  it('do not reach worlds whose year is over in a few days', () => {
    const facts = derivePlanet(findPreset('trappist-1e').parameters);
    expect(seasonOn(facts.site.seasons, facts.yearDays, 3)).toEqual({ light: 1, kelvin: 0 });
  });
});
