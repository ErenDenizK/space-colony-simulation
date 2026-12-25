/** The quarters of a town: who goes short, what they remember, and what they do about it. */

import { describe, expect, it } from 'vitest';
import {
  addStructure,
  currentHome,
  living,
  record,
  standing,
  structuresOf,
} from '../../src/core/colony/colony.ts';
import {
  continueColony,
  foundColony,
  runColony,
  runColonyUntil,
} from '../../src/core/colony/engine.ts';
import {
  QUARTER_HOUSES,
  dealOut,
  inTurn,
  isSplit,
  nameOfQuarter,
  quarterOf,
  remember,
} from '../../src/core/colony/quarters.ts';
import { traceCauses, writeReport } from '../../src/core/colony/report.ts';
import { laborSystem } from '../../src/core/colony/systems/labor.ts';
import { quartersSystem } from '../../src/core/colony/systems/quarters.ts';
import { type ColonyContext, type Quarter } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

/** A town of three hundred people in three quarters, with nobody at its head. */
function town(ships = true): ColonyContext {
  const preset = findPreset('trappist-1e');
  const planet = {
    ...preset,
    parameters: { ...preset.parameters, supplyIntervalYears: ships ? 2 : 0 },
  };
  const context = foundColony(createExperiment(planet, 1, { crew: 300, cargoTonnes: 6_000 }));
  const { state } = context;
  while (structuresOf(state, 'house').length < 3 * QUARTER_HOUSES) addStructure(context, 'house');
  const houses = structuresOf(state, 'house');
  living(state).forEach((person, i) => {
    person.homes = [{ day: 0, house: houses[i % (3 * QUARTER_HOUSES)]!.id }];
    person.morale = 0.6;
  });
  state.society.council.leader = null;
  state.society.council.caution = 0;
  state.society.council.ambition = 1;
  if (!ships) state.supply.nextShipDay = null;
  review(context, 1);
  return context;
}

/** Lets the town take stock a number of times, four of which make a year. */
function review(context: ColonyContext, times: number, before?: () => void): void {
  for (let i = 0; i < times; i += 1) {
    context.state.clock.step += 9;
    context.state.clock.step -= context.state.clock.step % 9;
    context.state.clock.day = context.state.clock.step * 10;
    before?.();
    quartersSystem.step(context);
  }
}

function lastOf(context: ColonyContext): Quarter {
  return context.state.town.quarters.at(-1)!;
}

/** Runs out of spares, and lets the last in turn bear most of it until it shuts its gate. */
function estrange(context: ColonyContext): void {
  const { state } = context;
  record(state, {
    kind: 'shortage',
    weight: 2,
    text: 'Spare parts are running out.',
    causes: [{ fact: 'A test.' }],
    shortage: 'parts',
  });
  for (let i = 0; i < 80 && lastOf(context).shut === null; i += 1)
    review(context, 1, () => {
      for (let step = 0; step < 9; step += 1) remember(state, 'repairs', dealOut(state, 0.7), 0.7);
    });
}

describe('a shortage in a town', () => {
  it('is dealt out so that nothing is won or lost by it', () => {
    const context = town();
    const { quarters } = context.state.town;
    expect(quarters.map(({ id }) => id)).toEqual([0, 1, 2]);
    const all = quarters.reduce((sum, { people }) => sum + people, 0);
    for (const missing of [0.02, 0.3, 0.7, 0.95, 1]) {
      const share = dealOut(context.state, missing);
      const borne = quarters.reduce((sum, { id, people }) => sum + share(id) * people, 0) / all;
      expect(borne).toBeCloseTo(missing, 9);
      for (const { id } of quarters) {
        expect(share(id)).toBeGreaterThanOrEqual(0);
        expect(share(id)).toBeLessThanOrEqual(1 + 1e-9);
      }
      expect(share(null)).toBe(missing);
    }
  });

  it('is borne by the last in turn, and the quarter of the leader is never last', () => {
    const context = town();
    const { state } = context;
    const share = dealOut(state, 0.4);
    expect(share(2)).toBeGreaterThan(share(1));
    expect(share(1)).toBeGreaterThan(share(0));
    const leader = living(state).find((person) => quarterOf(state, person) === 2)!;
    state.society.council.leader = leader.id;
    expect(inTurn(state).map(({ id }) => id)).toEqual([2, 0, 1]);
    expect(dealOut(state, 0.4)(2)).toBeLessThan(dealOut(state, 0.4)(1));
  });

  it('falls on everyone alike by lot, and in a place where everyone knows everyone', () => {
    const context = town();
    context.state.town.lots = 0;
    for (const id of [0, 1, 2]) expect(dealOut(context.state, 0.4)(id)).toBe(0.4);
    const small = foundColony(createExperiment(findPreset('mars'), 1, { crew: 80 }));
    review(small, 1);
    expect(small.state.town.quarters).toHaveLength(0);
    expect(dealOut(small.state, 0.4)(0)).toBe(0.4);
  });

  it('leaves no grudge where all go short alike', () => {
    const context = town();
    for (let i = 0; i < 200; i += 1) remember(context.state, 'food', () => 0.5, 0.5);
    review(context, 8);
    for (const { trust, warned } of context.state.town.quarters) {
      expect(trust).toBeCloseTo(0.8, 6);
      expect(warned).toBeNull();
    }
  });
});

