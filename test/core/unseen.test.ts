import { describe, expect, it } from 'vitest';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { deriveUnseen, type Unseen } from '../../src/core/planet/unseen.ts';

function unseenOf(id: string, changes: Partial<PlanetParameters> = {}): Unseen {
  const parameters = { ...findPreset(id).parameters, ...changes };
  return deriveUnseen(parameters, derivePlanet(parameters));
}

describe('what no eye can see', () => {
  it('puts the edge of an Earth-like field ten radii out and its auroras near 72 degrees', () => {
    const earth = unseenOf('mars', { orbitAu: 1, magneticField: 1 });
    expect(earth.windPressure).toBeCloseTo(1, 1);
    expect(earth.standoffRadii).toBeCloseTo(10, 0);
    expect(earth.auroraLatitudeDegrees).toBeGreaterThan(70);
    expect(earth.auroraLatitudeDegrees).toBeLessThan(73);
  });

  it('shrinks the field of a planet close to its star', () => {
    const near = unseenOf('trappist-1e');
    expect(near.standoffRadii).toBeGreaterThan(2);
    expect(near.standoffRadii).toBeLessThan(5);
    expect(near.auroraLatitudeDegrees).toBeLessThan(62);
  });

  it('has no aurora ring without a field, and no edge without a star', () => {
    expect(unseenOf('mars').auroraLatitudeDegrees).toBeNull();
    expect(unseenOf('mars').standoffRadii).toBe(0);
    expect(unseenOf('starless').standoffRadii).toBeNull();
  });

  it('gives the dose of the health rules at the ground, and more higher up', () => {
    const mars = findPreset('mars').parameters;
    const unseen = unseenOf('mars');
    expect(unseen.doseAt(0)).toBeCloseTo(derivePlanet(mars).site.radiationMilliSievertPerYear, 0);
    expect(unseen.doseAt(10)).toBeGreaterThan(unseen.doseAt(0));
    expect(unseen.doseAt(10)).toBeLessThan(unseen.doseInSpace);
  });

  it('finds the height at which thick air has stopped nine tenths of the rays', () => {
    const unseen = unseenOf('trappist-1e');
    expect(unseen.shelterKilometers).toBeGreaterThan(3);
    expect(unseen.doseAt(unseen.shelterKilometers)).toBeCloseTo(unseen.doseInSpace / 10, 1);
    expect(unseenOf('mars', { pressureBar: 0 }).shelterKilometers).toBe(0);
  });

  it('keeps the axis one long, square to the star on a locked planet', () => {
    for (const id of ['mars', 'trappist-1e', 'starless'])
      expect(Math.hypot(...unseenOf(id).axis)).toBeCloseTo(1, 6);
    expect(unseenOf('trappist-1e').axis).toEqual([1, 0, 0]);
  });
});
