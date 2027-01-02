/** A founding that takes time: people live in their ship and build their town themselves. */

import { describe, expect, it } from 'vitest';
import { currentHome, living, structuresOf } from '../../src/core/colony/colony.ts';
import { HOUSE_CAPACITY, STRUCTURE_TYPES } from '../../src/core/colony/content.ts';
import { foundColony, runColonyUntil, stepColony } from '../../src/core/colony/engine.ts';
import { ROBOT_PANELS, robotsFoundry } from '../../src/core/colony/founding.ts';
import { peopleAboard, shipBeds, shipPower } from '../../src/core/colony/home-ship.ts';
import { changedPast } from '../../src/core/colony/past.ts';
import { MOST_NAMES, openSites } from '../../src/core/colony/sites.ts';
import {
  STEP_DAYS,
  type ColonyContext,
  type ColonyState,
  type Experiment,
  type Resource,
  type Spell,
  type Structure,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset, PRESETS } from '../../src/core/planet/presets.ts';
import {
  foundShared,
  readCheckpoint,
  resume,
  SharedLife,
  FOUNDING_REHEARSAL,
  FOUNDING_TRIAL,
  withWorkUnderWay,
  writeCheckpoint,
} from '../../src/core/shared.ts';
import { RULES_VERSION } from '../../src/core/colony/engine.ts';

const gradual = (experiment: Experiment): Experiment => ({ ...experiment, founding: 'gradual' });
/** The trial with a work crew. Grown-ups without ties find each other, and that tests the most. */
const trialWith = (rehearsal: number): ColonyContext =>
  foundShared({ ...FOUNDING_TRIAL, rehearsal, party: 'crew' });
const familiesWith = (rehearsal: number): ColonyContext =>
  foundShared({ ...FOUNDING_TRIAL, rehearsal });
const sum = (values: readonly number[]): number => values.reduce((all, value) => all + value, 0);

describe('a gradual founding', () => {
  it('is only for those who ask for it, so every old experiment keeps its meaning', () => {
    for (const planet of PRESETS) {
      const experiment = createExperiment(planet, 3, {}, 4);
      expect(experiment).not.toHaveProperty('founding');
      const usual = runColonyUntil(experiment, 1000).state;
      const named = runColonyUntil({ ...experiment, founding: 'finished' }, 1000).state;
      expect(named).toEqual(usual);
      expect(usual.ship).toBeNull();
      expect(structuresOf(foundColony(experiment).state, 'house').length).toBeGreaterThan(0);
    }
  });

  it('lands the same cargo as a finished one, and only panels that robots can have cast', () => {
    for (const planet of PRESETS) {
      const experiment = createExperiment(planet, 5);
      const town = foundColony(experiment).state;
      const camp = foundColony(gradual(experiment)).state;
      const inTown = (state: ColonyState, resource: 'parts' | 'electronics'): number =>
        (state.flows['first cargo']?.[resource] ?? 0) +
        sum(
          state.structures
            // What robots wore out before anybody came was never cargo.
            .filter(({ status, kind }) => status !== 'ruined' && kind !== 'lifting-envelope')
            .map(({ kind, electronics }) =>
              resource === 'parts' ? STRUCTURE_TYPES[kind].parts : electronics,
            ),
        );
      for (const resource of ['parts', 'electronics'] as const)
        expect(inTown(camp, resource), `${planet.id} ${resource}`).toBeCloseTo(
          inTown(town, resource),
          4,
        );
      for (const resource of ['food', 'water', 'oxygen'] as const)
        expect(camp.stocks[resource]).toBeCloseTo(town.stocks[resource], 6);
      const kits = (state: ColonyState): number =>
        state.supply.reactorKits +
        state.projects.filter(({ kind }) => kind === 'reactor').length +
        structuresOf(state, 'reactor').length;
      expect(kits(camp)).toBe(kits(town));
      expect(camp.flows['cast by robots']!.material).toBeLessThanOrEqual(ROBOT_PANELS);
      expect(camp.flows['material won']).toBeUndefined();
    }
  });

  it('counts the panels of one foundry in two years, and leaves it there worn out', () => {
    expect(ROBOT_PANELS).toBe(330 * 730);
    const context = trialWith(0);
    const { state } = context;
    expect(state.flows['cast by robots']!.material).toBe(ROBOT_PANELS);
    const foundry = robotsFoundry(context)!;
    expect(foundry).toMatchObject({ kind: 'foundry', number: 1, status: 'ruined', builtDay: 0 });
    expect(structuresOf(state, 'foundry')).toHaveLength(0);
    while (structuresOf(state, 'foundry').length === 0) stepColony(context);
    expect(structuresOf(state, 'foundry')[0]!.number).toBe(2);
    expect(robotsFoundry(context)).toBe(foundry);
  });

  it('gives everybody a bunk, and power that nobody lacks, on the first evening', () => {
    for (const planet of PRESETS) {
      const context = foundColony(gradual(createExperiment(planet, 2)));
      const { state } = context;
      expect(peopleAboard(state)).toHaveLength(living(state).length);
      expect(shipPower(state)).toBeGreaterThan(0);
      expect(state.power.lifeSupport).toBe(1);
      expect(state.history.map(({ day }) => day)).toEqual([0]);
      expect(state.ship!.days).toEqual([
        expect.objectContaining({ day: 0, aboard: living(state).length }),
      ]);
      // The council has met, so the first crews can begin in the morning.
      expect(state.projects.length).toBeGreaterThan(0);
      expect(openSites(state, 0).map(({ plot }) => plot)).toEqual(
        state.projects.map(({ plot }) => plot),
      );
    }
  });
});

