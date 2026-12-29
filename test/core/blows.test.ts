import { describe, expect, it } from 'vitest';
import {
  addStructure,
  eventsOf,
  living,
  luck,
  record,
  recordDeaths,
  structuresOf,
} from '../../src/core/colony/colony.ts';
import { foundColony, stepColony } from '../../src/core/colony/engine.ts';
import { ruleOf, sealedDays } from '../../src/core/colony/rules.ts';
import { farmSystem } from '../../src/core/colony/systems/farm.ts';
import { laborSystem } from '../../src/core/colony/systems/labor.ts';
import { assessNeeds } from '../../src/core/colony/systems/planner.ts';
import { assignHomes } from '../../src/core/colony/systems/homes.ts';
import { addPerson } from '../../src/core/colony/systems/population.ts';
import { memoryOf, rulesSystem } from '../../src/core/colony/systems/rules.ts';
import { breakStructure } from '../../src/core/colony/trouble.ts';
import type {
  ColonyContext,
  DeathCause,
  Rule,
  RuleKind,
  Structure,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

const WHY = [{ fact: 'It is a test.' }];

/** A town on Mars with enough houses for everyone. */
function town(people: number, seed = 1): ColonyContext {
  const context = foundColony(createExperiment(findPreset('mars'), seed));
  const { state } = context;
  while (living(state).length < people) {
    addPerson(context, { ageYears: 30, bornHere: false, occupation: 'builder', skill: 0.6 });
  }
  while (structuresOf(state, 'house').length < people / 5) addStructure(context, 'house');
  assignHomes(context);
  return context;
}

function copy(context: ColonyContext): ColonyContext {
  return { ...context, state: structuredClone(context.state) };
}

function standingRule(context: ColonyContext, kind: RuleKind): Rule {
  const { state } = context;
  const event = record(state, { kind: 'rule', weight: 2, text: 'A rule.', causes: WHY });
  const rule: Rule = {
    kind,
    since: state.clock.day,
    until: null,
    lastBlow: state.clock.day,
    event,
    reason: 0,
    dead: 3,
    author: null,
    dropped: null,
    droppedBy: null,
    memory: 1,
  };
  state.rules.push(rule);
  return rule;
}

function kill(context: ColonyContext, count: number, cause: DeathCause): void {
  recordDeaths(context, living(context.state).slice(0, count), cause, WHY, 'in a test');
}

/** Lets the council look at its rules once, some days later. */
function review(context: ColonyContext, days: number): void {
  context.state.clock.step = (Math.floor(context.state.clock.step / 9) + 1) * 9;
  context.state.clock.day += days;
  rulesSystem.step(context);
}

const dead = (context: ColonyContext, cause: DeathCause): number =>
  context.state.people.filter((person) => person.end?.cause === cause).length;

describe('a blow', () => {
  it('leaves a rule with an author, a day, and a reason', () => {
    const context = town(150);
    const { state } = context;
    const [leader] = living(state).slice(-1);
    state.society.council.leader = leader!.id;
    kill(context, 4, 'decompression');
    review(context, 90);
    const rule = ruleOf(state, 'second-door');
    expect(rule).toMatchObject({ author: leader!.id, since: 90, until: null, dead: 4 });
    expect(state.log[rule!.reason]!.kind).toBe('death');
    const event = state.log[rule!.event]!;
    expect(event.text).toContain(leader!.name);
    expect(event.causes[0]).toEqual({ event: rule!.reason });
  });

  it('that a town hardly feels leaves none', () => {
    const context = town(600);
    kill(context, 4, 'decompression');
    review(context, 90);
    expect(context.state.rules).toEqual([]);
  });

  it('of old age or a weak heart leaves none', () => {
    const context = town(150);
    kill(context, 8, 'old age');
    kill(context, 8, 'illness');
    review(context, 90);
    expect(context.state.rules).toEqual([]);
  });
});

describe('a rule', () => {
  it('holds while people remember, and goes with the last of them', () => {
    const context = town(150);
    const { state } = context;
    state.society.council.ambition = 1;
    state.society.council.caution = 0;
    const rule = standingRule(context, 'second-door');
    for (let i = 0; i < 40; i += 1) review(context, 90);
    expect(rule.until).toBeNull();
    expect(rule.memory).toBe(1);

    // Newcomers know the story only from others, and nobody told them.
    for (const person of state.people.slice(0, 120)) person.arrivedDay = state.clock.day;
    expect(memoryOf(state, rule)).toMatchObject({ adults: 150, witnesses: 30, share: 0.2 });
    for (let i = 0; i < 200 && rule.until === null; i += 1) review(context, 10);
    expect(rule.until).not.toBeNull();
    const event = state.log[rule.dropped!]!;
    expect(event.causes[0]).toEqual({
      fact: 'Of 150 grown-ups, 30 lived through the broken walls of year 0.',
    });
    // It stays in the list, so that the past can be drawn.
    expect(state.rules).toContain(rule);
  });

  it('is worth less to the children of those who were there', () => {
    const context = town(100);
    const { state } = context;
    const rule = standingRule(context, 'distance');
    state.clock.day += 30 * 365;
    const [mother, father] = living(state);
    for (let i = 0; i < 100; i += 1) {
      const parents = [mother!, father!] as const;
      const child = { ageYears: 20, bornHere: true, parents, occupation: null, skill: 0 };
      addPerson(context, child).arrivedDay = state.clock.day - 20 * 365;
    }
    expect(memoryOf(state, rule).share).toBeCloseTo((100 + 0.35 * 100) / 200, 9);
  });

  it('comes back after the next blow, which names the year and the council', () => {
    const context = town(400);
    const { state } = context;
    const leader = living(state).at(-1)!;
    const rule = standingRule(context, 'second-door');
    state.clock.day = 60 * 365;
    rule.until = state.clock.day;
    rule.droppedBy = leader.id;
    rule.dropped = record(state, { kind: 'rule', weight: 2, text: 'It is dropped.', causes: WHY });
    const lost = emptyRow(context);
    expect(lost).toBeGreaterThan(0);
    const lapse = state.log.find((event) => event.text.startsWith('The second doors stand open.'))!;
    expect(lapse.text).toContain(`${leader.name} gave up that rule in year 60`);
    expect(lapse.causes[0]).toEqual({ event: rule.dropped });
    const row = state.log.find((event) => event.text.includes('The whole row'))!;
    expect(row.causes[0]).toEqual({ event: lapse.id });
    expect(eventsOf(state, 'death').at(-1)!.causes[0]).toEqual({ event: row.id });
    kill(context, 8, 'decompression');
    review(context, 90);
    expect(ruleOf(state, 'second-door')).toBeDefined();
    expect(state.log.at(-1)!.text).toContain('The old rule is back, 3 months after');
  });
});

/** Breaks a house whose wall is torn and whose door jams. Returns how many people die. */
function emptyRow(context: ColonyContext): number {
  const { state } = context;
  const torn = (house: Structure): boolean =>
    luck(context, 'hole', house.id).chance(0.25) && luck(context, 'door', house.id).chance(0.02);
  let house: Structure | undefined;
  while (!house) {
    state.clock.step += 1;
    house = structuresOf(state, 'house').find(torn);
  }
  breakStructure(context, house, WHY, 'It breaks.');
  return dead(context, 'decompression');
}

describe('the same blow', () => {
  it('takes far fewer people where the rule stands', () => {
    let without = 0;
    let kept = 0;
    for (let seed = 1; seed <= 5; seed += 1) {
      const open = town(400, seed);
      const closed = copy(open);
      standingRule(closed, 'second-door');
      without += emptyRow(open);
      kept += emptyRow(closed);
    }
    expect(without).toBeGreaterThan(20);
    expect(kept).toBeLessThan(without * 0.2);
  });

  it('empties a longer row in a larger town', () => {
    const inside = (people: number): number => {
      const context = town(people);
      emptyRow(context);
      const row = context.state.log.find((event) => event.text.includes('The whole row'))!;
      return Number(/with (\d+) people/.exec(row.text)![1]);
    };
    expect(inside(100)).toBeLessThan(30);
    expect(inside(900)).toBeGreaterThan(50);
  });

  it('starves nobody while a sealed store lasts', () => {
    const base = createExperiment(findPreset('mars'), 1);
    const context = foundColony(base);
    for (let step = 0; step < 100; step += 1) stepColony(context);
    const hungry = (sealed: boolean): ColonyContext => {
      const fork = copy(context);
      const { state } = fork;
      state.supply.nextShipDay = null;
      if (sealed) standingRule(fork, 'sealed-store');
      const daily = living(state).length * 0.62;
      const food = daily * (sealed ? 200 + 180 : 200);
      state.stocks.food = food;
      const event = record(state, { kind: 'blight', weight: 3, text: 'A blight.', causes: WHY });
      state.farm.blight = {
        event,
        share: 1,
        startedDay: state.clock.day,
        endDay: state.clock.day + 330,
        disease: 'blight',
        great: false,
        turns: [],
      };
      for (let step = 0; step < 40; step += 1) stepColony(fork);
      return fork;
    };
    expect(dead(hungry(false), 'hunger')).toBeGreaterThan(0);
    const fed = hungry(true);
    expect(dead(fed, 'hunger')).toBe(0);
    expect(fed.state.log.some((e) => e.text.startsWith('The sealed store is opened.'))).toBe(true);
    // Even a full store costs something: a part of it spoils.
    expect(fed.state.flows['food spoiled']!.food).toBeLessThan(0);
  });
});

describe('the price of a rule', () => {
  it('is paid in hands, parts, food, and rooms', () => {
    const context = town(400);
    const { state } = context;
    laborSystem.step(context);
    const before = structuredClone(state.labor);
    const want = (kind: string): number =>
      assessNeeds(context).find((need) => need.kind === kind)?.want ?? 0;
    const beds = want('greenhouse');
    const houses = want('house');

    standingRule(context, 'second-door');
    laborSystem.step(context);
    expect(state.labor.demand.engineer).toBeGreaterThan(before.demand.engineer);
    const { parts } = state.stocks;
    rulesSystem.step(context);
    expect(state.stocks.parts).toBeLessThan(parts);

    standingRule(context, 'never-alone');
    laborSystem.step(context);
    expect(state.labor.capacity.builder).toBeCloseTo(before.capacity.builder * 0.93, 6);
    expect(state.labor.capacity.grower).toBeCloseTo(before.capacity.grower, 6);

    standingRule(context, 'sealed-store');
    // The store itself is the price: a year of food behind a lock, and a little of it spoils.
    expect(sealedDays(state)).toBeGreaterThan(0);
    expect(want('greenhouse')).toBeGreaterThanOrEqual(beds);
    standingRule(context, 'distance');
    laborSystem.step(context);
    expect(state.labor.capacity.grower).toBeLessThan(before.capacity.grower);
    expect(want('house')).toBeGreaterThan(houses);
  });
});

describe('a great crop failure', () => {
  it('needs a large farm, and takes nearly everything', () => {
    const worst = (greenhouses: number): number => {
      const context = town(24);
      const { state } = context;
      while (structuresOf(state, 'greenhouse').length < greenhouses)
        addStructure(context, 'greenhouse');
      let share = 0;
      for (let step = 0; step < 9_000; step += 1) {
        state.clock.step += 1;
        state.clock.day += 10;
        farmSystem.step(context);
        share = Math.max(share, state.farm.blight?.share ?? 0);
      }
      const great = eventsOf(state, 'blight').filter((event) => event.weight === 3);
      for (let i = 1; i < great.length; i += 1)
        expect(great[i]!.day - great[i - 1]!.day).toBeGreaterThan(20 * 365);
      return share;
    };
    expect(worst(6)).toBeLessThanOrEqual(0.8);
    expect(worst(60)).toBeGreaterThan(0.85);
  });
});
