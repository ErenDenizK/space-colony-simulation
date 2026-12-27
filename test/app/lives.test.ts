import { describe, expect, it } from 'vitest';
import { known } from '../../src/app/known.ts';
import { findLives, lifeOf, whatRemains } from '../../src/app/lives.ts';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { SharedLife, FOUNDING_TRIAL } from '../../src/core/shared.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';

const runs = PRESETS.map((planet) => runColony(createExperiment(planet, 3)).state);

describe('lives worth following', () => {
  it('are found in every colony, each of them another person with something rare', () => {
    for (const state of runs) {
      const lives = findLives(state);
      expect(lives.length).toBeGreaterThan(0);
      expect(new Set(lives.map(({ person }) => person)).size).toBe(lives.length);
      for (const { hook } of lives) expect(hook).not.toBe('');
      // Whom the visitor met on the first evening can always be followed.
      expect(lives.map(({ person }) => person)).toContain(known(state)!.id);
    }
  });

  it('tell only what happened while the person was there, in order', () => {
    for (const state of runs)
      for (const { person, from, until, moments } of findLives(state)) {
        const days = moments.map(({ day }) => day);
        expect(days).toEqual([...days].sort((a, b) => a - b));
        expect(days[0]).toBeGreaterThanOrEqual(from);
        expect(days.at(-1)).toBeLessThanOrEqual(until);
        expect(until).toBe(state.people[person]!.end?.day ?? state.outcome?.day);
      }
  });

  it('can be told of anyone, from the first day to the last', () => {
    const [state] = runs;
    for (const person of state!.people.slice(0, 80)) {
      const { moments } = lifeOf(state!, person);
      expect(moments.length).toBeGreaterThan(person.end ? 1 : 0);
      expect(moments[0]!.text).toMatch(/steps off|is born|first child/);
      expect(whatRemains(state!, person)).toMatch(/\.$/);
    }
  });

  it('tell of a silence between two people', () => {
    let told = 0;
    for (const state of runs)
      for (const { a, b } of state.ties.quarrels.slice(0, 20))
        for (const [id, other] of [
          [a, b],
          [b, a],
        ] as const) {
          const { moments } = lifeOf(state, state.people[id]!);
          const name = state.people[other]!.name.split(' ')[0]!;
          const line = moments.find(
            ({ text }) => text.includes('no longer speaks to') && text.includes(name),
          );
          if (line) told += 1;
        }
    expect(told).toBeGreaterThan(5);
  });

  it('tell what somebody built, and when they left the ship', () => {
    const { state } = new SharedLife({ ...FOUNDING_TRIAL, party: 'crew' }).on(1500);
    const founders = state.people.filter(({ bornHere, end }) => !bornHere && !end);
    const told = founders.map((person) => lifeOf(state, person).moments);
    const count = (words: RegExp): number =>
      told.filter((moments) => moments.some(({ text }) => words.test(text))).length;
    expect(count(/moves from the ship into House \d+\./)).toBe(founders.length);
    expect(count(/has led the work\./)).toBeGreaterThan(9);
    expect(count(/are a couple now\./)).toBeGreaterThan(20);
    for (const moments of told)
      for (const { text, day } of moments)
        if (/has led the work/.test(text))
          expect(state.structures.some(({ doneDay }) => Math.abs(doneDay - day) < 1)).toBe(true);
  });
});
