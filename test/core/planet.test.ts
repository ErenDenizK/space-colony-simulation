import { describe, expect, it } from 'vitest';
import { checkPlanet } from '../../src/core/planet/check.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import {
  NO_CALIBRATION,
  PARAMETER_DEFINITIONS,
  type PlanetParameters,
} from '../../src/core/planet/parameters.ts';
import { derivePlanet, frostPressureBar } from '../../src/core/planet/physics.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';

const EARTH: PlanetParameters = {
  ...findPreset('mars').parameters,
  orbitAu: 1,
  eccentricity: 0.0167,
  axialTiltDegrees: 23.4,
  rotationHours: 23.934,
  massEarth: 1,
  ironShare: 0.33,
  internalHeat: 0.087,
  magneticField: 1,
  pressureBar: 1.013,
  air: { co2: 0.0004, n2: 0.78, o2: 0.21, h2: 0, ch4: 0 },
  hazeOpticalDepth: 0.1,
  cloudOpticalDepth: 3.5,
  waterCoverage: 0.7,
  calibration: NO_CALIBRATION,
};

/** Checks that a value is within a relative distance of a published one. */
function expectWithin(actual: number, published: number, share: number): void {
  expect(actual).toBeGreaterThan(published * (1 - share));
  expect(actual).toBeLessThan(published * (1 + share));
}

describe('planet physics against published values', () => {
  it('reproduces Mars', () => {
    const facts = derivePlanet(findPreset('mars').parameters);
    expectWithin(facts.radiusKilometers, 3389.5, 0.005);
    expectWithin(facts.gravity, 3.73, 0.01);
    expectWithin(facts.escapeVelocityKms, 5.03, 0.01);
    expectWithin(facts.yearDays ?? 0, 686.98, 0.002);
    expectWithin(facts.site.dayHours, 24.6597, 0.001);
    expectWithin(facts.starlight, 586.2, 0.01);
    expectWithin(facts.equilibriumKelvin, 209.8, 0.01);
    expectWithin(facts.surfaceKelvin, 210, 0.03);
    expectWithin(facts.scaleHeightKilometers, 11.1, 0.03);
    expectWithin(facts.site.radiationMilliSievertPerYear, 0.64 * 365.25, 0.12);
  });

  it('reproduces Venus on the ground and in the clouds', () => {
    const facts = derivePlanet(findPreset('venus').parameters);
    expectWithin(facts.gravity, 8.87, 0.01);
    expectWithin(facts.surfaceKelvin, 737, 0.02);
    expectWithin(facts.site.temperatureKelvin, 312, 0.03);
    expectWithin(facts.site.pressureBar, 0.62, 0.1);
    expect(facts.site.kind).toBe('floating');
  });

  it('reproduces TRAPPIST-1 and its fourth planet', () => {
    const facts = derivePlanet(findPreset('trappist-1e').parameters);
    expectWithin(facts.star?.temperatureKelvin ?? 0, 2566, 0.01);
    expectWithin(facts.insolationEarth, 0.646, 0.02);
    expectWithin(facts.yearDays ?? 0, 6.101, 0.005);
    expectWithin(facts.radiusKilometers, 0.92 * 6371, 0.005);
    expectWithin(facts.gravity, 0.817 * 9.81, 0.01);
  });

  it('lands near Earth without any calibration', () => {
    const facts = derivePlanet(EARTH);
    expectWithin(facts.radiusKilometers, 6371, 0.01);
    expectWithin(facts.gravity, 9.81, 0.01);
    expectWithin(facts.escapeVelocityKms, 11.19, 0.01);
    expectWithin(facts.surfaceKelvin, 288, 0.03);
    expectWithin(facts.albedo, 0.3, 0.1);
    expectWithin(facts.rayleighOpticalDepth[1], 0.097, 0.05);
    expect(facts.water).toBe('sea');
  });

  it('freezes carbon dioxide where Mars does', () => {
    expectWithin(frostPressureBar('co2', 148), 0.0061, 0.1);
  });

  it('leaves the starless planet with frozen nitrogen under hydrogen air', () => {
    const facts = derivePlanet(findPreset('starless').parameters);
    expect(facts.star).toBeNull();
    expect(facts.surfaceKelvin).toBeLessThan(60);
    expect(facts.frozenBar.n2).toBeGreaterThan(0.1);
    expect(facts.air.h2).toBeGreaterThan(0.8);
    expect(facts.site.panelLight).toBe(0);
  });
});

describe('presets', () => {
  it('stay inside the limits of every control and break no law', () => {
    for (const planet of PRESETS) {
      for (const definition of PARAMETER_DEFINITIONS) {
        const value = planet.parameters[definition.key];
        expect(value, `${planet.id} ${definition.key}`).toBeGreaterThanOrEqual(definition.minimum);
        expect(value, `${planet.id} ${definition.key}`).toBeLessThanOrEqual(definition.maximum);
      }
      const issues = checkPlanet(planet.parameters, derivePlanet(planet.parameters));
      expect(issues.filter((issue) => issue.severity === 'impossible')).toEqual([]);
    }
  });
});

describe('generated planets', () => {
  const planets = Array.from({ length: 300 }, (_, index) => generatePlanet(index + 1));

  it('are the same for the same seed', () => {
    expect(generatePlanet(42)).toEqual(generatePlanet(42));
    expect(generatePlanet(42).parameters).not.toEqual(generatePlanet(43).parameters);
  });

  it('agree with themselves', () => {
    for (const planet of planets) {
      const facts = derivePlanet(planet.parameters);
      const serious = checkPlanet(planet.parameters, facts).filter(
        (issue) => issue.severity !== 'note',
      );
      expect(serious, planet.id).toEqual([]);
      expect(Number.isFinite(facts.site.temperatureKelvin)).toBe(true);
      expect(facts.site.pressureBar).toBeGreaterThanOrEqual(0);
      if (!facts.star) expect(facts.site.panelLight).toBe(0);
      if (facts.water === 'sea') expect(facts.surfaceKelvin).toBeGreaterThan(260);
    }
  });

  it('differ from each other in kind', () => {
    const kinds = new Set(
      planets.map((planet) => {
        const facts = derivePlanet(planet.parameters);
        return `${facts.star ? 'star' : 'dark'} ${facts.site.kind} ${facts.water}`;
      }),
    );
    expect(kinds.size).toBeGreaterThanOrEqual(6);
  });
});

describe('impossible edits', () => {
  it('explains why a small warm planet cannot hold hydrogen', () => {
    const parameters: PlanetParameters = {
      ...findPreset('mars').parameters,
      air: { co2: 0, n2: 0, o2: 0, h2: 1, ch4: 0 },
      pressureBar: 1,
    };
    const issues = checkPlanet(parameters, derivePlanet(parameters));
    expect(issues.some((issue) => issue.message.includes('hold hydrogen'))).toBe(true);
  });

  it('refuses a settlement that floats in thin air', () => {
    const parameters = { ...findPreset('mars').parameters, siteAltitudeKilometers: 20 };
    const issues = checkPlanet(parameters, derivePlanet(parameters));
    expect(issues.some((issue) => issue.severity === 'impossible')).toBe(true);
  });
});