describe('the first years in a ship', () => {
  const YEARS = 4;
  const lives = [0, 1, 2, 3].map(trialWith);
  const presets = PRESETS.map((planet, i) =>
    foundColony(gradual(createExperiment(planet, i + 1, {}, YEARS + 1))),
  );
  const all = [...lives, ...[4, 5].map(familiesWith), ...presets];
  /** What was free, idle, and worked in each step, by colony. */
  const books = all.map((context) => {
    const { state } = context;
    const days = (spells: readonly Spell[]): number => sum(spells.map((spell) => spell.days));
    // A step after its building was finished, a large crew is forgotten, so its days are kept here.
    const known = new Map<number, number>();
    const total = (): { days: number; spells: number } => {
      const sites = [...state.projects, ...state.structures];
      let spells = state.ship!.unloading.length;
      for (const { plot, spells: own, crew } of sites) {
        const isCut = own.length < crew;
        if (!isCut) known.set(plot, days(own));
        spells += crew;
      }
      return { days: sum([...known.values()]) + days(state.ship!.unloading), spells };
    };
    const steps: { free: number; worked: number; slack: number }[] = [];
    let before = total();
    while (!state.outcome && state.clock.day < YEARS * 365) {
      const hold = state.ship!.hold;
      stepColony(context);
      const now = total();
      expect(state.ship!.hold).toBeLessThanOrEqual(hold);
      steps.push({
        free: state.labor.spare - state.labor.idle,
        worked: now.days - before.days,
        slack: 0.01 * (now.spells + 10),
      });
      before = now;
    }
    return steps;
  });

  it('spends all free days of all people on crates and sites, or says that they were idle', () => {
    for (const steps of books)
      for (const { free, worked, slack } of steps)
        expect(Math.abs(free - worked)).toBeLessThan(slack);
  });

  it('books every kilogram that moves', () => {
    for (const { state } of all)
      for (const resource of Object.keys(state.stocks) as Resource[]) {
        const booked = sum(Object.values(state.flows).map((flow) => flow[resource]));
        const scale = sum(Object.values(state.flows).map((flow) => Math.abs(flow[resource]))) + 1;
        expect(Math.abs(state.stocks[resource] - booked) / scale).toBeLessThan(1e-9);
      }
  });

  it('writes down nothing that is dated after its step', () => {
    for (const { state } of all) {
      const { day } = state.clock;
      const dates = [
        ...state.log.map((event) => event.day),
        ...state.ship!.days.map((one) => one.day),
        ...state.ship!.unloading.flatMap(({ from, until }) => [from, until]),
        ...state.people.flatMap(({ homes }) => homes.map((home) => home.day)),
        ...[...state.structures, ...state.projects].flatMap(({ begunDay, spells, growth }) => [
          begunDay ?? 0,
          ...spells.flatMap(({ from, until }) => [from, until]),
          ...growth.map((mark) => mark.day),
        ]),
        ...state.structures.flatMap(({ builtDay, doneDay }) => [builtDay, doneDay]),
      ];
      expect(Math.max(...dates)).toBeLessThanOrEqual(day);
      expect(state.log.every((event, i) => i === 0 || event.day >= state.log[i - 1]!.day)).toBe(
        true,
      );
    }
  });

  it('never changes a day that is over', () => {
    const context = trialWith(3);
    const { state } = context;
    const moments: ColonyState[] = [];
    while (state.clock.day < 300) {
      moments.push(structuredClone(state));
      stepColony(context);
    }
    // Some of them end with a crew that is too large to be remembered.
    const isLarge = ({ structures, clock }: ColonyState): boolean =>
      structures.some(({ builtDay, crew }) => builtDay === clock.day && crew > MOST_NAMES);
    expect(moments.filter(isLarge).length).toBeGreaterThan(3);
    for (const moment of moments)
      expect(changedPast(moment, state), `day ${moment.clock.day}`).toBeNull();
  });

  it('gives the first beds of a house to those who worked on it longest', () => {
    for (const { state } of lives) {
      const workOn = ({ spells }: Structure, person: number): number =>
        sum(spells.filter((spell) => spell.person === person).map(({ days }) => days));
      const [first] = state.log.filter(({ kind }) => kind === 'moved');
      const house = state.structures[first!.structures[0]!]!;
      expect(house.builtDay).toBe(first!.day);
      expect(new Set(house.spells.map(({ person }) => person)).size).toBe(house.crew);
      const work = first!.people.map((person) => ({ person, days: workOn(house, person) }));
      // Whoever worked on it takes a partner along who may have worked somewhere else.
      const alone = work.filter(({ person }) => {
        const [bond] = state.people[person]!.partners;
        return !bond || bond.from > first!.day;
      });
      const least = Math.min(...alone.map(({ days }) => days));
      const others = state.people.filter(({ id }) => !first!.people.includes(id));
      const taken = others.filter(({ partners }) => (partners[0]?.from ?? Infinity) > first!.day);
      for (const { id } of taken) expect(workOn(house, id)).toBeLessThanOrEqual(least);
    }
  });

  it('crowds nobody while there are bunks, and tells of everybody who leaves the ship', () => {
    for (const context of [trialWith(0), trialWith(1), familiesWith(2), familiesWith(3)]) {
      const { state } = context;
      while (shipBeds(state) > 0 && peopleAboard(state).length > 0) {
        const aboard = new Set(peopleAboard(state).map(({ id }) => id));
        stepColony(context);
        const load = new Map<number, number>();
        for (const person of living(state)) {
          const home = currentHome(person);
          if (home !== null) load.set(home, (load.get(home) ?? 0) + 1);
        }
        // Two people who found each other squeeze in. On the last day aboard, everybody does.
        // A family of five stays together even there, so its house may hold four more than others.
        const { party } = context.experiment.colony;
        const each = Math.ceil(living(state).length / structuresOf(state, 'house').length);
        const packed = party === 'families' ? each + HOUSE_CAPACITY - 1 : 2 * HOUSE_CAPACITY;
        const most = shipBeds(state) > 0 ? HOUSE_CAPACITY + 1 : packed;
        for (const count of load.values()) expect(count).toBeLessThanOrEqual(most);
        const told = state.log.filter(
          ({ kind, day }) => kind === 'moved' && day === state.clock.day,
        );
        const left = [...aboard].filter(
          (id) => state.people[id]!.end === null && currentHome(state.people[id]!) !== null,
        );
        // The log also names whoever comes from another house to live with one of them.
        const names = told.flatMap(({ people }) => people);
        expect(names.filter((id) => aboard.has(id)).sort((a, b) => a - b)).toEqual(
          left.sort((a, b) => a - b),
        );
      }
      expect(state.ship!.ended).not.toBeNull();
      expect(state.log[state.ship!.ended!]!.day).toBe(state.clock.day);
    }
  });

  it('says ahead of time that the beds aboard will be gone', () => {
    for (const { state } of all) {
      const { warned, ended, days } = state.ship!;
      const isLost = ended !== null && days.findLast(({ aboard }) => aboard > 0) !== undefined;
      if (!isLost || /Nobody sleeps aboard/.test(state.log[ended]!.text)) continue;
      expect(warned).not.toBeNull();
      expect(state.log[ended]!.day - state.log[warned!]!.day).toBeGreaterThanOrEqual(30);
    }
  });

  it('keeps what the council put off, with every decision', () => {
    for (const { state } of lives) {
      const decisions = state.log.filter(
        ({ kind, text }) => kind === 'decision' && /build/.test(text),
      );
      expect(decisions.length).toBeGreaterThan(10);
      expect(decisions.filter(({ second }) => second).length).toBeGreaterThan(decisions.length / 2);
      expect(
        decisions.some(({ causes }) =>
          causes.some((c) => 'fact' in c && /is less urgent/.test(c.fact)),
        ),
      ).toBe(true);
    }
  });
});

