/** Light of the sky on faces that look different ways, and dust on what stands outside. */

import { describe, expect, it } from 'vitest';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { buildAirTables, sidesOf } from '../../src/view/air.ts';
import { createLook, type Look } from '../../src/view/look.ts';

function lookOf(id: string): Look {
  const planet = findPreset(id);
  return createLook(planet, derivePlanet(planet.parameters));
}

describe('the sky on upright faces', () => {
  it('lights the side of a low star most, and the far side least, on Mars', () => {
    const { halo, toward, away, beside } = sidesOf(buildAirTables(lookOf('mars')), 0.14);
    for (const c of [0, 1, 2]) {
      expect(toward[c]!).toBeGreaterThan(1.3 * beside[c]!);
      expect(beside[c]!).toBeGreaterThan(away[c]!);
      expect(away[c]!).toBeGreaterThan(0);
      expect(halo[c]!).toBeGreaterThan(0);
    }
  });

  it('has less of a side while the star stands high', () => {
    const tables = buildAirTables(lookOf('mars'));
    const side = (sine: number): number => {
      const { toward, away } = sidesOf(tables, sine);
      return toward[1] / away[1];
    };
    expect(side(0.95)).toBeLessThan(0.6 * side(0.14));
  });
});

describe('dust on what stands outside', () => {
  it('comes from rust, and hides neither towns above clouds nor green worlds', () => {
    expect(lookOf('mars').ground.coat).toBeGreaterThan(0.4);
    expect(lookOf('venus').ground.coat).toBe(0);
    expect(lookOf('maren').ground.coat).toBeLessThan(0.2);
  });
});
