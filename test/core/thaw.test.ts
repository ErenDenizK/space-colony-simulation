import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { findThaw } from '../../src/core/planet/thaw.ts';

describe('the belt in which water flows', () => {
  it('holds the planet whose sea is open', () => {
    const { parameters } = findPreset('undine');
    const { innerAu, outerAu } = findThaw(parameters)!;
    expect(innerAu).toBeLessThan(parameters.orbitAu);
    expect(outerAu).toBeGreaterThan(parameters.orbitAu);
  });

  it('ends where the sea of the same world freezes', () => {
    const { parameters } = findPreset('undine');
    const { innerAu, outerAu } = findThaw(parameters)!;
    const waterAt = (orbitAu: number): string => derivePlanet({ ...parameters, orbitAu }).water;
    expect(waterAt(outerAu * 0.97)).toBe('sea');
    expect(waterAt(outerAu * 1.03)).toBe('ice');
    expect(waterAt(innerAu * 1.03)).toBe('sea');
    expect(waterAt(innerAu * 0.97)).not.toBe('sea');
  });

  it('does not exist without a star, nor where the air is too thin for any water', () => {
    expect(findThaw(findPreset('starless').parameters)).toBeNull();
    const mars = findPreset('mars').parameters;
    expect(findThaw({ ...mars, pressureBar: 0.002 })).toBeNull();
  });

  it('does not depend on where the planet is now, and is in order on imagined worlds', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const { parameters } = generatePlanet(seed);
      const belt = findThaw(parameters);
      expect(findThaw({ ...parameters, orbitAu: 3 })).toEqual(belt);
      if (belt) expect(belt.outerAu).toBeGreaterThan(belt.innerAu);
    }
  });
});
