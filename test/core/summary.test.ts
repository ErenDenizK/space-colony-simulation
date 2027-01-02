import { describe, expect, it } from 'vitest';
import { checkPlanet } from '../../src/core/planet/check.ts';
import { describePlanet, generatePlanet } from '../../src/core/planet/generate.ts';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { steamBar } from '../../src/core/planet/water.ts';
import { thrown } from '../../tools/strange/draw.ts';

const told = [
  ...Array.from({ length: 300 }, (_, i) => generatePlanet(i + 1).parameters),
  ...Array.from({ length: 200 }, (_, i) => thrown(i + 1).planet.parameters),
].map((parameters) => {
  const facts = derivePlanet(parameters);
  const notes = checkPlanet(parameters, facts).map(({ message }) => message);
  return { parameters, facts, notes, text: describePlanet(parameters, facts) };
});

const says = (id: string, changes: Partial<PlanetParameters> = {}): string => {
  const parameters = { ...findPreset(id).parameters, ...changes };
  return describePlanet(parameters, derivePlanet(parameters));
};
const impossible = (parameters: PlanetParameters): string[] =>
  checkPlanet(parameters, derivePlanet(parameters))
    .filter(({ severity }) => severity === 'impossible')
    .map(({ message }) => message);

describe('air on the ground', () => {
  it('is told exactly where it lies', () => {
    let lying = 0;
    for (const { facts, text } of told) {
      const isLying = Object.values(facts.frozenBar).some((bar) => bar > 0.001);
      if (isLying) lying += 1;
      expect(/frozen|liquid/.test(text), text).toBe(isLying);
    }
    expect(lying).toBeGreaterThan(50);
    expect(says('titan')).not.toContain('frozen');
  });

  it('is called frozen only below the point at which the gas melts', () => {
    const melts = { 'carbon dioxide': 217, nitrogen: 64, oxygen: 55, hydrogen: 14, methane: 91 };
    let liquid = 0;
    for (const { notes } of told)
      for (const note of notes) {
        const [, kelvin, gas, state] =
          /^At (\d+) K, \w+ of the ([a-z ]+) lies (frozen|liquid)/.exec(note) ?? [];
        if (!gas) continue;
        const point = melts[gas as keyof typeof melts];
        if (state === 'liquid') liquid += 1;
        if (state === 'frozen') expect(Number(kelvin), note).toBeLessThanOrEqual(point);
        else expect(Number(kelvin), note).toBeGreaterThanOrEqual(point - 1);
      }
    expect(liquid).toBeGreaterThan(5);
  });
});

describe('the star in a summary', () => {
  it('has the color in which the page draws it, and is missed where there is none', () => {
    for (const { facts, text } of told) {
      const kelvin = facts.star?.temperatureKelvin ?? 0;
      if (text.startsWith('An orange star')) expect(kelvin).toBeLessThan(5300);
      if (text.startsWith('A yellow star')) expect(kelvin).toBeGreaterThanOrEqual(5300);
      if (!facts.star) expect(text).toMatch(/^(No star|A moon of a giant without a star)/);
    }
    expect(says('mars')).toMatch(/^A yellow star/);
    expect(says('mars', { starMassSolar: 0.8 })).toMatch(/^An orange star/);
  });
});

describe('a winter in a summary', () => {
  it('is told where it is hard, by what makes it', () => {
    expect(says('mars')).not.toMatch(/winter|orbit/);
    expect(says('mars', { siteAngleDegrees: 88 })).toMatch(/a winter of 1\d months without sun/);
    expect(says('mars', { eccentricity: 0.6 })).toContain('an orbit that swings far from its star');
    expect(says('mars', { siteAngleDegrees: 88, starMassSolar: 0 })).not.toContain('winter');
  });
});

describe('a sea', () => {
  it('boils where its steam presses as hard as the air', () => {
    // Steam tables: 0.6117 kPa at 0.01 °C, 7.384 at 40, 101.4 at 100, and 198.7 at 120.
    for (const [celsius, kilopascals] of [
      [0.01, 0.6117],
      [40, 7.384],
      [100, 101.4],
      [120, 198.7],
    ] as const)
      expect((steamBar(celsius + 273.15) * 100) / kilopascals).toBeCloseTo(1, 2);
  });

  it('is impossible there, and no world by lot has one', () => {
    const undine = findPreset('undine').parameters;
    expect(impossible(undine)).toEqual([]);
    const near = { ...undine, orbitAu: 0.5 * undine.orbitAu, pressureBar: 0.0001 };
    expect(derivePlanet(near).surfaceKelvin).toBeLessThan(390);
    expect(impossible(near)).toContain('The seas would boil away.');
    for (const { parameters, facts } of told) {
      if (parameters.waterCoverage <= 0.05 || facts.surfaceKelvin <= 273.16) continue;
      expect(steamBar(facts.surfaceKelvin)).toBeLessThanOrEqual(facts.surfacePressureBar);
    }
    // Ice without air does not boil.
    for (const { parameters, facts, notes } of told)
      if (parameters.waterCoverage > 0.05 && facts.surfaceKelvin < 273)
        expect(notes).not.toContain('The seas would boil away.');
  });
});

describe('a trace of hydrogen', () => {
  it('does not make a world impossible once all other air has frozen', () => {
    const titan = findPreset('titan').parameters;
    expect(impossible({ ...titan, starMassSolar: 0 })).toEqual([]);
    const light = { ...titan, air: { co2: 0, n2: 0, o2: 0, h2: 1, ch4: 0 }, massEarth: 0.005 };
    expect(impossible(light).join()).toContain('hold hydrogen');
  });
});