describe('a quarter that always comes last', () => {
  it('complains for all to read, long before it shuts its gate', () => {
    const context = town();
    const { state } = context;
    estrange(context);
    const quarter = lastOf(context);
    expect(quarter.shut).not.toBeNull();
    const [shut, warned] = [state.log[quarter.shut!]!, state.log[quarter.warned!]!];
    expect(shut.day - warned.day).toBeGreaterThan(365);
    expect(shut.causes[0]).toEqual({ event: warned.id });
    expect(warned.text).toContain(nameOfQuarter(quarter.id));
    // The way back leads to what was scarce.
    expect(traceCauses(state, shut.id).map((step) => step.text)).toContain(
      'Spare parts are running out.',
    );
  });

  it('keeps a part of its work behind the gate', () => {
    const context = town();
    const sum = (): number =>
      Object.values(context.state.labor.capacity).reduce((all, one) => all + one, 0);
    laborSystem.step(context);
    const open = sum();
    estrange(context);
    laborSystem.step(context);
    expect(sum()).toBeLessThan(open * 0.92);
    expect(sum()).toBeGreaterThan(open * 0.7);
  });

  it('opens it again once lots decide', () => {
    const context = town();
    const { state } = context;
    estrange(context);
    const { id } = lastOf(context);
    state.town.lots = record(state, {
      kind: 'quarter',
      weight: 1,
      text: 'The quarters draw lots.',
      causes: [{ event: lastOf(context).shut! }],
    });
    review(context, 60);
    const quarter = state.town.quarters.find((one) => one.id === id)!;
    expect(quarter.shut).toBeNull();
    expect(state.log.some((event) => event.text.endsWith('stands open again.'))).toBe(true);
  });

  it('leaves in the end with its share of everything, and whole families', () => {
    const context = town(false);
    const { state } = context;
    estrange(context);
    const { id } = lastOf(context);
    const before = {
      people: living(state).length,
      parts: state.stocks.parts,
      greenhouses: structuresOf(state, 'greenhouse').length,
    };
    review(context, 400);
    const event = state.log.find(isSplit)!;
    expect(event.weight).toBe(3);
    const share = event.people.length / before.people;
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.5);
    expect(state.stocks.parts).toBeCloseTo(before.parts * (1 - share), 3);
    expect(state.flows['taken along']!.parts).toBeCloseTo(-before.parts * share, 3);
    expect(structuresOf(state, 'greenhouse').length).toBe(
      before.greenhouses - Math.floor(before.greenhouses * share),
    );
    const houses = standing(state, 'house');
    expect(houses.some((house) => Math.floor((house.number - 1) / QUARTER_HOUSES) === id)).toBe(
      false,
    );
    for (const person of living(state)) expect(quarterOf(state, person)).not.toBe(id);
    for (const one of event.people) {
      const person = state.people[one]!;
      expect(person.end?.kind).toBe('left');
      if (person.partner !== null) expect(event.people).toContain(person.partner);
    }
  });

  it('does not walk away while ships come, but asks for a place on them', () => {
    const context = town();
    const { state } = context;
    estrange(context);
    review(context, 400);
    expect(state.log.some(isSplit)).toBe(false);
    expect(state.log.some((event) => event.text.includes('They will take the next ships.'))).toBe(
      true,
    );
  });
});

describe('a town with quarters, over a long time', () => {
  // A platform where a fever was locked into one quarter, which left ten years later.
  const experiment = createExperiment(generatePlanet(30), 1, { crew: 200, cargoTonnes: 2_200 }, 60);
  const run = runColony(experiment);
  const { state } = run;

  it('never sees a gate shut or a quarter leave without a word before', () => {
    const events = state.log.filter((event) => event.kind === 'quarter' || isSplit(event));
    expect(events.length).toBeGreaterThan(3);
    for (const event of events) {
      if (!isSplit(event) && !event.text.includes('shuts its gate')) continue;
      const [first] = event.causes;
      const reason = first && 'event' in first ? state.log[first.event]! : undefined;
      expect(reason?.kind).toBe('quarter');
      expect(event.day - reason!.day).toBeGreaterThan(60);
    }
  });

  it('goes on from a copy exactly as from the landing', () => {
    const half = runColonyUntil(experiment, 36 * 365);
    expect(half.state.town.quarters.length).toBeGreaterThan(1);
    expect(JSON.stringify(continueColony(half, experiment).state)).toBe(JSON.stringify(state));
  });

  it('counts those who left with their quarter apart from those who went home', () => {
    const event = state.log.find(isSplit)!;
    const { left, split } = writeReport(run);
    expect(split).toBe(event.people.length);
    expect(left + split).toBe(state.people.filter((person) => person.end?.kind === 'left').length);
    for (const person of living(state)) {
      const home = currentHome(person);
      if (home !== null) expect(state.structures[home]!.status).not.toBe('ruined');
    }
  });
});
