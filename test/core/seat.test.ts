import { describe, expect, it } from 'vitest';
import { record } from '../../src/core/colony/colony.ts';
import { foundColony, livingUntil, stepColony } from '../../src/core/colony/engine.ts';
import { candidates, grownUps, regardFor, voicesFor } from '../../src/core/colony/seat.ts';
import { seatSystem } from '../../src/core/colony/systems/seat.ts';
import { tiesOf } from '../../src/core/colony/ties.ts';
import { undoingOf } from '../../src/core/colony/undo.ts';
import type {
  ColonyContext,
  ColonyEvent,
  ColonyState,
  Person,
} from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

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