// Who worked longest on a house gets the first bed there, so in the first months names decide who
// lives where. That is meant. Nothing else may follow from them.
describe('names in a gradual founding', () => {
  /** Everything but names: what a rule could be about. */
  const numbersOf = ({ state }: ColonyContext): string =>
    JSON.stringify({
      ...state,
      log: state.log.map(({ day, kind, weight, people, structures }) => ({
        day,
        kind,
        weight,
        people,
        structures,
      })),
      people: state.people.map((person) => ({ ...person, name: '' })),
    });

  it('change no number', () => {
    const usual = trialWith(5);
    const renamed = trialWith(5);
    while (usual.state.clock.day < 3000) {
      stepColony(usual);
      for (const person of renamed.state.people) person.name = `Number ${person.id}`;
      stepColony(renamed);
    }
    expect(renamed.state.people.at(-1)!.name).not.toBe(usual.state.people.at(-1)!.name);
    expect(numbersOf(renamed)).toBe(numbersOf(usual));
  });

  it('and who worked where decides after the ship at most who finds whom', () => {
    const usual = trialWith(6);
    const forgets = trialWith(6);
    for (const context of [usual, forgets])
      while (context.state.ship!.ended === null) stepColony(context);
    // The log says of a couple where they worked together, so its numbers may differ.
    const life = ({ state }: ColonyContext): string =>
      JSON.stringify(
        [
          state.stocks,
          state.labor,
          state.society,
          state.people,
          state.structures.map(({ kind, builtDay, condition }) => [kind, builtDay, condition]),
        ],
        // Both are numbers of entries in the log.
        (key, value: unknown) => (key === 'event' || key === 'heard' ? null : value),
      );
    const pairs = ({ state }: ColonyContext): (number | null)[] =>
      state.people.map(({ partner }) => partner);
    let same = 0;
    while (usual.state.clock.day < 3000) {
      const { structures, projects } = forgets.state;
      for (const site of [...structures, ...projects])
        Object.assign(site, { spells: [], lead: null, crew: 0 });
      stepColony(usual);
      stepColony(forgets);
      // Once two other people are a couple, they have other children, and the lives part.
      if (JSON.stringify(pairs(forgets)) !== JSON.stringify(pairs(usual))) break;
      expect(life(forgets)).toBe(life(usual));
      same += 1;
    }
    expect(same).toBeGreaterThan(20);
  });
});

