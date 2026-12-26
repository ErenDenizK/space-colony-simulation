import { describe, expect, it } from 'vitest';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import type { ColonyState, Stocks } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import {
  CRATE_KILOGRAMS,
  cratesFor,
  hollowRadius,
  iceLight,
  StoreRecord,
  STORES,
} from '../../src/view/eyes/stores.ts';
import {
  CRATE_FRAGMENT,
  quietFragment,
  STORES_FRAGMENT,
  TRACE_FRAGMENT,
} from '../../src/view/eyes/stores-shaders.ts';
import { layYards } from '../../src/view/eyes/yards.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { planSettlement } from '../../src/view/settlement.ts';

/** What a run really had in store, noted on the days of its samples. */
interface Witness {
  state: ColonyState;
  seen: { day: number; stocks: Stocks; rationing: number; taken: number; population: number }[];
}

function watch(planet: Planet, seed: number, years: number): Witness {
  const context = foundColony(createExperiment(planet, seed, {}, years));
  const { state } = context;
  const seen: Witness['seen'] = [];
  while (state.clock.day < years * 365 && !state.outcome) {
    const before = state.history.length;
    stepColony(context);
    if (state.history.length === before) continue;
    seen.push({
      day: state.clock.day,
      stocks: { ...state.stocks },
      rationing: state.society.rationing,
      taken: state.site.waterTaken,
      population: state.history.at(-1)!.population,
    });
  }
  return { state, seen };
}

const mars = watch(findPreset('mars'), 791, 20);
const starless = watch(findPreset('starless'), 9, 50);
const undine = watch(findPreset('undine'), 3, 10);

describe('what is left in the stores', () => {
  it('is what the simulation had on that day, as long as nobody was rationed', () => {
    for (const { state, seen } of [mars, starless, undine]) {
      const record = new StoreRecord(state);
      let compared = 0;
      for (const { day, stocks, rationing, population } of seen) {
        if (rationing > 0 || population === 0) continue;
        const left = record.at(day);
        for (const store of STORES) expect(left[store]).toBeCloseTo(stocks[store], 3);
        compared += 1;
      }
      expect(compared).toBeGreaterThan(30);
    }
  });

  it('is at most as wrong as the largest ration', () => {
    const record = new StoreRecord(starless.state);
    const hungry = starless.seen.filter((one) => one.rationing > 0 && one.population > 0);
    expect(hungry.length).toBeGreaterThan(5);
    for (const { day, stocks } of hungry) {
      const { food, water, parts } = record.at(day);
      expect(food).toBeGreaterThanOrEqual(stocks.food * 0.999);
      expect(food).toBeLessThanOrEqual(stocks.food / 0.7 + 0.001);
      expect(water).toBeLessThanOrEqual(stocks.water / 0.7 + 0.001);
      expect(parts).toBeCloseTo(stocks.parts, 3);
    }
  });

  it('stays where it is after the end, and is not read from the last sample', () => {
    const { state } = starless;
    expect(state.outcome).not.toBeNull();
    expect(state.history.at(-1)!).toMatchObject({ population: 0, foodDays: 0 });
    const record = new StoreRecord(state);
    for (const later of [0, 1, 1000]) {
      const left = record.at(state.outcome!.day + later);
      expect(left.water).toBe(state.stocks.water);
      expect(left.water).toBeGreaterThan(1000);
      expect(left.food).toBe(state.stocks.food);
    }
  });

  it('can only fall short of the most that the town has had by then', () => {
    const record = new StoreRecord(starless.state);
    let before = record.most(0);
    for (let day = 0; day < 46 * 365; day += 170) {
      const [now, most] = [record.at(day), record.most(day)];
      for (const store of STORES) {
        expect(now[store]).toBeLessThanOrEqual(most[store]);
        expect(most[store]).toBeGreaterThanOrEqual(before[store]);
      }
      before = most;
    }
  });

  it('loses its spare parts before its water', () => {
    const { state } = starless;
    const record = new StoreRecord(state);
    const day = state.outcome!.day - 2 * 365;
    const [now, most] = [record.at(day), record.most(day)];
    expect(now.parts).toBeLessThan(0.25 * most.parts);
    expect(now.food).toBeLessThan(0.25 * most.food);
    expect(now.water).toBeGreaterThan(CRATE_KILOGRAMS);
  });
});

