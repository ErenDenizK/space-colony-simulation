import { describe, expect, it } from 'vitest';
import { checkPlanet } from '../../src/core/planet/check.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { whyIdle } from '../../src/core/planet/idle.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import {
  NO_CALIBRATION,
  PARAMETER_DEFINITIONS,
  type PlanetParameters,
} from '../../src/core/planet/parameters.ts';
import { derivePlanet, frostPressureBar, lightThrough } from '../../src/core/planet/physics.ts';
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

  it('gives Venus the long day of a planet that spins backward', () => {
    const { parameters } = findPreset('venus');
    const facts = derivePlanet({ ...parameters, siteAltitudeKilometers: 0 });
    expectWithin(facts.site.dayHours, 116.75 * 24, 0.01);
    // The winds carry a floating settlement around the planet in about six days.
    expectWithin(derivePlanet(parameters).site.dayHours, 150, 0.1);
  });

  it('dims panels under dust as Opportunity saw it, and far less under cloud', () => {
    expect(lightThrough(0, 0, 0.6)).toBeCloseTo(1, 5);
    // 645 watt-hours a day before the storm of 2018, and 22 at an optical depth of 10.8.
    expect(lightThrough(10.8, 0, 0.6)).toBeGreaterThan(0.02);
    expect(lightThrough(10.8, 0, 0.6)).toBeLessThan(0.06);
    expect(lightThrough(0, 10.8, 0.6)).toBeGreaterThan(0.35);
    // Low light has a longer way through the same cloud.
    expect(lightThrough(0, 3, 0.15)).toBeLessThan(lightThrough(0, 3, 0.8));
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

/** What a visitor would call a planet after one look. */
function whatIsStriking({ parameters }: Planet): string {
  const facts = derivePlanet(parameters);
  const { air, water, surfaceKelvin, surfacePressureBar: bar, frostBar } = facts;
  const wet = parameters.waterCoverage > 0.15;
  if (!facts.star) return 'no star';
  if (air.o2 > 0.05) return 'oxygen';
  if (surfaceKelvin > 390 && bar > 0.1) return 'furnace';
  if (air.h2 > 0.5 && bar > 0.01) return 'hydrogen';
  if (air.ch4 > 0.004 && surfaceKelvin < 130 && bar > 0.05) return 'methane';
  if (facts.heatFromBelow > 0.8) return 'volcanoes';
  if (parameters.tidallyLocked && parameters.siteAngleDegrees > 77 && bar > 0.05) return 'dusk';
  if (water === 'sea') return 'sea';
  if (frostBar > Math.max(bar, 0.01)) return 'frozen air';
  if (wet) return bar > 0.001 ? 'ice under air' : 'ice without air';
  if (bar < 0.001) return 'bare rock';
  return bar < 0.15 ? 'thin air' : 'heavy air';
}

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

  it('differ from each other in kind, and no kind rules', () => {
    const count = new Map<string, number>();
    for (const planet of planets) {
      const kind = whatIsStriking(planet);
      count.set(kind, (count.get(kind) ?? 0) + 1);
    }
    // Chance alone once made two of three planets thin, dry, and cold.
    expect(count.size).toBeGreaterThanOrEqual(12);
    for (const [kind, number] of count) {
      expect(number, kind).toBeGreaterThanOrEqual(3);
      expect(number, kind).toBeLessThan(planets.length * 0.2);
    }
  });

  it('are dusty where the wind can lift dust, and clear elsewhere', () => {
    const dry = planets.filter(
      ({ parameters }) =>
        parameters.waterCoverage < 0.1 &&
        parameters.air.ch4 < 0.005 &&
        parameters.siteAltitudeKilometers === 0,
    );
    const push = (planet: Planet): number => {
      const facts = derivePlanet(planet.parameters);
      return (
        (0.5 * facts.site.airDensity * (3 * planet.parameters.windMetersPerSecond) ** 2) /
        facts.gravity
      );
    };
    const calm = dry.filter((planet) => push(planet) < 0.4);
    const windy = dry.filter((planet) => push(planet) > 4);
    expect(calm.length).toBeGreaterThan(5);
    expect(windy.length).toBeGreaterThan(5);
    const middle = (some: Planet[]): number =>
      some.map(({ parameters }) => parameters.hazeOpticalDepth).sort((x, y) => x - y)[
        some.length >> 1
      ]!;
    expect(middle(calm)).toBeLessThan(0.1);
    expect(middle(windy)).toBeGreaterThan(0.35);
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

describe('a settlement afloat', () => {
  it('cannot hang in air that would melt its machines', () => {
    const venus = findPreset('venus').parameters;
    const low = { ...venus, siteAltitudeKilometers: 5 };
    const issues = checkPlanet(low, derivePlanet(low));
    expect(issues.some((issue) => issue.severity === 'impossible')).toBe(true);
  });
});

describe('clouds over Mars', () => {
  it('only ever cool it as they thicken, and let it settle', () => {
    const { parameters } = findPreset('mars');
    let before = Infinity;
    for (let cloudOpticalDepth = 0; cloudOpticalDepth <= 40; cloudOpticalDepth += 0.2) {
      const { surfaceKelvin } = derivePlanet({ ...parameters, cloudOpticalDepth });
      expect(surfaceKelvin, String(cloudOpticalDepth)).toBeLessThan(before + 0.05);
      before = surfaceKelvin;
    }
  });

  it('are gone where there is no air, and dust with them', () => {
    const facts = derivePlanet({
      ...findPreset('mars').parameters,
      ...{ pressureBar: 0, cloudOpticalDepth: 40, hazeOpticalDepth: 4 },
    });
    expect([facts.cloudOpticalDepth, facts.hazeOpticalDepth]).toEqual([0, 0]);
  });
});

describe('the air far above the ground', () => {
  const at = (kilometers: number) =>
    derivePlanet({ ...findPreset('mars').parameters, siteAltitudeKilometers: kilometers }).site;

  it('cools only to the warmth that the planet gives off, and goes on thinning', () => {
    // On Mars, the air stays near 140 to 180 K from 40 km up (Viking and Pathfinder, on the way down).
    for (const kilometers of [60, 70, 80]) {
      expect(at(kilometers).temperatureKelvin).toBeGreaterThan(140);
      expect(at(kilometers).temperatureKelvin).toBeLessThan(190);
    }
    expect(at(80).pressureBar).toBeLessThan(at(70).pressureBar / 2);
  });
});

describe('a value that is said to change nothing', () => {
  const planets = [...PRESETS, ...Array.from({ length: 40 }, (_, i) => generatePlanet(9100 + i))];

  it('changes nothing for the settlement', () => {
    let checked = 0;
    for (const planet of planets) {
      const facts = derivePlanet(planet.parameters);
      for (const { key, minimum, maximum } of PARAMETER_DEFINITIONS) {
        if (key === 'supplyCargoTonnes') continue;
        if (whyIdle(key, planet.parameters, facts) === null) continue;
        for (const value of [minimum, maximum]) {
          checked += 1;
          expect(derivePlanet({ ...planet.parameters, [key]: value }), key).toEqual(facts);
        }
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
