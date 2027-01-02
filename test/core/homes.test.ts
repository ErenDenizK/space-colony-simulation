/** Who lives where: a home stays in a family, and people move only for a reason. */

import { describe, expect, it } from 'vitest';
import {
  addStructure,
  currentHome,
  endLife,
  setStatus,
  structuresOf,
} from '../../src/core/colony/colony.ts';
import { foundColony, runColony } from '../../src/core/colony/engine.ts';
import { assignHomes } from '../../src/core/colony/systems/homes.ts';
import { addPerson } from '../../src/core/colony/systems/population.ts';
import type { ColonyContext, Person, Structure } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { findPreset } from '../../src/core/planet/presets.ts';

/** Six people and four houses, all of them empty but for what a test puts there. */
function village(): { context: ColonyContext; people: Person[]; houses: Structure[] } {
  const context = foundColony(createExperiment(findPreset('mars'), 1, { crew: 6 }));
  for (let i = 0; i < 4; i += 1) addStructure(context, 'house');
  const houses = structuresOf(context.state, 'house').slice(-4);
  return { context, people: [...context.state.people], houses };
}

function live(person: Person, house: Structure): void {
  person.homes.push({ day: 0, house: house.id });
}

function childOf(context: ColonyContext, mother: Person, father: Person, ageYears: number) {
  const child = addPerson(context, {
    ageYears,
    bornHere: true,
    parents: [mother, father],
    occupation: 'grower',
    skill: 0.5,
  });
  mother.children.push(child.id);
  father.children.push(child.id);
  return child;
}

describe('a home', () => {
  it('is not left for a breakdown that is soon mended', () => {
    const { context, people, houses } = village();
    for (const person of people) live(person, houses[0]!);
    setStatus(context.state, houses[0]!, 'broken');
    context.state.clock.day += 30;
    assignHomes(context);
    expect(currentHome(people[0]!)).toBe(houses[0]!.id);
    expect(people[0]!.claim).toBeNull();
  });

  it('is gone back to after a long repair', () => {
    const { context, people, houses } = village();
    for (const person of people.slice(0, 3)) live(person, houses[0]!);
    for (const person of people.slice(3)) live(person, houses[1]!);
    setStatus(context.state, houses[0]!, 'broken');
    context.state.clock.day += 100;
    assignHomes(context);
    for (const person of people.slice(0, 3)) {
      expect(currentHome(person)).not.toBe(houses[0]!.id);
      expect(currentHome(person)).not.toBeNull();
      expect(person.claim).toBe(houses[0]!.id);
    }
    setStatus(context.state, houses[0]!, 'working');
    assignHomes(context);
    for (const person of people.slice(0, 3)) {
      expect(currentHome(person)).toBe(houses[0]!.id);
      expect(person.claim).toBeNull();
    }
  });

  it('passes to a grown child who has none', () => {
    const { context, people, houses } = village();
    const [mother, father, first, second] = people;
    const child = childOf(context, mother!, father!, 25);
    live(mother!, houses[0]!);
    for (const person of [first!, second!, child]) live(person, houses[1]!);
    endLife(context, father!, 'died', 'illness', 0);
    context.state.clock.day += 10;
    endLife(context, mother!, 'died', 'old age', 0);
    assignHomes(context);
    expect(currentHome(child)).toBe(houses[0]!.id);
    expect(currentHome(first!)).toBe(houses[1]!.id);
  });

  it('is free when nobody is left to take it on', () => {
    const { context, people, houses } = village();
    live(people[0]!, houses[0]!);
    for (const person of people.slice(1)) live(person, houses[1]!);
    endLife(context, people[0]!, 'died', 'old age', 0);
    assignHomes(context);
    for (const person of people.slice(1)) expect(currentHome(person)).not.toBe(houses[0]!.id);
  });

  it('is left by a grown child when another stands empty', () => {
    const { context, people, houses } = village();
    const [mother, father] = people;
    const child = childOf(context, mother!, father!, 22);
    for (const person of [mother!, father!, child]) live(person, houses[0]!);
    assignHomes(context);
    expect(currentHome(child)).not.toBe(houses[0]!.id);
    expect(currentHome(mother!)).toBe(houses[0]!.id);
  });

  it('changes rarely in a colony that holds', () => {
    const { state } = runColony(createExperiment(findPreset('starless'), 5, { party: 'crew' }, 60));
    expect(state.outcome!.kind).toBe('alive');
    let moves = 0;
    let years = 0;
    for (const person of state.people) {
      years += ((person.end?.day ?? state.clock.day) - person.arrivedDay) / 365;
      moves += person.homes.filter((home, i) => i > 0 && home.house !== null).length;
    }
    // Less than one move in fourteen years of a life. It was one in six.
    expect(moves / years).toBeLessThan(0.07);
  });
});
