/**
 * A colony that lives on by the calendar gets a later state every few hours, while somebody may be
 * looking. Nothing may show when that happened.
 */

import { beforeAll, describe, expect, it } from 'vitest';
import type { ColonyState } from '../../src/core/colony/types.ts';
import { foundShared, rehearsalOf, SharedLife, TRIAL } from '../../src/core/shared.ts';
import { Reading, type Grounds, type Place } from '../../src/view/reading.ts';
import { atOnce } from '../../src/view/work.ts';
import { packNeglect } from '../../src/view/neglect.ts';
import type { Placement } from '../../src/view/settlement.ts';
import { nameOf, stretchesOf, waysOf } from '../../src/view/ways.ts';
import { Living, placeOn, Watcher, type Told } from './living.ts';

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
  states = Array.from({ length: 11 }, (_, i) =>
    structuredClone(life.on(FIRST + (i - 1) * STEP).state),
  );
}, 120_000);

describe('a step of the calendar', () => {
  it('lets everything go on from where it was, ten times', () => {
    const living = new Living(place, states[0]!, FIRST - 0.02, DAYS_PER_SECOND);
    const watcher = new Watcher(living);
    let [seen, sites] = [0, 0];
    for (const state of states.slice(1)) {
      const day = state.clock.day;
      living.watch((day - living.day) / DAYS_PER_SECOND - 0.5, () => {
        watcher.look();
      });
      const before = new Set(living.people.map(({ figure }) => figure));
      living.day = day + 0.001;
      living.grow(state);
      living.watch(4, () => {
        watcher.look();
      });
      seen += living.people.filter(({ figure }) => before.has(figure)).length;
      // Whoever is outside has to get around a scaffold for as long as it stands.
      for (let i = 0; i < 10 && living.colony.covers.length > 0; i += 1)
        living.watch(1, () => {
          sites += 1;
          watcher.look();
        });
      // Most of a step passes while nobody looks, or this would take a day.
      living.skip(day + STEP - 0.004 - living.day);
      living.watch(0.5);
      watcher.lookAway();
    }
    expect(watcher.jumps).toEqual([]);
    expect(sites).toBeGreaterThan(80);
    // Most people are outside for longer than a few seconds.
    expect(seen).toBeGreaterThan(30);
  }, 120_000);

  // Whoever trusts the test above has to know that it sees what can go wrong.
  it('notices whatever is told wrongly for a single picture', () => {
    const living = new Living(place, states[2]!, FIRST + 2 * STEP - 0.01, DAYS_PER_SECOND);
    living.skipTo(0.35);
    // One picture before the errors, so that it is known what is open and who is outside.
    living.watch(20);
    const { told } = living;
    // Doors that are all shut look the same as those of others, so somebody has to stand in one.
    const isOpen = (): boolean =>
      [...told.acts.values()].some((act) => 'share' in act && act.share > 0.5);
    for (let i = 0; i < 60 && !isOpen(); i += 1) living.watch(1);
    expect(isOpen()).toBe(true);
    const { placements, growth, acts, moving, wear, lights, settling } = told;
    const first = growth.findIndex(
      (share, row) => share === 1 && placements[row]!.kind === 'house',
    );
    const but = <T>(all: readonly T[], change: (one: T) => T): T[] =>
      all.map((one, row) => (row === first ? change(one) : one));
    const walkers = (change: (one: Placement) => Placement): Placement[] =>
      moving.map((one) => (one.kind === 'walker' ? change(one) : one));
    const onNext = new Map([...acts].map(([row, act]) => [row + 1, act]));
    const errors: Record<string, Partial<Told>> = {
      'a thing is gone': { growth: but(growth, () => 0) },
      'a thing has turned': {
        placements: but(placements, (p) => ({ ...p, heading: p.heading + 1 })),
      },
      'a thing floats': { placements: but(placements, (p) => ({ ...p, y: p.y + 0.1 })) },
      'a thing has another design': {
        placements: but(placements, (p) => ({ ...p, variant: p.variant + 1 })),
      },
      'a thing leans': { placements: but(placements, (p) => ({ ...p, roll: 0.1 })) },
      'a thing has another size': { placements: but(placements, (p) => ({ ...p, scale: 0.9 })) },
      'a thing has burned': { wear: but(wear, () => packNeglect({ neglect: 0, wreck: 1 })) },
      'lamps are out': { lights: lights.map((level) => (level > 0.6 ? 0 : 1)) },
      'the ground is as it was': { settling: { ...settling!, pads: [] } },
      'doors of others are open': { acts: onNext },
      'everybody has turned': { moving: walkers((p) => ({ ...p, heading: p.heading + Math.PI })) },
      'everybody floats': { moving: walkers((p) => ({ ...p, y: p.y + 0.5 })) },
      'everybody is somewhere else': { moving: walkers((p) => ({ ...p, x: p.x + 1 })) },
      'a street is missing': { stretches: told.stretches.slice(1) },
      'nobody is outside': { moving: walkers((p) => ({ ...p, kind: 'boulder' })) },
    };
    const unseen = Object.entries(errors).flatMap(([error, wrong]) => {
      const watcher = new Watcher(living);
      watcher.look();
      const right = Object.fromEntries(
        Object.keys(wrong).map((name) => [name, Reflect.get(told, name)]),
      );
      Object.assign(told, wrong);
      watcher.look();
      Object.assign(told, right);
      return watcher.jumps.length > 0 ? [] : [error];
    });
    expect(unseen).toEqual([]);
  }, 120_000);

  it('is quiet once only a little soil still comes, and not while the heap grows', () => {
    const living = new Living(place, states[2]!, FIRST + 2 * STEP - 0.01, DAYS_PER_SECOND);
    living.watch(20);
    const { colony } = living;
    const whole = colony.heap;
    expect(colony.isUnfolding).toBe(false);
    const { heaped } = colony as unknown as {
      heaped: { values: Float64Array; isSettled: boolean };
    };
    const lower = (by: number): void => {
      heaped.values[0] = whole - by;
      heaped.isSettled = false;
      living.watch(0.5);
    };
    lower(0.2);
    expect([colony.isUnfolding, colony.isQuiet]).toEqual([true, false]);
    lower(0.02);
    expect([colony.isUnfolding, colony.isQuiet]).toEqual([true, true]);
    // The picture asks for it once in a second then, so no step may be larger than two centimeters.
    const before = colony.heap;
    living.watch(1);
    expect(colony.heap).toBeGreaterThan(before);
    expect(16 * (colony.heap - before)).toBeLessThan(0.02);
  });

  it('lets streets bend slowly around a new building, until they lie as the town has them', () => {
    const living = new Living(place, states[2]!, FIRST + 2 * STEP - 0.01, DAYS_PER_SECOND);
    living.watch(1);
    living.day = FIRST + 2 * STEP + 0.001;
    living.grow(states[3]!);
    const { placements, paths } = living.colony.plan;
    const wanted = (): Map<string, number> =>
      new Map(
        stretchesOf(waysOf(placements, paths), (row) => living.told.growth[row]!).map((one) => [
          nameOf(one),
          one.load,
        ]),
      );
    const others = (): number => {
      const all = wanted();
      const shown = new Map(living.told.stretches.map((one) => [nameOf(one), one.load]));
      return [...new Set([...all.keys(), ...shown.keys()])].filter(
        (name) => Math.abs((all.get(name) ?? 0) - (shown.get(name) ?? 0)) > 0.02,
      ).length;
    };
    living.watch(30);
    expect(others()).toBeGreaterThan(50);
    living.watch(60);
    expect(others()).toBe(0);
  }, 120_000);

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
  }, 120_000);

  it('lets everything rise that was built while a page slept, and goes on if the next step comes', () => {
    const living = new Living(place, states[0]!, FIRST - 0.02, DAYS_PER_SECOND);
    living.watch(1);
    // Whoever comes back sees the town as they left it, until the page knows what has happened.
    living.skip(3 * STEP - 1.5);
    living.watch(2);
    const today = living.day;
    const known = new Set(
      living.colony.plan.placements.flatMap(({ structure }) => structure ?? []),
    );
    // The page tells of the last step first, and then of this very moment.
    living.day = FIRST + 2 * STEP;
    living.grow(states[3]!);
    const watcher = new Watcher(living);
    const look = (): void => watcher.look();
    living.watch(1, look);
    living.day = today;
    living.watch(1, look);
    const { placements } = living.colony.plan;
    const row = placements.findIndex(
      ({ structure }) => structure !== null && !known.has(structure),
    );
    const height = living.risenAt(row);
    expect(height).toBeGreaterThan(0);
    expect(height).toBeLessThan(0.9);
    living.day = FIRST + 3 * STEP;
    living.grow(states[4]!);
    living.watch(8, look);
    expect(watcher.jumps).toEqual([]);
  }, 120_000);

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
  }, 120_000);

  it('leaves a town at sea alone when only a machine breaks', () => {
    const sea = rehearsalOf({ world: 'undine', crew: 80, cargoTonnes: 900 });
    const { state } = new SharedLife(sea).on(0);
    const there = placeOn(foundShared(sea).experiment.planet);
    const grounds: Grounds = { lift: () => 0, floor: () => 0 };
    const reading = atOnce(Reading.of(there, state, true, grounds));
    const layoutWhen = (isBroken: (kind: string) => boolean): unknown => {
      const later = structuredClone(state);
      const broken = later.structures.find(({ kind }) => isBroken(kind))!;
      broken.timeline.push({ day: 0, status: 'broken' });
      const earlier = { reading, isThere: () => false };
      return atOnce(Reading.of(there, later, true, grounds, earlier)).layout;
    };
    expect(layoutWhen((kind) => kind === 'greenhouse')).toBe(reading.layout);
    // The joints of a raft hang loose then.
    expect(layoutWhen((kind) => kind === 'raft')).not.toBe(reading.layout);
  }, 60_000);
});
