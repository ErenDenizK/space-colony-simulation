import { describe, expect, it } from 'vitest';
import {
  addStructure,
  living,
  record,
  recordDeaths,
  structureName,
} from '../../src/core/colony/colony.ts';
import { foundColony, livingUntil, stepColony } from '../../src/core/colony/engine.ts';
import { candidates, grownUps, regardFor, voicesFor } from '../../src/core/colony/seat.ts';
import { seatSystem } from '../../src/core/colony/systems/seat.ts';
import { worksOutside } from '../../src/core/colony/systems/labor.ts';
import { tiesOf, wordFor } from '../../src/core/colony/ties.ts';
import { bedFound, kinship } from '../../src/core/colony/wishes.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import type {
  ColonyContext,
  ColonyEvent,
  ColonyState,
  Matter,
  Person,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { PRESETS, findPreset } from '../../src/core/planet/presets.ts';

/** A town that builds itself, as the shared one does. */
function town(world: string | number, seed = 1): ColonyContext {
  const planet = typeof world === 'string' ? findPreset(world) : generatePlanet(world);
  const experiment = createExperiment(planet, seed);
  experiment.founding = 'gradual';
  return foundColony(experiment);
}

/** A town after its first step, in which nobody has done anything yet, good or bad. */
function firstDays(): { context: ColonyContext; state: ColonyState; leader: Person } {
  const context = town('trappist-1e');
  stepColony(context);
  const { state } = context;
  return { context, state, leader: state.people[state.society.council.leader!]! };
}

/** Somebody who could lead, and who means nothing to whoever does. */
function strangerTo(state: ColonyState, leader: Person): Person {
  const close = new Set(tiesOf(state, leader.id).map(({ person }) => person));
  return candidates(state).find((one) => one !== leader && !close.has(one.id))!;
}

/** The leader decides against a house, and then there are not enough homes. */
function wrongAboutHomes(context: ColonyContext, opponent: Person): void {
  const { state } = context;
  const { council } = state.society;
  const tell = (event: Partial<ColonyEvent>): number =>
    record(state, {
      kind: 'decision',
      weight: 1,
      text: '',
      causes: [{ fact: 'A test.' }],
      ...event,
    });
  council.matters.push({
    event: tell({}),
    day: state.clock.day,
    leader: council.leader!,
    opponent: opponent.id,
    wanted: 'house',
    until: null,
    ...{ ready: state.clock.day, sleeper: null, broken: null },
  });
  state.projects = [];
  state.clock.day += 10;
  tell({ kind: 'shortage', shortage: 'housing', text: 'There are not enough homes.' });
  seatSystem.step(context);
}

/** Lets a quarter pass in which nothing happens, up to the day on which people ask who should lead. */
function review({ state }: ColonyContext, step: () => void): void {
  state.clock.step = (Math.floor(state.clock.step / 9) + 1) * 9;
  state.clock.day += 10;
  step();
}

