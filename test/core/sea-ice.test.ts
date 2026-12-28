import { afterEach, describe, expect, it } from 'vitest';
import { foundColony, runColony, stepColony } from '../../src/core/colony/engine.ts';
import { SEA_TRIAL, canComeDown, nextWinter, seaHarvest } from '../../src/core/colony/sea.ts';
import type { ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { PlanetParameters } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  FREEZES_AT,
  dayOnSea,
  iceThatCarries,
  seaYear,
  type SeaSurface,
} from '../../src/core/planet/sea-ice.ts';

const USUAL = { ...SEA_TRIAL };
afterEach(() => {
  Object.assign(SEA_TRIAL, USUAL);
});

function after(days: number, airKelvin: number, start: SeaSurface): SeaSurface {
  let sea = start;
  for (let day = 0; day < days; day += 1) sea = dayOnSea(sea, airKelvin, 0);
  return sea;
}

const NEW_ICE: SeaSurface = { waterKelvin: FREEZES_AT, iceMeters: 0.01 };

describe('ice on a sea', () => {
  it('grows with the square root of time, to about 10 meters in 14 winters at -22 °C', () => {
    const one = after(365, 251, NEW_ICE).iceMeters;
    const fourteen = after(14 * 365, 251, NEW_ICE).iceMeters;
    expect(one).toBeGreaterThan(1.8);
    expect(one).toBeLessThan(3);
    expect(fourteen).toBeGreaterThan(7);
    expect(fourteen).toBeLessThan(11);
    // The square root of 14 is 3.7, and snow slows the first year more than the last.
    expect(fourteen / one).toBeGreaterThan(3);
    expect(fourteen / one).toBeLessThan(4.6);
  });

  it('melts by about 7 millimeters a day for each degree', () => {
    const left = after(10, 278.15, { waterKelvin: FREEZES_AT, iceMeters: 2 }).iceMeters;
    expect((2 - left) / 50).toBeGreaterThan(0.006);
    expect((2 - left) / 50).toBeLessThan(0.009);
  });

  it('comes weeks after the frost, because the water has to cool first', () => {
    let sea: SeaSurface = { waterKelvin: 283, iceMeters: 0 };
    let days = 0;
    while (sea.iceMeters === 0) {
      sea = dayOnSea(sea, 261, 0);
      days += 1;
    }
    expect(days).toBeGreaterThan(40);
    expect(days).toBeLessThan(120);
  });

  it('has to be thicker for a heavier ship', () => {
    expect(iceThatCarries(100, 9.81)).toBeCloseTo(1.83, 2);
    expect(iceThatCarries(200, 9.81)).toBeGreaterThan(iceThatCarries(100, 9.81));
  });
});

/** Undine on a wide, leaning way, cold enough for its sea to freeze. Its year is set by hand. */
function coldUndine(years: number, changes: Partial<PlanetParameters> = {}): ColonyContext {
  const undine = findPreset('undine');
  const orbitAu = 1.765;
  const context = foundColony(
    createExperiment(
      {
        ...undine,
        parameters: {
          ...undine.parameters,
          orbitAu,
          axialTiltDegrees: 35,
          siteAngleDegrees: 50,
          calibration: { ...undine.parameters.calibration, starLuminosity: 4.44 },
          ...changes,
        },
      },
      1,
      { crew: 60, cargoTonnes: 600 },
      60,
    ),
  );
  context.facts = { ...context.facts, yearDays: years * 365 };
  return context;
}

describe('a town beside a sea that freezes', () => {
  it('knows a winter of 40 years from one of 2.5 of the same warmth', () => {
    const short = seaYear(coldUndine(2.5).facts);
    const long = seaYear(coldUndine(40).facts);
    expect(short.winter!.days).toBeLessThan(500);
    expect(long.winter!.days).toBeGreaterThan(8 * 365);
    expect(long.thickestMeters).toBeGreaterThan(3 * short.thickestMeters);
  });

  it('gets food from the sea only while it is open, and books it', () => {
    const context = coldUndine(40);
    const { state } = context;
    let [open, shut] = [0, 0];
    while (state.clock.day < 40 * 365 && !state.outcome) {
      stepColony(context);
      const food = seaHarvest(context);
      if (state.sea!.shut) shut = Math.max(shut, food);
      else open = Math.max(open, food);
    }
    expect(open).toBeGreaterThan(5);
    expect(shut).toBe(0);
    expect(state.flows['food from the sea']!.food).toBeGreaterThan(0);
    expect(state.log.some(({ text }) => text.startsWith('The sea freezes over.'))).toBe(true);
    expect(nextWinter(context)).not.toBeNull();
  });

  it('has no place for a ship on thin ice, and one on thick ice', () => {
    const context = coldUndine(40);
    stepColony(context);
    const sea = context.state.sea!;
    Object.assign(sea, { shut: true, iceMeters: 0.8 });
    expect(canComeDown(context)).toBe(false);
    sea.iceMeters = 5;
    expect(canComeDown(context)).toBe(true);
    SEA_TRIAL.iceCarries = false;
    expect(canComeDown(context)).toBe(false);
  });
});

describe('a world without a sea', () => {
  it('has nothing of this in its state', () => {
    const dry = [findPreset('mars'), findPreset('titan'), generatePlanet(2)];
    for (const planet of dry) {
      expect(derivePlanet(planet.parameters).water).not.toBe('sea');
      const { state } = runColony(createExperiment(planet, 1, {}, 10));
      expect('sea' in state).toBe(false);
      expect(state.flows['food from the sea']).toBeUndefined();
    }
  });
});
