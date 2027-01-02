import { describe, expect, it } from 'vitest';
import { runColonyUntil } from '../../src/core/colony/engine.ts';
import { ALL_KNOWN_BY_DAY, placesUntil } from '../../src/core/colony/three.ts';
import { disputeOf, turnsUntil } from '../../src/core/colony/turns.ts';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { generatePlanet } from '../../src/core/planet/generate.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import type { Planet } from '../../src/core/planet/parameters.ts';

const LAST = 12 * 365;
const TOWNS: readonly (readonly [Planet, number, 'finished' | 'gradual'])[] = [
  [findPreset('maren'), 3, 'gradual'],
  [findPreset('mars'), 6, 'finished'],
  [findPreset('titan'), 7, 'gradual'],
  [generatePlanet(31), 8, 'finished'],
  [generatePlanet(32), 9, 'gradual'],
];

function live([planet, seed, founding]: (typeof TOWNS)[number], day: number): ColonyState {
  return runColonyUntil({ ...createExperiment(planet, seed, {}, 100), founding }, day).state;
}

const lives = TOWNS.map((town) => ({ town, state: live(town, LAST) }));
const peopleOn = (state: ColonyState, day: number) =>
  placesUntil(state, day).filter(({ until }) => until === null);

describe('what happened to people', () => {
  it('reads every dispute that the log tells of', () => {
    let read = 0;
    for (const { state } of lives)
      for (const event of state.log) {
        if (event.kind !== 'decision' || event.people.length !== 2) continue;
        const dispute = disputeOf(event);
        expect(dispute, event.text).not.toBeNull();
        const { leader, opponent, asked, instead, why } = dispute!;
        expect(event.text).toContain(
          `${state.people[leader]!.name} decides for ${instead}, against`,
        );
        expect(event.text).toContain(`${state.people[opponent]!.name}, who asked for ${asked}.`);
        expect(event.text.endsWith(why)).toBe(true);
        read += 1;
      }
    expect(read).toBeGreaterThan(20);
  });

  it('tells a greenhouse from a house', () => {
    const wishes = lives.flatMap(({ state }) =>
      state.log.filter((event) => disputeOf(event)?.asked === 'a house'),
    );
    expect(wishes.length).toBeGreaterThan(0);
    for (const event of wishes) {
      expect(disputeOf(event)!.kind).toBe('house');
      const asksFor = (words: string) =>
        disputeOf({
          ...event,
          text: event.text.replace('asked for a house.', `asked for ${words}.`),
        })!;
      expect(asksFor('a greenhouse').kind).toBe('greenhouse');
      expect(asksFor('an electronics works').kind).toBe('electronics-works');
      expect(asksFor('a rule that every house gets a second door').kind).toBeNull();
    }
  });

  it('names whoever was right, and whoever had decided against them', () => {
    for (const { state } of lives) {
      const told = state.log.filter(({ text }) => text.includes(' people remembered that '));
      const right = turnsUntil(state, LAST).filter(({ kind }) => kind === 'was-right');
      expect(right.map(({ event }) => event)).toEqual(told.map(({ id }) => id));
    }
  });
});

describe('three people whom one meets again', () => {
  it('are three who live there, from the first months on', () => {
    for (const { state } of lives)
      for (let day = ALL_KNOWN_BY_DAY; day <= (state.outcome?.day ?? LAST + 1) - 1; day += 170) {
        const people = peopleOn(state, day).map(({ person }) => person);
        expect(new Set(people).size).toBe(3);
        for (const id of people) {
          const { arrivedDay, end } = state.people[id]!;
          expect(arrivedDay).toBeLessThanOrEqual(day);
          expect(end === null || end.day > day).toBe(true);
        }
      }
  });

  it('are found without knowing what comes after', () => {
    for (const { town, state } of lives)
      for (const day of [170, 1010, 2500]) {
        const then = live(town, day);
        expect(placesUntil(state, then.clock.day)).toEqual(placesUntil(then, then.clock.day));
      }
  });

  it('stay, and somebody else comes only for one of them', () => {
    for (const { state } of lives) {
      const places = placesUntil(state, LAST);
      expect(new Set(places.map(({ person }) => person)).size).toBe(places.length);
      for (const { after, since } of places) {
        if (after === null) continue;
        const before = places.find(({ person }) => person === after)!;
        expect(before.until).not.toBeNull();
        expect(before.until!).toBeLessThanOrEqual(since);
      }
      // Whoever led the town for years is not lost among the others.
      expect(places.length).toBeLessThan(16);
    }
  });
});
