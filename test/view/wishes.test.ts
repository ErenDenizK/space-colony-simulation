import { describe, expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { DAYS_PER_YEAR } from '../../src/core/colony/types.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { derivePlanet } from '../../src/core/planet/physics.ts';
import { findPreset } from '../../src/core/planet/presets.ts';
import { homesOf } from '../../src/view/homes.ts';
import { HOUSES } from '../../src/view/objects/homes.ts';
import {
  freeBedsBefore,
  householdsBefore,
  LONG,
  wishesOf,
  type Wish,
} from '../../src/view/wishes.ts';

const planet = findPreset('mars');
const { state } = runColony(createExperiment(planet, 3, {}, 60));
const houses = state.structures.filter(({ kind }) => kind === 'house');

describe('what a town wishes a new home to be', () => {
  it('counts everybody who is here in one household', () => {
    for (const year of [1, 10, 25, 50]) {
      const day = year * DAYS_PER_YEAR;
      const here = state.people.filter(
        ({ arrivedDay, end }) => arrivedDay < day && !(end && end.day < day),
      );
      const counted = householdsBefore(day, state).reduce((sum, count) => sum + count, 0);
      expect(counted, `year ${year}`).toBe(here.length);
    }
  });

  it('follows the households of the town', () => {
    const wishOn = wishesOf(state);
    const wishes = houses.map(({ builtDay }) => wishOn(builtDay));
    const share = (outline: number): number =>
      wishes.filter((wish) => wish.outline === outline).length / wishes.length;
    const people = householdsBefore(houses.at(-1)!.builtDay, state);
    const all = people.reduce((sum, count) => sum + count, 0);
    expect(Math.abs(share(LONG) - people[LONG] / all)).toBeLessThan(0.15);
    wishes
      .slice(1)
      .forEach((wish, i) => expect(wish.outline, `home ${i + 1}`).not.toBe(wishes[i]!.outline));
  });

  it('is a low home only while beds are short', () => {
    const wishOn = wishesOf(state);
    const lows = houses.filter(({ builtDay }) => wishOn(builtDay).low);
    expect(lows.length).toBeGreaterThan(0);
    expect(lows.length).toBeLessThan(houses.length / 2);
    for (const { builtDay } of lows) expect(freeBedsBefore(builtDay, state)).toBeLessThanOrEqual(5);
  });

  it('does not know what comes after', () => {
    const cut = 20 * DAYS_PER_YEAR;
    const early = runColony(createExperiment(planet, 3, {}, 30)).state;
    const [then, now] = [wishesOf(early), wishesOf(state)];
    const known = (wishOn: (day: number) => Wish): Wish[] =>
      houses.filter(({ builtDay }) => builtDay < cut).map(({ builtDay }) => wishOn(builtDay));
    expect(known(then)).toEqual(known(now));
  });

  it('gives a town on Mars more than two outlines', () => {
    const versions = homesOf(state, derivePlanet(planet.parameters));
    const coils = houses
      .filter(({ builtDay }) => builtDay < 25 * DAYS_PER_YEAR)
      .map(({ id }) => HOUSES[versions.get(id)!]!)
      .filter((name) => name.includes('home-coil'));
    const most = Math.max(
      ...[...new Set(coils)].map((name) => coils.filter((other) => other === name).length),
    );
    expect(new Set(coils).size).toBeGreaterThanOrEqual(4);
    expect(most / coils.length).toBeLessThan(0.5);
  });
});
