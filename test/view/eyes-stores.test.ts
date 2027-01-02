import { Vector3, type InstancedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import { living } from '../../src/core/colony/colony.ts';
import type { ColonyState, Intervention, Stocks } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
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
  CRATE_IS,
  quietFragment,
  STORES_FRAGMENT,
  TRACE_FRAGMENT,
} from '../../src/view/eyes/stores-shaders.ts';
import { loadOf } from '../../src/view/eyes/loads.ts';
import { StoresSight } from '../../src/view/eyes/stores-sight.ts';
import { CRATE, layingYards, type Yards } from '../../src/view/eyes/yards.ts';
import { atOnce } from '../../src/view/work.ts';
import { objectModel } from '../../src/view/objects/catalog.ts';
import { planSettlement } from '../../src/view/settlement.ts';
import type { Place } from '../../src/view/reading.ts';
import type { ShownColony } from '../../src/view/shown.ts';
import type { Town } from '../../src/view/town.ts';

/** What a run really had in store, noted after each step. */
interface Witness {
  state: ColonyState;
  first: Stocks;
  seen: {
    day: number;
    stocks: Stocks;
    rationing: number;
    taken: number;
    population: number;
    isSample: boolean;
  }[];
}

function watch(
  planet: Planet,
  seed: number,
  years: number,
  interventions: Intervention[] = [],
): Witness {
  // A work crew everywhere. In some famines the reading is much farther off, whoever landed, so the
  // bounds below hold for these towns and not for every one.
  const experiment = createExperiment(planet, seed, { party: 'crew' }, years);
  const context = foundColony({ ...experiment, interventions });
  const { state } = context;
  const first = { ...state.stocks };
  const seen: Witness['seen'] = [];
  while (state.clock.day < years * 365 && !state.outcome) {
    const before = state.history.length;
    stepColony(context);
    seen.push({
      day: state.clock.day,
      stocks: { ...state.stocks },
      rationing: state.society.rationing,
      taken: state.site.waterTaken,
      population: living(state).length,
      isSample: state.history.length > before,
    });
  }
  return { state, first, seen };
}

const mars = watch(findPreset('mars'), 791, 20);
// It has to starve and to end within fifty years, which few towns there do.
const starless = watch(findPreset('starless'), 116, 50);
const undine = watch(findPreset('undine'), 3, 10);
const titan = watch(findPreset('titan'), 3, 30);
const burned = watch(findPreset('mars'), 791, 12, [{ day: 3660, kind: 'burn-stores' }]);

const layYards = (...of: Parameters<typeof layingYards>): Yards => atOnce(layingYards(...of));

