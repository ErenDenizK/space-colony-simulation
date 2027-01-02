import { describe, expect, it } from 'vitest';
import { addStructure, endStructure, record, structuresOf } from '../../src/core/colony/colony.ts';
import { foundColony, runColonyUntil, stepColony } from '../../src/core/colony/engine.ts';
import { fuelYears, reactorLoads } from '../../src/core/colony/fuel.ts';
import { pumpWork } from '../../src/core/colony/pumps.ts';
import {
  measurePowerDemand,
  powerCauses,
  sharePower,
} from '../../src/core/colony/systems/power.ts';
import { DAYS_PER_YEAR, STEP_DAYS, type ColonyContext } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

/** A dry world, where a kilogram of water costs 16 kWh. */
const DRY = generatePlanet(12);
const landed = (planet = DRY, seed = 1): ColonyContext =>
  foundColony(createExperiment(planet, seed));

describe('the plants for water', () => {
  it('draw power for the water that they win, and not for their number', () => {
    const context = landed();
    for (let i = 0; i < 4; i += 1) addStructure(context, 'water-plant');
    const before = measurePowerDemand(context).lifeSupport;
    for (let i = 0; i < 40; i += 1) addStructure(context, 'water-plant');
    expect(measurePowerDemand(context).lifeSupport).toBeCloseTo(before, 6);
  });

  it('win in a step what they were charged for', () => {
    const context = runColonyUntil(createExperiment(DRY, 1), 2 * DAYS_PER_YEAR);
    const { state, facts } = context;
    const before = state.flows['water won']!.water;
    let paid = 0;
    for (let i = 0; i < 60; i += 1) {
      stepColony(context);
      const { digging, lifeSupport } = state.power;
      paid += pumpWork(context).digging * digging * lifeSupport * 24 * STEP_DAYS;
    }
    const won = state.flows['water won']!.water - before;
    const due = won * facts.waterKilowattHoursPerKilogram * state.site.waterEffort;
    expect(due / paid).toBeGreaterThan(0.93);
    expect(due / paid).toBeLessThan(1.07);
  });

  it('rest while the lamps are dark and the tanks are full, and not when they are low', () => {
    const context = landed();
    const { state } = context;
    for (let i = 0; i < 20; i += 1) addStructure(context, 'greenhouse');
    for (let i = 0; i < 4; i += 1) addStructure(context, 'water-plant');
    state.stocks.water = 200_000;
    const rested = sharePower(context);
    expect(rested.farming).toBeLessThan(1);
    expect(rested.digging).toBe(0);
    state.stocks.water = 500;
    expect(sharePower(context).digging).toBe(1);
  });
});

describe('the fuel of the reactors', () => {
  const town = (reactors: number): ColonyContext => {
    const context = landed(findPreset('starless'));
    for (const structure of [...structuresOf(context.state, 'reactor')])
      endStructure(context.state, structure, 'taken apart', 0);
    for (let i = 0; i < reactors; i += 1) addStructure(context, 'reactor');
    for (let i = 0; i < 30; i += 1) addStructure(context, 'greenhouse');
    return context;
  };

  it('burns as fast as the town needs it, one reactor after another', () => {
    const many = town(40);
    const loads = [...reactorLoads(many).values()];
    expect(loads[0]).toBe(1);
    expect(loads.at(-1)).toBe(0.1);
    expect(loads.filter((load) => load > 0.1 && load < 1).length).toBeLessThanOrEqual(1);
    expect(fuelYears(many)).toBeGreaterThan(20);
    const few = town(2);
    expect([...reactorLoads(few).values()]).toEqual([1, 1]);
    expect(fuelYears(few)).toBeCloseTo(13.7, 1);
  });

  it('is blamed for the dark only where it gave much of the power', () => {
    const context = town(8);
    const { state } = context;
    const shortage = record(state, {
      kind: 'shortage',
      weight: 2,
      text: 'There is not enough power.',
      causes: [{ fact: 'A test.' }],
      shortage: 'power',
    });
    state.shortages.power = {
      startedDay: 0,
      event: shortage,
      opened: shortage,
      depth: 0.5,
      told: 0.5,
      first: 0.5,
      calmSteps: 0,
    };
    const end = (count: number): void => {
      for (const reactor of structuresOf(state, 'reactor').slice(0, count)) {
        const event = record(state, {
          kind: 'worn-out',
          weight: 1,
          text: `Reactor ${reactor.number} has burned the last of its fuel.`,
          causes: [{ fact: 'A test.' }],
          structures: [reactor.id],
        });
        reactor.builtDay = -5_000;
        endStructure(state, reactor, 'spent', event);
      }
    };
    state.clock.day = 100;
    state.power.demand = 10_000;
    end(1);
    const blamed = (): string =>
      powerCauses(state)
        .map((cause) => ('event' in cause ? state.log[cause.event]!.text : cause.fact))
        .join(' ');
    expect(blamed()).not.toContain('fuel');
    state.power.demand = 800;
    for (const reactor of structuresOf(state, 'reactor')) reactor.builtDay = -5_000;
    end(5);
    expect(blamed()).toContain('fuel');
  });
});