describe('the seat', () => {
  it('goes to the one to whom most people are close, from the first step on', () => {
    for (const context of [town('mars'), town('venus'), town(1003)]) {
      stepColony(context);
      const { state } = context;
      const [election] = state.log.filter(({ kind }) => kind === 'election');
      const leader = state.people[state.society.council.leader!]!;
      expect(election!.text).toContain(leader.name);
      const strength = (person: Person): number =>
        tiesOf(state, person.id)
          .filter((tie) => grownUps(state).includes(state.people[tie.person]!))
          .reduce((sum, tie) => sum + tie.strength, 0);
      const most = Math.max(...candidates(state).map(strength));
      expect(strength(leader)).toBeCloseTo(most, 9);
      // The record names some of those who are close.
      const fact = election!.causes.findLast((cause) => 'fact' in cause)!;
      const names = tiesOf(state, leader.id).map(({ person }) => state.people[person]!.name);
      expect(names.some((name) => 'fact' in fact && fact.fact.includes(name))).toBe(true);
      // Nobody has voted, so there is no vote to take out of the past.
      expect(undoingOf(state, election!)).toBeNull();
    }
  });

  it('keeps the course of the landing until the first vote', () => {
    const { state } = livingUntil(town('mars'), 4 * 365);
    const { council } = state.society;
    expect(council.leader).not.toBeNull();
    expect([council.caution, council.ambition]).toEqual([0.5, 0.5]);
  });

  it('survives one mistake, and is lost after the second', () => {
    const { context, state, leader } = firstDays();
    const opponent = strangerTo(state, leader);
    wrongAboutHomes(context, opponent);
    const told = state.log.at(-1)!;
    expect(told.text).toContain(opponent.name);
    expect(told.text).toContain(leader.name);
    review(context, () => seatSystem.step(context));
    expect(state.society.council.leader).toBe(leader.id);

    wrongAboutHomes(context, opponent);
    review(context, () => seatSystem.step(context));
    expect(state.society.council.leader).toBe(opponent.id);
    const change = state.log.findLast(({ kind }) => kind === 'election')!;
    expect(change.text).toContain(
      `${opponent.name} takes the lead of the council from ${leader.name}`,
    );
    expect(change.causes[0]).toEqual({ event: state.society.council.marks.at(-1)!.event });
  });

  it('is not lost over a blow that people already build against', () => {
    const { context, state, leader } = firstDays();
    const opponent = strangerTo(state, leader);
    const { matters } = state.society.council;
    matters.push({
      event: 0,
      day: state.clock.day,
      leader: leader.id,
      opponent: opponent.id,
      wanted: state.projects[0]!.kind,
      until: null,
      ...{ ready: state.clock.day, sleeper: null, broken: null },
    });
    const kind = { 'oxygen-plant': 'oxygen', house: 'housing' } as const;
    const shortage = kind[state.projects[0]!.kind as keyof typeof kind];
    expect(shortage).toBeDefined();
    record(state, { kind: 'shortage', weight: 2, text: '', causes: [{ fact: '' }], shortage });
    seatSystem.step(context);
    expect(state.society.council.marks).toEqual([]);
  });

  it('can go to somebody who only helped, again and again', () => {
    const { context, state, leader } = firstDays();
    const helper = strangerTo(state, leader);
    const failure = { kind: 'failure', weight: 1, text: 'It stands still.' } as const;
    for (let i = 0; i < 4; i += 1) {
      const event = record(state, { ...failure, causes: [{ fact: 'A test.' }] });
      const causes = [{ event }];
      const { id } = state.structures[0]!;
      const people = [helper.id];
      const repaired = { kind: 'repaired', weight: 0, text: 'It runs.', causes, people } as const;
      record(state, { ...repaired, causes: [...causes], people: [...people], structures: [id] });
    }
    review(context, () => seatSystem.step(context));
    expect(state.society.council.leader).toBe(helper.id);
  });

  it('is defended by those who are close to whoever holds it', () => {
    const { context, state, leader } = firstDays();
    const opponent = strangerTo(state, leader);
    wrongAboutHomes(context, opponent);
    const regard = regardFor(state, leader);
    const [friend] = tiesOf(state, leader.id).filter(
      ({ person }) => !tiesOf(state, opponent.id).some((tie) => tie.person === person),
    );
    expect(regard(state.people[friend!.person]!)).toBeGreaterThan(0);
    const voters = grownUps(state);
    expect(voicesFor(state, opponent, leader, voters)).toBeLessThan(voters.length);
  });
});

describe('a dispute', () => {
  const worlds = ['mars', 'titan', 'trappist-1e', 1000, 1001, 1002];

  it('names both, and leads back to what happened to the one who disagrees', () => {
    for (const world of worlds) {
      const { state } = livingUntil(town(world), 504);
      const disputes = state.log.filter(({ text }) => text.includes(' decides for '));
      expect(disputes.length, `disputes on ${world}`).toBeGreaterThan(0);
      for (const event of disputes) {
        const [leader, opponent] = event.people.map((id) => state.people[id]!);
        expect(event.text).toContain(`${leader!.name} decides for`);
        expect(event.text).toContain(`against ${opponent!.name}, who asked for`);
        expect(event.text).not.toMatch(/undefined|%/);
        expect(leader).not.toBe(opponent);
        const [cause] = event.causes;
        const behind = cause && 'event' in cause ? state.log[cause.event]! : null;
        expect(behind!.id).toBeLessThan(event.id);
        // Whoever led on that day is the one who decided.
        const election = state.log.findLast(({ kind, id }) => kind === 'election' && id < event.id);
        expect(election!.people[0]).toBe(leader!.id);
      }
    }
  });
});

