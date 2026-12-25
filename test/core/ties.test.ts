/** Friends, grief, and quarrels: whom a death falls on, who is left alone, and who goes along. */

import { describe, expect, it } from 'vitest';
import { living, recordDeaths } from '../../src/core/colony/colony.ts';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import { griefOf, tiesSystem, whoGoes } from '../../src/core/colony/systems/ties.ts';
import { isAlone, tiesOf } from '../../src/core/colony/ties.ts';
import type { ColonyContext, Person } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

/** A crew in which nobody knows anybody, until a test says so. */
function strangers(crew = 8): { context: ColonyContext; people: Person[] } {
  const context = foundColony(createExperiment(findPreset('mars'), 1, { crew }));
  context.state.clock.day = 1000;
  return { context, people: [...context.state.people] };
}

function marry(a: Person, b: Person): void {
  a.partner = b.id;
  b.partner = a.id;
  a.partners.push({ id: b.id, from: 500, until: null, end: null });
  b.partners.push({ id: a.id, from: 500, until: null, end: null });
}

function befriend(context: ColonyContext, a: Person, b: Person, strength = 0.5): void {
  const { friendships } = context.state.ties;
  a.friends.push(friendships.length);
  b.friends.push(friendships.length);
  friendships.push({ a: a.id, b: b.id, ground: 'work', strength, from: 600, until: null });
}

function die(context: ColonyContext, ...people: Person[]): void {
  recordDeaths(context, people, 'cancer', [{ fact: 'A test.' }], 'in a test');
  tiesSystem.step(context);
}

describe('grief', () => {
  it('falls on those who were close, and only its rest on everybody', () => {
    const { context, people } = strangers();
    const [dead, partner, friend, other] = people as [Person, Person, Person, Person];
    marry(dead, partner);
    befriend(context, dead, friend);
    die(context, dead);
    const { state } = context;
    const grief = (person: Person): number => griefOf(state, person, living(state).length);
    expect(grief(partner)).toBeGreaterThan(grief(friend));
    expect(grief(friend)).toBeGreaterThan(grief(other));
    expect(partner.misses).toBe(dead.id);
    expect(other.misses).toBeNull();
    // Ties move the grief and do not add to it: one death weighs 2.2 for all together.
    const sum = living(state).reduce((all, person) => all + person.grief, state.ties.common);
    expect(sum).toBeCloseTo(2.2, 6);
  });

  it('fades', () => {
    const { context, people } = strangers();
    const [dead, partner] = people as [Person, Person];
    marry(dead, partner);
    die(context, dead);
    const first = partner.grief;
    for (let step = 0; step < 146; step += 1) {
      context.state.clock.day += 10;
      tiesSystem.step(context);
    }
    expect(partner.grief).toBeLessThan(first * 0.05);
  });
});

describe('whoever is left alone', () => {
  it('is named in the log on the day of the loss', () => {
    const { context, people } = strangers();
    const [dead, partner, friend, other] = people as [Person, Person, Person, Person];
    marry(dead, partner);
    befriend(context, dead, friend);
    befriend(context, friend, other);
    die(context, dead);
    const { state } = context;
    expect(isAlone(state, partner)).toBe(true);
    expect(isAlone(state, friend)).toBe(false);
    const said = state.log.filter((event) => event.kind === 'tie');
    expect(said.map(({ text }) => text)).toEqual([
      `Since ${partner.female ? 'her' : 'his'} partner ${dead.name} died, ${partner.name}, ${Math.floor((1000 - partner.bornDay) / 365)}, has nobody here.`,
    ]);
    expect(said[0]!.causes).toEqual([{ event: dead.end!.event }]);
    expect(partner.alone).toEqual([{ since: 1000, until: null }]);
  });
});

describe('a ship home', () => {
  it('takes along those whose friends go, and leaves those whose friends stay', () => {
    const { context, people } = strangers();
    const [leader, follower, stays, content] = people as [Person, Person, Person, Person];
    for (const person of people) person.morale = 0.7;
    leader.morale = 0.2;
    follower.morale = 0.42;
    stays.morale = 0.31;
    befriend(context, leader, follower, 1);
    befriend(context, stays, content, 1);
    const goers = (): number[] =>
      whoGoes(
        context,
        people.map((person) => [person]),
      ).map(([person]) => person!.id);
    expect(goers()).toEqual([leader.id, follower.id]);
    // Without the friend, there is nothing that holds them.
    context.state.ties.friendships.length = 1;
    stays.friends.length = 0;
    expect(goers()).toEqual([leader.id, follower.id, stays.id]);
  });
});

describe('the ties of a whole run', () => {
  const runs = [
    runColony(createExperiment(findPreset('mars'), 3, {}, 45)),
    runColony(createExperiment(generatePlanet(9), 4, { crew: 40, cargoTonnes: 440 })),
  ];

  it('hold in both directions, on every day of the past', () => {
    for (const { state } of runs)
      for (const day of [10, 4000, 9000, 14_000]) {
        for (const person of state.people) {
          const ties = tiesOf(state, person.id, day);
          const here = person.arrivedDay <= day && (!person.end || person.end.day > day);
          if (!here) expect(ties).toEqual([]);
          expect(new Set(ties.map((tie) => tie.person)).size).toBe(ties.length);
          for (const tie of ties) {
            expect(tie.person).not.toBe(person.id);
            expect(tie.since).toBeLessThanOrEqual(day);
            const back = tiesOf(state, tie.person, day).find((one) => one.person === person.id);
            expect(back?.speaking).toBe(tie.speaking);
          }
        }
      }
  });

  it('give everybody a handful of friends, not a crowd', () => {
    for (const { state } of runs) {
      const counts = living(state).map(
        ({ id }) => tiesOf(state, id).filter(({ relation }) => relation === 'friend').length,
      );
      if (counts.length === 0) continue;
      expect(Math.max(...counts)).toBeLessThanOrEqual(8);
      const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
      expect(mean).toBeGreaterThan(1);
      expect(mean).toBeLessThan(5);
    }
  });

  it('name two people and a death for every quarrel', () => {
    let seen = 0;
    for (const { state } of runs)
      for (const { a, b, since, event, over } of state.ties.quarrels) {
        const entry = state.log[event]!;
        expect(entry.text).toContain(state.people[a]!.name);
        expect(entry.text).toContain(state.people[b]!.name);
        expect(state.people[over]!.end!.day).toBe(since);
        for (const id of [a, b]) {
          const { end } = state.people[id]!;
          expect(end === null || end.day > since).toBe(true);
        }
        seen += 1;
      }
    expect(seen).toBeGreaterThan(5);
  });

  it('give the first who goes home a name', () => {
    const goers = runs.flatMap(({ state }) =>
      state.log.filter(({ kind, text }) => kind === 'departure' && / goes home/.test(text)),
    );
    expect(goers.length).toBeGreaterThan(0);
    const reasons = goers.filter(({ text }) =>
      / after (?:(?:his|her) \w+ )?.+ (?:died|left)/.test(text),
    );
    expect(reasons.length).toBeGreaterThan(0);
  });
});