describe('what the ground still gives', () => {
  it('has lost what the plants have taken out of it, on any day', () => {
    for (const { state, seen } of [mars, starless]) {
      const record = new StoreRecord(state);
      const all = state.site.waterTaken;
      for (const { day, taken } of seen)
        expect(Math.abs(record.waterTaken(day) - taken)).toBeLessThan(0.02 * all);
      expect(record.waterTaken(state.clock.day)).toBeCloseTo(all, 3);
      const plants = record.plants(state.clock.day);
      expect(plants.size).toBeGreaterThan(0);
      expect([...plants.values()].reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 9);
    }
  });

  it('agrees with the log on the day on which a field ran out', () => {
    const dry = watch(generatePlanet(12), 3, 30);
    const record = new StoreRecord(dry.state);
    const fields = dry.state.log.filter(
      ({ kind, text }) => kind === 'deposit' && text.includes('dry'),
    );
    expect(fields.length).toBeGreaterThan(2);
    for (const { day, causes } of fields) {
      const [cause] = causes;
      const tonnes = Number.parseInt(cause && 'fact' in cause ? cause.fact : '');
      expect(Math.abs(record.waterTaken(day) / 1000 - tonnes)).toBeLessThan(0.02 * tonnes + 20);
    }
  });

  it('is bright where water is cheap, and leaves a hollow of the volume that was dug', () => {
    expect(iceLight(0.39)).toBeGreaterThan(1.5 * iceLight(1.91));
    expect(iceLight(16)).toBeLessThan(0.1);
    const radius = hollowRadius(917_000, 1);
    expect((2 / 3) * Math.PI * radius ** 3).toBeCloseTo(1000, 6);
    expect(hollowRadius(917_000, 0.45)).toBeGreaterThan(radius);
  });
});

describe('the yards', () => {
  const planOn = (state: ColonyState, pattern: 'yards' | 'sea' | null) =>
    planSettlement(state.structures, () => ({ y: 0, steep: false }), pattern, 0, 'test', {
      glow: 1,
      scale: 1.2,
      stones: [],
    });

  it('have a place for every crate, clear of houses and of each other', () => {
    const { state } = mars;
    const plan = planOn(state, 'yards');
    const most = new StoreRecord(state).most();
    const yards = layYards(plan, most, () => 0, 'test');
    const all = STORES.flatMap((store) => {
      expect(yards[store]).toHaveLength(cratesFor(most[store]));
      return yards[store];
    });
    expect(all.length).toBeGreaterThan(80);
    for (const { x, z, y, depth } of all) {
      expect(y).toBeCloseTo(-depth - 0.55, 9);
      expect(depth).toBeGreaterThan(1);
      for (const { kind, variant, x: hx, z: hz } of plan.placements) {
        if (kind !== 'house') continue;
        const { depth: long } = objectModel(kind, variant);
        expect(Math.hypot(hx - x, hz - z)).toBeGreaterThan(long / 2);
      }
    }
    for (const [i, a] of all.entries())
      for (const b of all.slice(i + 1))
        if (Math.abs(a.y - b.y) < 0.5)
          expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.95);
  });

  it('keep their places when the same colony is seen again', () => {
    const plan = planOn(mars.state, 'yards');
    const most = new StoreRecord(mars.state).most();
    const lay = () => layYards(plan, most, () => 0, 'test');
    expect(lay()).toEqual(lay());
  });

  it('hang below the decks where there is no ground', () => {
    for (const [run, pattern] of [
      [undine, 'sea'],
      [mars, null],
    ] as const) {
      const plan = planOn(run.state, pattern);
      const most = new StoreRecord(run.state).most();
      const yards = layYards(plan, most, () => 0, 'test');
      const decks = plan.fleet?.rafts ?? plan.placements.filter(({ kind }) => kind === 'platform');
      for (const store of STORES) {
        expect(yards[store].length).toBeGreaterThan(0);
        for (const { x, z } of yards[store])
          expect(Math.min(...decks.map((d) => Math.hypot(d.x - x, d.z - z)))).toBeLessThan(24);
      }
    }
  });
});

describe('shaders of the eye for the stores', () => {
  it('name few textures, and leave out what is gone in the ordinary picture', () => {
    const quiet = quietFragment();
    for (const shader of [STORES_FRAGMENT, CRATE_FRAGMENT, TRACE_FRAGMENT, quiet]) {
      const textures = shader.match(/uniform\s+(?:highp\s+)?sampler\w+/g) ?? [];
      expect(textures.length).toBeLessThanOrEqual(8);
      expect(shader.match(/void main\(\)/g)).toHaveLength(1);
      expect(shader.split('{').length).toBe(shader.split('}').length);
    }
    expect(quiet).toContain('bool isCarriedOff()');
  });
});
