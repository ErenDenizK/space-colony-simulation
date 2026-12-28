import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { buildAirTables, lightAtSite } from '../../src/view/air.ts';
import { createLook } from '../../src/view/look.ts';
import { airIn, buildStormAir, hazeIn, stormDepthOn } from '../../src/view/weather.ts';

const mars = PRESETS.find(({ id }) => id === 'mars')!;
const look = createLook(mars, derivePlanet(mars.parameters));
const calm = buildAirTables(look);
const storms = buildStormAir(look);
const noon = (depth: number): { direct: number; sky: number } => {
  const { direct, sky } = lightAtSite(look, airIn(calm, storms, depth), 0, 0.7);
  return { direct: direct[1], sky: sky[1] };
};

describe('the air in a storm', () => {
  it('takes the light of the star and gives a part of it back from the sky', () => {
    const depths = [0, 0.5, 1.3, 3, 6, 10];
    const lights = depths.map(noon);
    for (let i = 1; i < lights.length; i += 1)
      expect(lights[i]!.direct).toBeLessThan(lights[i - 1]!.direct);
    expect(lights[1]!.sky).toBeGreaterThan(lights[0]!.sky);
    const total = lights.map(({ direct, sky }) => 0.7 * direct + sky);
    expect(total[4]! / total[0]!).toBeGreaterThan(0.1);
    expect(total[4]! / total[0]!).toBeLessThan(0.4);
  });

  it('blends to nearly the same light that a full calculation gives', () => {
    for (const depth of [0.6, 2.4, 6.5]) {
      const exact = buildAirTables({ ...look, haze: hazeIn(look, depth) });
      const full = lightAtSite(look, exact, 0, 0.7);
      const blended = noon(depth);
      expect(blended.direct / full.direct[1]).toBeCloseTo(1, 1);
      expect(Math.abs(blended.sky / full.sky[1] - 1)).toBeLessThan(0.12);
    }
  });

  it('is the calm air on a calm day', () => {
    expect(airIn(calm, storms, 0)).toBe(calm);
    expect(airIn(calm, [], 5)).toBe(calm);
  });
});

describe('a storm where the simulation knows no dust', () => {
  const maren = PRESETS.find(({ id }) => id === 'maren')!;
  const wet = createLook(maren, derivePlanet(maren.parameters));

  // Its cloud is a front that has a place. See `clouds.test.ts`.
  it('leaves the air clear enough to see its edge where it brings rain', () => {
    const extinction = hazeIn(wet, 4).extinction[1];
    expect(extinction).toBeGreaterThan(wet.haze.extinction[1]);
    // From the town, that edge is up to 10 km away.
    expect((extinction - wet.haze.extinction[1]) * 10_000).toBeLessThan(1);
  });

  it('is a fog so low that hills rise out of it where only snow can fall', () => {
    const cold = { ...wet, stormFog: 0.0013 };
    const fog = hazeIn(cold, 4);
    expect(fog.extinction[1]).toBeGreaterThan(4 * wet.haze.extinction[1]);
    expect(fog.scaleHeight).toBeLessThan(0.6 * wet.haze.scaleHeight);
  });

  it('leaves calm days and dusty worlds as they are', () => {
    expect(hazeIn(wet, 0)).toEqual(wet.haze);
    expect(hazeIn(look, 8).scaleHeight).toBeGreaterThan(look.haze.scaleHeight);
  });
});

describe('the weather of a day', () => {
  const { state } = runColony(createExperiment(mars, 791));
  const { storms: past } = state.environment;

  it('follows every storm in the record', () => {
    const told = state.log.filter((event) => event.kind === 'storm');
    expect(past.map(({ event }) => event)).toEqual(told.map(({ id }) => id));
    expect(past.length).toBeGreaterThan(3);
  });

  it('rises with a storm, settles after it, and is calm between storms', () => {
    const storm = past.reduce((a, b) => (a.opticalDepth > b.opticalDepth ? a : b));
    expect(stormDepthOn(state, storm.startDay)).toBeLessThan(0.1);
    expect(stormDepthOn(state, storm.startDay + 5)).toBeCloseTo(storm.opticalDepth, 5);
    expect(stormDepthOn(state, storm.endDay + 7)).toBeLessThan(storm.opticalDepth);
    const calmDay = past.find(
      ({ endDay }, i) => (past[i + 1]?.startDay ?? Infinity) > endDay + 30,
    )!;
    expect(stormDepthOn(state, calmDay.endDay + 20)).toBe(0);
  });
});
