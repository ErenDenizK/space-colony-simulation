import { describe, expect, it } from 'vitest';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { findThaw } from '../../src/core/planet/thaw.ts';

const kelvinAt = (id: string, orbitAu: number): number =>
  derivePlanet({ ...findPreset(id).parameters, orbitAu }).site.temperatureKelvin;

describe('the belt in which water flows', () => {
  it('holds the planet whose sea is open', () => {
    const { parameters } = findPreset('undine');
    const { innerAu, outerAu } = findThaw(parameters)!;
    expect(innerAu).toBeLessThan(parameters.orbitAu);
    expect(outerAu).toBeGreaterThan(parameters.orbitAu);
  });

  it('ends where water freezes, by the same climate as that of the colony', () => {
    const { outerAu } = findThaw(findPreset('undine').parameters)!;
    expect(kelvinAt('undine', outerAu * 0.97)).toBeGreaterThan(273.15);
    expect(kelvinAt('undine', outerAu * 1.03)).toBeLessThan(273.15);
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
