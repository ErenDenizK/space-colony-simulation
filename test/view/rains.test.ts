import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { Rains, type RainyMoment } from '../../src/view/rains.ts';
import type { Place } from '../../src/view/reading.ts';
import type { ShownColony } from '../../src/view/shown.ts';

const planet = findPreset('maren');
const { state } = runColony(createExperiment(planet, 1, {}, 1));
// One strong storm, from day 100 to day 140.
const storm = { startDay: 100, endDay: 140, opticalDepth: 5 };
const stormy = {
  ...state,
  environment: { ...state.environment, storms: [storm] },
} as unknown as ColonyState;
const place = {
  facts: derivePlanet(planet.parameters),
  world: {
    look: { stormFog: 1, cloud: { coverage: 0.4 } },
    surface: { footing: { liquid: 'water' } },
  },
} as unknown as Place;
const townOf = (lived: unknown): ShownColony => ({ state: lived }) as ShownColony;
const moment = (day: number, more: Partial<RainyMoment> = {}): RainyMoment => ({
  record: stormy,
  day,
  seed: 9,
  storm: 5,
  seconds: 1 / 30,
  skims: false,
  ...more,
});
/** A moment at which it rains, found with eyes of its own. */
function rainyDay(): number {
  for (let day = 110; day < 130; day += 0.01) {
    const shower = new Rains().pass(townOf(stormy), place, moment(day));
    if (shower && shower.rate > 5) return day;
  }
  throw new Error('It never rained.');
}

describe('Rains', () => {
  it('shows two visitors the same shower, whenever each of them came', () => {
    const day = rainyDay();
    const [early, late] = [new Rains(), new Rains()];
    const town = townOf(stormy);
    let seen;
    for (let at = day - 0.05; at < day; at += 0.0005) early.pass(town, place, moment(at));
    for (let i = 0; i < 90; i += 1) seen = early.pass(town, place, moment(day));
    expect(seen).toEqual(late.pass(townOf(stormy), place, moment(day)));
  });

  it('leaves calm days dry', () => {
    const rains = new Rains();
    expect(rains.pass(townOf(stormy), place, moment(60, { storm: 0 })) ?? null).toBeNull();
    expect(rains.isMoving).toBe(false);
  });

  it('shows wet ground and no drops while years pass, and goes over to them softly', () => {
    const day = rainyDay();
    const rains = new Rains();
    const town = townOf(stormy);
    const skimmed = rains.pass(town, place, moment(day, { skims: true }))!;
    expect(skimmed.rate).toBe(0);
    expect(skimmed.water).toBeGreaterThan(0);
    const next = rains.pass(town, place, moment(day))!;
    expect(next.rate).toBeLessThan(1);
    for (let i = 0; i < 60; i += 1) rains.pass(town, place, moment(day));
    expect(rains.pass(town, place, moment(day))!.rate).toBeGreaterThan(5);
  });

  it('tells of every new colony at least once, so that nobody keeps the rain of the one before', () => {
    const rains = new Rains();
    const calm = { ...state, environment: { ...state.environment, storms: [] } };
    expect(rains.pass(townOf(calm), place, moment(3, { record: calm }))).toBeNull();
    const town = townOf(calm);
    expect(rains.pass(town, place, moment(3, { record: calm }))).toBeNull();
    expect(rains.pass(town, place, moment(3, { record: calm }))).toBeUndefined();
  });

  it('keeps the rate for the ears of those who see no drops', () => {
    const day = rainyDay();
    const rains = new Rains();
    const town = townOf(stormy);
    rains.pass(town, place, moment(day, { skims: true }));
    expect(rains.rateOver(town)).toBeGreaterThan(5);
  });

  it('never changes the size of drops while they fall, also not between two showers', () => {
    const day = rainyDay();
    let other = day + 0.5;
    while ((new Rains().pass(townOf(stormy), place, moment(other))?.rate ?? 0) < 5) other += 0.01;
    const rains = new Rains();
    const town = townOf(stormy);
    let last = rains.pass(town, place, moment(day))!;
    const sizes = new Set([last.meanDiameter]);
    for (let i = 0; i < 90; i += 1) {
      const now = rains.pass(town, place, moment(other))!;
      if (last.rate > 0.3 && now.rate > 0.3) expect(now.meanDiameter).toBe(last.meanDiameter);
      sizes.add(now.meanDiameter);
      last = now;
    }
    expect(sizes.size).toBeGreaterThan(1);
  });
});
