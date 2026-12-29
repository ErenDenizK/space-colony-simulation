/** Whoever stands in a circle outside has left no lamp burning at home. */

import { expect, it } from 'vitest';
import { runColony } from '../../src/core/colony/engine.ts';
import { createExperiment } from '../../src/core/experiment.ts';
import { PRESETS } from '../../src/core/planet/presets.ts';
import { stonesOf } from '../../src/core/colony/stones.ts';
import { ErrandRecord } from '../../src/view/errands.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import { awakeAtHome } from '../../src/view/windows.ts';
import { Living, placeOn } from './living.ts';

it('burns behind the window of somebody only while they are at home', () => {
  const planet = PRESETS[0]!;
  const { state } = runColony(createExperiment(planet, 2, {}, 45));
  const living = new Living(placeOn(planet), state, 9000, 1 / 2000);
  living.skipTo(0.77);

  // Whoever comes to see somebody lights a lamp there that is free. See `visits.test.ts`.
  const record = new ErrandRecord(state, stonesOf(state));
  const visited = (): Set<number> =>
    new Set(
      record
        .on(living.day, living.clock)
        .errands.flatMap(({ kind, to }) =>
          kind === 'visit' && 'structure' in to ? [to.structure] : [],
        ),
    );

  /** The lamp of everybody who has one for themselves, and whether they would be awake at home. */
  const lampsOf = (people: readonly number[]): { person: number; light: number; up: boolean }[] => {
    const stays = living.colony
      .heard(0)
      .stays.filter(({ from, to }) => from <= living.day && living.day < to);
    const withGuests = visited();
    return people.flatMap((person) => {
      const own = stays.find((stay) => stay.person === person);
      if (!own) return [];
      const { house, slot } = own;
      if (withGuests.has(house)) return [];
      if (stays.some((one) => one !== own && one.house === house && one.slot === slot)) return [];
      const row = living.colony.rowOf(house)!;
      const light = living.told.lights[row * MAX_LAMPS + slot]!;
      return [{ person, light, up: awakeAtHome(own, living.clock) }];
    });
  };
  const inCircles = (): number[] =>
    living.people.filter(({ errand }) => errand?.kind === 'together').map(({ person }) => person);

  // Already in the first picture, before any time has passed.
  living.watch(1);
  const met = inCircles();
  expect(met.length).toBeGreaterThanOrEqual(3);
  const first = lampsOf(met);
  expect(first.some(({ up }) => up)).toBe(true);
  for (const { person, light } of first) expect(light, `${person} is outside`).toBe(0);
  living.watch(60);
  for (const { person, light } of lampsOf(inCircles())) expect(light, `${person}`).toBe(0);

  // Later that evening they are home again, and light their lamps.
  living.skipTo(0.94);
  living.watch(300);
  expect(inCircles()).toEqual([]);
  const later = lampsOf(met).filter(({ up }) => up);
  expect(later.length).toBeGreaterThan(0);
  for (const { person, light } of later) expect(light, `${person} is at home`).toBeGreaterThan(0);
}, 60_000);