describe('what is left in the stores', () => {
  it('is what the simulation had on that day, as long as nobody was rationed', () => {
    for (const { state, seen } of [mars, starless, undine]) {
      const record = new StoreRecord(state);
      let compared = 0;
      for (const { day, stocks, rationing, population, isSample } of seen) {
        if (!isSample || rationing > 0 || population === 0) continue;
        const left = record.at(day);
        for (const store of STORES) expect(left[store]).toBeCloseTo(stocks[store], 3);
        compared += 1;
      }
      expect(compared).toBeGreaterThan(30);
    }
  });

  it('is nearly that in a famine, although nobody has written down the rations', () => {
    const record = new StoreRecord(starless.state);
    const hungry = starless.seen.filter(
      ({ rationing, population, isSample, stocks }) =>
        isSample && rationing > 0 && population > 0 && stocks.food > CRATE_KILOGRAMS,
    );
    expect(hungry.length).toBeGreaterThan(5);
    for (const { day, stocks } of hungry) {
      const { food, water, parts } = record.at(day);
      expect(Math.abs(food / stocks.food - 1)).toBeLessThan(0.05);
      expect(Math.abs(water / stocks.water - 1)).toBeLessThan(0.05);
      expect(parts).toBeCloseTo(stocks.parts, 3);
    }
  });

  it('is what the first ship has brought on the day of the landing', () => {
    for (const { state, first } of [mars, starless, undine, titan]) {
      const left = new StoreRecord(state).at(0);
      for (const store of STORES) expect(left[store]).toBeCloseTo(first[store], 3);
    }
  });

  it('jumps on the day on which a ship lands, a building is begun, or a fire burns', () => {
    for (const { state, seen } of [mars, titan, burned]) {
      const record = new StoreRecord(state);
      // In the first months, the tanks fill as fast as they can, and nobody writes that down.
      const steps = seen.filter(({ day }) => day > 100);
      const wrong = steps.filter(({ day, stocks }) =>
        STORES.some((store) => Math.abs(record.at(day)[store] - stocks[store]) > 5000),
      );
      expect(wrong.length).toBeLessThan(0.01 * steps.length);
    }
    const record = new StoreRecord(burned.state);
    expect(cratesFor(record.at(3655).parts)).toBeGreaterThan(40);
    expect(cratesFor(record.at(3660).parts)).toBe(0);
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

  it('lie to the left for food, in the middle for parts, and to the right for water', () => {
    const plan = planOn(mars.state, 'yards');
    const yards = layYards(plan, new StoreRecord(mars.state).most(), () => 0, 'test');
    const { x, z, heading } = plan.lookout!;
    // Whoever looks toward (sin h, cos h) with the sky above has (-cos h, sin h) to the right.
    const [food, parts, water] = STORES.map((store) => {
      const offs = yards[store].map(
        (one) => (one.z - z) * Math.sin(heading) - (one.x - x) * Math.cos(heading),
      );
      return offs.reduce((sum, off) => sum + off, 0) / offs.length;
    });
    expect(food).toBeLessThan(parts!);
    expect(parts).toBeLessThan(water!);
  });

  it('move no crate when a store grows, or when the same colony is laid out once more', () => {
    const plan = planOn(mars.state, 'yards');
    const most = new StoreRecord(mars.state).most();
    const before = layYards(plan, most, () => 0, 'test');
    const more = { ...most, food: 3 * most.food };
    for (const store of STORES)
      expect(layYards(plan, more, () => 0, 'test', before.spots)[store]).toEqual(
        expect.arrayContaining(before[store]),
      );
    // Another future has another plan. What is not built over stays where it was.
    const other = watch(findPreset('mars'), 791, 20, [{ day: 3650, kind: 'end-ships' }]);
    const after = layYards(
      planOn(other.state, 'yards'),
      new StoreRecord(other.state).most(),
      () => 0,
      'test',
      before.spots,
    );
    const day = 3600;
    const seen = new StoreRecord(mars.state).at(day);
    let [moved, all] = [0, 0];
    for (const store of STORES)
      for (let i = 0; i < cratesFor(seen[store]); i += 1) {
        const [a, b] = [before[store][i]!, after[store][i]!];
        all += 1;
        if (Math.hypot(a.x - b.x, a.z - b.z) > 0.01) moved += 1;
      }
    expect(all).toBeGreaterThan(60);
    expect(moved).toBeLessThan(0.4 * all);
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

describe('the sight itself', () => {
  it('shows as many crates as there are, marks the others, and lets go of a town', () => {
    const planet = findPreset('venus');
    const { state } = watch(planet, 5, 12);
    const plan = planSettlement(state.structures, () => ({ y: 0, steep: false }), null, 0, 'test', {
      glow: 1,
      scale: 1,
      stones: [],
    });
    const town = {} as Town;
    const colony = { state, plan, town, middle: new Vector3() } as unknown as ShownColony;
    const place = { planet, facts: derivePlanet(planet.parameters) } as unknown as Place;
    const sight = new StoresSight(new Map(), {});
    const record = new StoreRecord(state);
    const counted = (): number[][] =>
      STORES.map((_, kind) => {
        const loads = sight.extra.children
          .map((one) => (one as InstancedMesh).geometry.getAttribute('crate'))
          .filter((crate) => crate.getX(0) === kind);
        // The first mesh of each kind shows what is there, and the second what is gone.
        const rows = Array.from({ length: loads[0]!.count }, (_row, i) => loads[0]!.getW(i));
        return [CRATE_IS.there, CRATE_IS.gone].map((is) => rows.filter((w) => w === is).length);
      });
    for (const day of [0, 2000, 4000]) {
      sight.tell(colony, { place, day, clock: 0.5 });
      const [left, most] = [record.at(day), record.most(day)];
      expect(counted()).toEqual(
        STORES.map((store) => [
          cratesFor(left[store]),
          cratesFor(most[store]) - cratesFor(left[store]),
        ]),
      );
    }
    expect(sight.hold(town)).toBe(true);
    sight.forget(town);
    expect(sight.extra.children).toHaveLength(0);
    expect(sight.hold(town)).toBe(false);
  });

  it('has a shape of its own for each store, as large as such a load is', () => {
    for (const store of STORES) {
      const shape = loadOf(store);
      shape.computeBoundingBox();
      const size = shape.boundingBox!.getSize(new Vector3()).toArray();
      CRATE[store].forEach((meters, i) =>
        expect(Math.abs(size[i]! - meters)).toBeLessThan(0.12 * meters),
      );
      expect(shape.getAttribute('position').count / 3).toBeLessThan(600);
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