/** A town that stands on the day of the landing, as on the normal page. */
function finished(index: number): ColonyState {
  const planet =
    index % 2 === 0
      ? PRESETS[(index / 2) % PRESETS.length]!
      : generatePlanet(1000 + (index - 1) / 2);
  return livingUntil(foundColony(createExperiment(planet, 1 + Math.floor(index / 2))), 504).state;
}

/** All decisions against somebody. */
const disputesOf = (state: ColonyState): ColonyEvent[] =>
  state.log.filter(({ kind, people }) => kind === 'decision' && people.length === 2);

describe('a finished town', () => {
  const towns = Array.from({ length: 24 }, (_, index) => finished(index));

  it('has somebody who disagrees in most places, and can stay quiet', () => {
    const loud = towns.filter((state) => disputesOf(state).length > 0).length;
    expect(loud / towns.length).toBeGreaterThanOrEqual(0.7);
    expect(loud).toBeLessThan(towns.length);
  });

  it('never hears the same reason twice, and asks for more than houses', () => {
    const asked = new Set<string>();
    for (const state of towns) {
      const disputes = disputesOf(state);
      for (const { text, people } of disputes) {
        expect(text).toContain(`against ${state.people[people[1]!]!.name}, who asked for`);
        expect(text).not.toMatch(/undefined|NaN| {2}/);
        asked.add(/asked for (.*?)\. /.exec(text)![1]!.replace(/\d+/, ''));
      }
      const reasons = disputes.map(({ causes }) => (causes[0] as { event: number }).event);
      expect(new Set(reasons).size).toBe(reasons.length);
    }
    expect(asked.size).toBeGreaterThanOrEqual(3);
  });
});

