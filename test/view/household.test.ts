import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { living } from '../../src/core/colony/colony.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { companyOf, lifeAtHome, placeFor, skinOf } from '../../src/view/household.ts';
import type { Stand } from '../../src/view/objects/manifest.ts';
import {
  type Build,
  DYE_STEP,
  DYES,
  figureOf,
  type Pose,
  RESIDENTS,
  unlike,
} from '../../src/view/objects/people.ts';

describe('life at home', () => {
  const { state } = runColony(createExperiment(PRESETS[0]!, 924, {}, 30));
  const sample = state.history.at(-1)!;

  it('follows the stores and the power of the colony', () => {
    const plenty = { ...sample, foodDays: 200, powerGeneration: 100, powerDemand: 100 };
    expect(lifeAtHome(plenty, true)).toEqual({ fortune: 'well', cold: false });
    expect(lifeAtHome({ ...plenty, foodDays: 2 }, true).fortune).toBe('empty');
    expect(lifeAtHome({ ...plenty, powerGeneration: 40 }, true)).toEqual({
      fortune: 'short',
      cold: true,
    });
    expect(lifeAtHome(plenty, false).fortune).toBe('empty');
  });

  it('puts the partner first, and strangers nowhere', () => {
    const everyone = living(state).map((person) => person.id);
    const married = living(state).find(
      (person) => person.partner !== null && !state.people[person.partner]!.end,
    )!;
    const company = companyOf(state, married, everyone, state.clock.day);
    expect(company[0]).toBe(married.partner);
    const close = new Set([
      married.partner,
      ...married.children,
      ...(married.parents ?? []),
      ...living(state)
        .filter((other) => other.parents?.includes(married.id))
        .map((other) => other.id),
    ]);
    for (const id of company) expect(close.has(id)).toBe(true);
  });

  it('lets children take after their parents', () => {
    const children = state.people.filter(({ parents }) => parents);
    expect(children.length).toBeGreaterThan(0);
    for (const { id, parents } of children) {
      const skins = parents!.map((parent) => skinOf(state.people, parent));
      expect(skinOf(state.people, id)).toBeGreaterThanOrEqual(Math.min(...skins));
      expect(skinOf(state.people, id)).toBeLessThanOrEqual(Math.max(...skins));
    }
  });

  it('gives everyone a place that suits what they do', () => {
    const stands: Stand[] = [
      { at: [0, 0, 2], heading: 0, seated: false, task: 'plant' },
      { at: [0, 0, 1], heading: 0, seated: true },
      { at: [2, 0, 1], heading: 0, seated: true },
      { at: [2, 0, 2], heading: 0, seated: false },
      { at: [1, 0, 0], heading: 0, seated: false, task: 'table' },
    ];
    const place = (build: Build, pose: Pose, seated: boolean, taken: number[] = []): number =>
      placeFor({ build, pose, seated }, stands, taken);
    expect(place('woman', 'watering', false)).toBe(0);
    expect(place('man', 'working', false)).toBe(4);
    expect(place('man', 'talking', false)).toBe(3);
    // Not right behind the one at the plant.
    expect(place('woman', 'book', true, [0])).toBe(2);
    expect(place('woman', 'book', true, [1, 2])).toBe(3);
    expect(place('woman', 'cup', true, [0, 1, 2, 3, 4])).toBe(-1);
    // Behind a blind that is let down, only children stand.
    stands[3]!.low = true;
    stands[0]!.low = true;
    expect(place('child', 'talking', false)).toBe(3);
    expect(place('man', 'cold', false, [4])).toBe(1);
  });
});

describe('figures', () => {
  const shown = (female: boolean, ageYears: number, pose: Pose) =>
    RESIDENTS[figureOf({ key: 7, skin: 3, female, ageYears }, pose).variant]!;

  it('fit the age of a person and what they do', () => {
    expect(shown(true, 34, 'working')).toEqual({ build: 'woman', pose: 'working', seated: false });
    expect(shown(false, 16, 'book')).toEqual({ build: 'man', pose: 'book', seated: true });
    expect(shown(true, 71, 'talking').build).toBe('old woman');
    expect(shown(false, 71, 'working').build).toBe('old man');
    expect(shown(true, 10, 'cup').build).toBe('child');
    expect(shown(false, 4, 'book').build).toBe('small child');
    for (const age of [4, 11, 30, 75]) {
      expect(shown(true, age, 'cold').pose).toBe('cold');
      expect(shown(false, age, 'cup').pose).not.toBe('cold');
    }
    // On a seat, too, a coat matters more than the right age.
    const grown = { key: 7, skin: 3, female: true, ageYears: 34 };
    expect(RESIDENTS[figureOf(grown, 'cold', true).variant]!.pose).toBe('cold');
  });

  it('bring colors that exist, and gray hair only with the years', () => {
    for (let key = 0; key < 400; key += 1) {
      for (const ageYears of [6, 30, 66]) {
        const { dyes } = figureOf({ key, skin: key % 8, female: key % 2 === 0, ageYears }, 'cup');
        const choices = DYES.map((_, i) => Math.floor(dyes / DYE_STEP ** i) % DYE_STEP);
        choices.forEach((choice, i) => expect(choice).toBeLessThan(DYES[i]!.length));
        expect(choices[1]! >= 6).toBe(ageYears > 58);
      }
    }
  });

  it('dresses nobody like somebody else in the room', () => {
    const worn: number[] = [];
    for (let i = 0; i < DYES[2].length; i += 1) worn.push(unlike(3, worn));
    expect(worn[0]).toBe(3);
    expect(new Set(worn).size).toBe(DYES[2].length);
    // Only the top is another one.
    for (const dyes of worn) expect(dyes % DYE_STEP ** 2).toBe(3);
  });
});
