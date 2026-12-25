import { describe, expect, it } from 'vitest';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import { heatingLeft } from '../../src/core/colony/heat.ts';
import { kitePower } from '../../src/core/colony/kites.ts';
import { yearsInWords } from '../../src/core/colony/polar-night.ts';
import { bestGenerator } from '../../src/core/colony/systems/planner.ts';
import { generatorOutput } from '../../src/core/colony/systems/power.ts';
import { DAYS_PER_YEAR, type ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { boiledOut, methaneBoils } from '../../src/core/planet/ices.ts';
import { NO_CALIBRATION, type Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const TITAN = findPreset('titan');
const facts = derivePlanet(TITAN.parameters);

const EUROPA: Planet = {
  ...TITAN,
  id: 'europa',
  name: 'Europa',
  parameters: {
    ...TITAN.parameters,
    orbitAu: 5.203,
    massEarth: 0.00804,
    ironShare: 0.15,
    waterShare: 0.08,
    internalHeat: 0.05,
    pressureBar: 0,
    waterCoverage: 1,
    groundIceShare: 1,
    calibration: { ...NO_CALIBRATION, albedo: 1.1 },
  },
};

const textsOf = ({ state }: ColonyContext): string[] => state.log.map(({ text }) => text);

describe('the houses on Titan', () => {
  it('stand on legs because of methane, and nowhere for the sake of firm ice', () => {
    expect(Math.abs(methaneBoils(1.013) - 111.7)).toBeLessThan(1);
    const lost = boiledOut(facts);
    expect(lost?.gas).toBe('ch4');
    expect(Math.round(lost!.kelvin)).toBe(116);
    expect(boiledOut(derivePlanet(findPreset('starless').parameters))?.gas).toBe('n2');
    for (const id of ['mars', 'venus', 'trappist-1e'])
      expect(boiledOut(derivePlanet(findPreset(id).parameters)), id).toBeNull();
    expect(boiledOut(derivePlanet(EUROPA.parameters))).toBeNull();
  });

  it('are warmed by what the reactors throw away', () => {
    expect(heatingLeft(100, 0)).toBe(100);
    expect(heatingLeft(100, 1)).toBeCloseTo(15, 6);
    expect(heatingLeft(1_000, 1)).toBeGreaterThan(500);
    expect(heatingLeft(0, 3)).toBe(0);
  });
});

describe('kites', () => {
  it('are the only machine on Titan that can follow the reactors', () => {
    const context = foundColony(createExperiment(TITAN, 1));
    context.state.supply.reactorKits = 0;
    expect(bestGenerator(context)).toBe('high-kite');
    for (const kind of ['solar-field', 'heat-well', 'wind-turbine'] as const)
      expect(generatorOutput(facts, kind)).toBeLessThan(1);
    expect(kitePower(facts)).toBeGreaterThan(150);
    expect(kitePower(facts)).toBeLessThan(200);
    context.facts.highWind.metersPerSecond = 0;
    expect(bestGenerator(context)).toBeNull();
  });
});

describe('a colony on Titan', () => {
  const context = runColony(createExperiment(TITAN, 1, {}, 60));
  const { log } = context.state;

  it('says at once how people dress and why the houses stand on legs', () => {
    const texts = textsOf(context);
    expect(texts).toContain('Nobody needs a pressure suit here. A coat and a mask are enough.');
    expect(texts.join(' ')).toContain('boil the methane out of the wet ground');
    const mars = textsOf(foundColony(createExperiment(findPreset('mars'), 1))).join(' ');
    expect(mars).not.toMatch(/pressure suit|on legs/);
  });

  it('tells of its first kite, and that the wind up there is assumed', () => {
    const told = log.filter(({ text }) =>
      text.startsWith('The first kite flies in the wind, 31 km'),
    );
    expect(told).toHaveLength(1);
    expect(JSON.stringify(told[0]!.causes)).toContain('This simulation assumes 10 meters');
  });

  it('lives through a night of almost eight years, and says when it ends', () => {
    const sunset = log.find(({ text }) => text === 'The sun goes down for almost eight years.')!;
    const dawn = log.find(({ text }) => text.startsWith('Daylight is back.'))!;
    expect(dawn.causes[0]).toEqual({ event: sunset.id });
    const years = (dawn.day - sunset.day) / DAYS_PER_YEAR;
    expect(years).toBeGreaterThan(7.4);
    expect(years).toBeLessThan(8);
    // It lands in the light, so the first night is a long way off.
    expect(sunset.day).toBeGreaterThan(15 * DAYS_PER_YEAR);
    expect(textsOf(context).join(' ')).not.toContain('The first winter');
  });

  it('does not speak of a hidden sun where the sky is always hidden', () => {
    expect(textsOf(context).join(' ')).not.toContain('hides the sky');
  });
});

describe('the last reactor', () => {
  it('is announced two years before it goes dark', () => {
    const experiment = createExperiment(TITAN, 1, {}, 100);
    const { parameters } = experiment.planet;
    const alone = {
      ...experiment,
      years: 15,
      // Without thick air no kite flies, and without ships no fuel comes.
      planet: {
        ...experiment.planet,
        parameters: { ...parameters, supplyIntervalYears: 0, pressureBar: 0.3 },
      },
    };
    const { state } = runColony(alone);
    const warning = state.log.find(({ text }) => text.startsWith('In two years the last reactor'));
    const last = state.log.findLast(({ text }) => text.includes('burned the last of its fuel'));
    expect(warning).toBeDefined();
    expect(last!.day - warning!.day).toBeGreaterThan(1.8 * DAYS_PER_YEAR);
    expect(last!.day - warning!.day).toBeLessThan(2.1 * DAYS_PER_YEAR);
  });
});

describe('years in words', () => {
  it('stay close to the number', () => {
    expect(yearsInWords(7.84)).toBe('almost eight years');
    expect(yearsInWords(3.05)).toBe('about three years');
    expect(yearsInWords(1.4)).toBe('more than a year');
    expect(yearsInWords(1.02)).toBe('about a year');
    expect(yearsInWords(5.5)).toBe('more than five years');
  });
});
