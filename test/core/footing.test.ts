import { describe, expect, it } from 'vitest';
import { deriveFooting, type Footing } from '../../src/core/planet/footing.ts';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';

function footingOf(id: string, changes: Partial<PlanetParameters> = {}): Footing {
  const parameters = { ...findPreset(id).parameters, ...changes };
  return deriveFooting(parameters, derivePlanet(parameters));
}

const AIRLESS = { pressureBar: 0, windMetersPerSecond: 0, hazeOpticalDepth: 0 };

describe('what the ground feels like', () => {
  it('keeps a print on an airless world for millions of years, with sharp edges', () => {
    const moon = footingOf('mars', { ...AIRLESS, massEarth: 0.0123, groundIceShare: 0 });
    expect(moon.printDays / 365).toBeGreaterThan(1e6);
    expect(moon.holdsEdges).toBeGreaterThan(0.8);
    expect(moon.rippleMeters).toBe(0);
    // Boots of Apollo sank about one centimeter.
    expect(moon.sinkMillimeters).toBeGreaterThan(4);
    expect(moon.sinkMillimeters).toBeLessThan(20);
  });

  it('lays wide ripples under the thin air of Mars and narrow ones under thick air', () => {
    expect(footingOf('mars').rippleMeters).toBeGreaterThan(1);
    expect(footingOf('mars').rippleMeters).toBeLessThan(4);
    expect(footingOf('trappist-1e').rippleMeters).toBeLessThan(0.3);
  });

  it('makes one planet wet under its star, loose in between, and crusted in its night', () => {
    const [day, dusk, night] = [38, 81, 112].map((siteAngleDegrees) =>
      footingOf('trappist-1e', { siteAngleDegrees }),
    );
    expect(day!.liquid).toBe('water');
    expect(day!.wet).toBeGreaterThan(0.4);
    expect(dusk!.wet).toBeLessThan(0.05);
    expect(dusk!.loose).toBeGreaterThan(0.6);
    expect(night!.crusted).toBeGreaterThan(0.7);
    expect(night!.frozen).toBeGreaterThan(0.6);
    expect(night!.sinkMillimeters).toBeLessThan(dusk!.sinkMillimeters);
  });

  it('wipes out prints faster where the wind lifts sand', () => {
    const windy = footingOf('trappist-1e', { windMetersPerSecond: 12 });
    const calm = footingOf('trappist-1e', { windMetersPerSecond: 1 });
    expect(windy.windReach).toBeGreaterThan(1);
    expect(windy.printDays).toBeLessThan(10);
    expect(calm.printDays).toBeGreaterThan(365);
  });

  it('stays within its ranges on every preset', () => {
    for (const { id } of PRESETS) {
      const footing = footingOf(id);
      for (const key of [
        'loose',
        'frozen',
        'wet',
        'snow',
        'crusted',
        'holdsEdges',
        'clings',
      ] as const) {
        expect(footing[key], `${id} ${key}`).toBeGreaterThanOrEqual(0);
        expect(footing[key], `${id} ${key}`).toBeLessThanOrEqual(1);
      }
      expect(footing.printDays, id).toBeGreaterThan(0);
      expect(footing.sinkMillimeters, id).toBeGreaterThan(0);
    }
  });
});