describe('the trial colony', () => {
  /** With another luck, because nobody is to know what the real one will bring. */
  const rehearsed = { ...FOUNDING_TRIAL, rehearsal: 7 };

  it('is a gradual founding of families that land in the morning', () => {
    expect(FOUNDING_TRIAL).toMatchObject({
      founding: 'gradual',
      party: 'families',
      landsAtHour: 6,
      daysPerDay: 168,
    });
  });

  it('has its date for its luck, which no picture and no test has lived', () => {
    expect(FOUNDING_TRIAL.rehearsal).toBe(Number(FOUNDING_TRIAL.begins.replaceAll('-', '')));
    expect(FOUNDING_REHEARSAL).toEqual({ ...FOUNDING_TRIAL, rehearsal: 0 });
  });

  it('is the same from a checkpoint as from the start', () => {
    const eras = [{ from: 0, rules: RULES_VERSION, commit: 'this' }];
    const whole = JSON.stringify(new SharedLife(rehearsed).on(1500).state);
    for (const day of [0, 10, 70, 440, 900]) {
      const stored = writeCheckpoint(new SharedLife(rehearsed).on(day), eras);
      expect(JSON.stringify(resume(readCheckpoint(stored), 1500).state)).toBe(whole);
    }
  });

  it('shows the work of a step that is under way, and nobody who moves out in it', () => {
    const life = new SharedLife(rehearsed);
    for (let day = 0; day < 600; day += STEP_DAYS) {
      const context = life.on(day);
      const shown = withWorkUnderWay(context);
      const { projects, ...rest } = shown;
      const { projects: open, ...now } = context.state;
      expect(rest).toEqual(now);
      expect(projects).toHaveLength(open.length);
    }
  });

  it('lives on another world as well', () => {
    const { state } = runColonyUntil(
      gradual(createExperiment(findPreset('mars'), 4, {}, 30)),
      5 * 365,
    );
    expect(state.outcome).toBeNull();
    expect(state.ship!.ended).not.toBeNull();
  });
});
