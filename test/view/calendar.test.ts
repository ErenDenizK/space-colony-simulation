/**
 * A colony that lives on by the calendar gets a later state every few hours, while somebody may be
 * looking. Nothing may show when that happened.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { foundShared, SharedLife, TRIAL } from '../../src/core/shared.ts';
import { atOnce, Reading, type Grounds, type Place } from '../../src/view/reading.ts';
import { Living, placeOn } from './living.ts';

/** Days of the colony that pass in a second of the small window. */
const DAYS_PER_SECOND = TRIAL.daysPerDay! / 86_400;
/** Days in a step. */
const STEP = 10;
/** A school is built on the third of these steps. */
const FIRST = 390;

const life = new SharedLife(TRIAL);
let place: Place;
let states: ColonyState[];
beforeAll(() => {
  place = placeOn(foundShared(TRIAL).experiment.planet);
  // The colony itself goes on in the same state, so each one is kept as it was.
  states = Array.from({ length: 4 }, (_, i) =>
    structuredClone(life.on(FIRST + (i - 1) * STEP).state),
  );
}, 120_000);

describe('a step of the calendar', () => {
  it('lets a new building rise in the time that it takes in the film', () => {
    const living = new Living(place, states[2]!, FIRST + 2 * STEP - 0.01, DAYS_PER_SECOND);
    living.watch(1);
    const known = new Set(states[2]!.structures.map(({ id }) => id));
    const added = states[3]!.structures.filter(({ id }) => !known.has(id));
    expect(added.length).toBeGreaterThan(0);
    living.day = FIRST + 2 * STEP + 0.001;
    living.grow(states[3]!);
    const { placements } = living.colony.plan;
    const row = placements.findIndex(({ structure }) => structure === added[0]!.id);
    const heights: number[] = [];
    living.watch(20, () => heights.push(living.told.growth[row]!));
    expect(heights[0]).toBeLessThan(0.05);
    expect(heights.at(-1)).toBe(1);
    // It is no fast cut either: whoever looks at the window can see it happen.
    expect(heights.filter((height) => height < 1).length).toBeGreaterThan(30);
  }, 60_000);

  it('lays the town out as somebody finds it who comes later', () => {
    const grounds: Grounds = { lift: () => 0, floor: () => 0 };
    const read = (state: ColonyState, earlier?: Reading): Reading =>
      atOnce(
        Reading.of(
          place,
          state,
          true,
          grounds,
          earlier && { reading: earlier, isThere: () => false },
        ),
      );
    const before = read(states[1]!);
    // Nothing is built in the first step, so nothing has to be worked out again.
    expect(read(states[2]!, before).layout).toBe(before.layout);
    const later = read(states[3]!, before);
    const fresh = read(states[3]!);
    expect(later.layout).not.toBe(before.layout);
    expect(later.plan.placements).toEqual(fresh.plan.placements);
    expect(later.names).toEqual(fresh.names);
  }, 60_000);
});