describe('what comes of a wish', () => {
  /** A dispute of today about something, between whoever leads and a stranger. */
  function disputeAbout(matter: Partial<Matter>): ReturnType<typeof firstDays> & {
    opponent: Person;
    matter: Matter;
  } {
    const days = firstDays();
    const { state, leader } = days;
    const opponent = strangerTo(state, leader);
    const text = 'A test decides.';
    const causes = [{ fact: 'A test.' }];
    const event = record(state, { kind: 'decision', weight: 0, text, causes });
    const full: Matter = {
      ...{ event, day: state.clock.day, leader: leader.id, opponent: opponent.id },
      ...{ wanted: 'house', until: null, ready: state.clock.day, sleeper: null, broken: null },
      ...matter,
    };
    state.society.council.matters = [full];
    state.projects = [];
    state.clock.day += 10;
    return { ...days, opponent, matter: full };
  }
  const shortage = (state: ColonyState): number =>
    record(state, {
      kind: 'shortage',
      shortage: 'housing',
      weight: 2,
      text: 'There are not enough homes.',
      causes: [{ fact: 'A test.' }],
    });

  // Few wishes for a house come true in two years, so that it takes many towns to see some.
  const WORLDS = ['mars', 'venus', 'titan', ...Array.from({ length: 57 }, (_, k) => 1000 + k)];

  it('is a house only on the day on which that person moves in', () => {
    let moved = 0;
    for (const world of WORLDS) {
      const { state } = livingUntil(town(world), 720);
      for (const { day, text, causes } of state.log) {
        const told =
          / asked for a house .* ago\. Now (?:(?:his|her) \w+ )?(.*) moves into House/.exec(text);
        if (!told) continue;
        moved += 1;
        const matter = state.log[causes.map((one) => ('event' in one ? one.event : 0)).at(-1)!]!;
        const opponent = state.people[matter.people[1]!]!;
        const person = /^s?he$/.test(told[1]!)
          ? opponent
          : state.people.find(({ name }) => name === told[1])!;
        const home = person.homes.findLast((one) => one.day <= day)!;
        expect(home.house).not.toBeNull();
        expect(text).toContain(structureName(state.structures[home.house!]!));
        // They slept somewhere else when they, or somebody close, asked for it.
        expect(home.day).toBeGreaterThan(matter.day);
      }
      expect(state.log.some(({ text }) => text.includes('has the house that'))).toBe(false);
    }
    expect(moved).toBeGreaterThan(3);
  });

  it('is no wish come true in a house that is too full, or that a parent moved into as well', () => {
    const { context, state, opponent, matter } = disputeAbout({});
    const house = addStructure(context, 'house');
    const other = addStructure(context, 'house');
    const { day } = state.clock;
    matter.sleeper = { person: opponent.id, house: other.id };
    for (const person of state.people) person.homes = [{ day: 0, house: null }];
    const moveIn = (person: Person): unknown => person.homes.push({ day, house: house.id });
    moveIn(opponent);
    expect(bedFound(state, matter)?.house).toBe(house);

    const others = living(state).filter((one) => one !== opponent);
    opponent.parents = [others[0]!.id];
    moveIn(others[0]!);
    expect(bedFound(state, matter)).toBeNull();

    opponent.parents = null;
    expect(bedFound(state, matter)?.house).toBe(house);
    // From the ship as well: whoever shares a house with that many has not got one.
    matter.sleeper = { person: opponent.id, house: null };
    for (const one of others.slice(1, 9)) moveIn(one);
    expect(bedFound(state, matter)).toBeNull();
  });

  it('waits while others move into the house that was built', () => {
    const { context, state, opponent, matter } = disputeAbout({});
    matter.sleeper = { person: opponent.id, house: null };
    opponent.homes = [{ day: 0, house: null }];
    const house = addStructure(context, 'house');
    const { day } = state.clock;
    house.builtDay = day;
    const built = { kind: 'built', weight: 0, text: 'It stands.', causes: [{ fact: '' }] } as const;
    record(state, { ...built, causes: [...built.causes], structures: [house.id] });
    // The homes run short in the same step, and nobody is blamed for a house that stands.
    shortage(state);
    seatSystem.step(context);
    expect(matter.until).toBeNull();
    expect(state.society.council.marks).toEqual([]);
    opponent.homes.push({ day, house: house.id });
    seatSystem.step(context);
    expect(matter.until).toBe(day);
    expect(state.log.at(-1)!.text).toContain(`${opponent.name} asked for a house`);
  });

  it('is no mistake before the building could have stood', () => {
    for (const ready of [null, 1_000, 0]) {
      const { context, state } = disputeAbout({ ready });
      shortage(state);
      seatSystem.step(context);
      expect(state.society.council.marks.length > 0).toBe(ready === 0);
    }
  });

  it('names a rule as what it is', () => {
    const { context, state, opponent, leader } = disputeAbout({ wanted: 'never-alone' });
    const dead = living(state).find(
      (one) => one !== opponent && one !== leader && worksOutside(state, one),
    )!;
    recordDeaths(context, [dead], 'accident', [{ fact: 'A test.' }], 'in an accident at work');
    seatSystem.step(context);
    expect(state.log.at(-1)!.text).toBe(
      `When ${dead.name} died, people remembered that ${opponent.name} had asked for a rule against it, and that ${leader.name} had decided against it.`,
    );
  });
});

describe('a dispute in the family', () => {
  it('says what the one who disagrees is to the leader', () => {
    const { state, leader } = firstDays();
    const words = new Set(['partner', 'son', 'daughter', 'mother', 'father', 'sister', 'brother']);
    for (const other of living(state)) {
      if (other === leader) continue;
      const word = wordFor(leader, other);
      expect(kinship(leader, other)).toBe(
        words.has(word)
          ? ` ${other.female ? 'She' : 'He'} is ${leader.female ? 'her' : 'his'} own ${word}.`
          : '',
      );
    }
  });
});
