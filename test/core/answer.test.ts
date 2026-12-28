import { describe, expect, it } from 'vitest';

import { foundColony, runColonyUntil } from '../../src/core/colony/engine.ts';
import { fedBySea, greenShare } from '../../src/core/colony/systems/answer.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import {
  clearedMetersPerYear,
  frozenAirKilograms,
  greenAfter,
  greenMetersPerYear,
  greenPerDay,
  heatWatts,
  shareWithin,
  stainMeters,
  townWarmthKelvin,
} from '../../src/core/planet/answer.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const factsOf = (id: string): ReturnType<typeof derivePlanet> =>
  derivePlanet(findPreset(id).parameters);
const LOAD = { people: 200, buildings: 120, kilowatts: 2_600, wasteKilowatts: 800 };

describe('what a town can do to its planet', () => {
  it('never melts more frozen air than its heat can turn into gas', () => {
    const facts = factsOf('starless');
    let radius = 0;
    for (let year = 0; year < 100; year += 1) radius += clearedMetersPerYear(facts, LOAD, radius);
    const spent = Math.PI * radius * radius * frozenAirKilograms(facts) * 2.5e5;
    const had = heatWatts(LOAD) * 100 * 365 * 86_400;
    expect(radius).toBeGreaterThan(300);
    expect(spent).toBeLessThan(had);
  });

  it('warms its ground by a few kelvin where air carries the heat away, and by more without', () => {
    expect(townWarmthKelvin(factsOf('maren'), LOAD)).toBeLessThan(2);
    expect(townWarmthKelvin(factsOf('mars'), LOAD)).toBeGreaterThan(3);
  });

  it('darkens snow for some kilometers at most', () => {
    expect(stainMeters(factsOf('titan'), 1e9)).toBeLessThan(5_000);
  });

  it('brings life only to open water in the light', () => {
    for (const id of ['mars', 'venus', 'titan', 'starless', 'trappist-1e'])
      expect(greenPerDay(factsOf(id)), id).toBe(0);
    for (const id of ['maren', 'undine'])
      expect(greenPerDay(factsOf(id)), id).toBeGreaterThan(0.05);
    const underTheStar = derivePlanet({
      ...findPreset('trappist-1e').parameters,
      siteAngleDegrees: 25,
    });
    expect(greenPerDay(underTheStar)).toBeGreaterThan(0.05);
  });

  it('lets the front go around a planet within decades, and never further', () => {
    const facts = factsOf('undine');
    expect(shareWithin(facts, greenMetersPerYear(facts))).toBeLessThan(0.1);
    expect(shareWithin(facts, 40 * greenMetersPerYear(facts))).toBe(1);
  });

  it('gives most in the first years, and less in a sea without land', () => {
    const { parameters } = findPreset('maren');
    expect(greenAfter(parameters, 3)).toBeGreaterThan(1.8 * greenAfter(parameters, 60));
    const landless = findPreset('undine').parameters;
    expect(greenAfter(landless, 60)).toBeLessThan(0.5 * greenAfter(parameters, 60));
  });
});

describe('a sea that comes alive', () => {
  const opened = runColonyUntil(
    createExperiment(findPreset('maren'), 1, { sea: 'open' }),
    30 * 365,
  );

  it('feeds the town from its nets, and takes the place of beds', () => {
    const { pens, green } = opened.state.answer;
    expect(pens).not.toBeNull();
    expect(green!.day).toBeLessThan(5 * 365);
    expect(fedBySea(opened)).toBeGreaterThan(0.2);
    expect(opened.state.log[pens!.event]!.causes.length).toBeGreaterThan(0);
  });

  it('goes on after the last people', () => {
    const { state, facts } = opened;
    expect(greenShare(state, facts, state.clock.day + 100 * 365)).toBe(1);
  });

  it('never happens where nothing could live', () => {
    const { answer } = runColonyUntil(
      createExperiment(findPreset('mars'), 2, { sea: 'open' }),
      20 * 365,
    ).state;
    expect(answer.green).toBeNull();
    expect(answer.pens).toBeNull();
  });

  it('begins with a planet that nobody has touched', () => {
    const { answer } = foundColony(createExperiment(findPreset('maren'), 1)).state;
    expect(answer.green).toBeNull();
    expect(answer.personYears).toBe(0);
  });
});
