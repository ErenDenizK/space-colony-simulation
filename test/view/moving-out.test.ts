/** Families who walk over from the ship to their new house. */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEP_DAYS, type ColonyState } from '../../src/core/colony/types.ts';
import { FOUNDING_REHEARSAL, sharedExperiment, SharedLife } from '../../src/core/shared.ts';
import { cabinsFor, sleepersOn } from '../../src/view/aboard.ts';
import { passageOf } from '../../src/view/doors.ts';
import { ABOARD, MOST_TOGETHER } from '../../src/view/errands.ts';
import { bedOf, MovingOut } from '../../src/view/moving-out.ts';
import { MAX_LAMPS } from '../../src/view/objects/model.ts';
import type { Survey } from '../../src/view/survey/survey.ts';
import { Living, placeOn } from './living.ts';

const life = new SharedLife(FOUNDING_REHEARSAL);
const stateOn = (day: number): ColonyState => structuredClone(life.on(day).state);

/** The first step after which somebody lives in a house, before and after it. */
function firstMove(): [ColonyState, ColonyState] {
  let before = stateOn(STEP_DAYS);
  for (let day = 2 * STEP_DAYS; day < 400; day += STEP_DAYS) {
    const now = stateOn(day);
    if (
      now.people.some(
        ({ homes }) => homes.at(-1)?.house !== undefined && homes.at(-1)!.house !== null,
      )
    )
      return [before, now];
    before = now;
  }
  throw new Error('Nobody ever left the ship.');
}

describe('a family that moves out of the ship', () => {
  const [before, now] = firstMove();
  const movingOut = new MovingOut();
  movingOut.follow(before, now);
  const movers = now.people.filter(({ id }) => movingOut.isUnderWay(id)).map(({ id }) => id);

  it('goes in groups, and never two together who do not speak', () => {
    expect(movers.length).toBeGreaterThan(2);
    const [one, other] = movers as [number, number];
    const isPair = (a: number, b: number): boolean => a + b === one + other && a !== b;
    const together = movingOut.errands(
      0.5,
      () => true,
      () => true,
      new Set(),
    );
    expect(together[0]!.people).toEqual(movers.slice(0, MOST_TOGETHER));
    const apart = movingOut.errands(
      0.5,
      () => true,
      (a, b) => !isPair(a, b),
      new Set(),
    );
    expect(apart.flatMap(({ people }) => people).toSorted()).toEqual(movers.toSorted());
    for (const { people, to } of apart) {
      expect(people.includes(one) && people.includes(other)).toBe(false);
      expect(to).toEqual({ structure: ABOARD });
    }
  });

  it('leaves those in the ship who are in bed there, until they are well', () => {
    const [ill, ...others] = movers;
    const groups = (inBed: number[]): number[] =>
      movingOut
        .errands(
          0.5,
          () => true,
          () => true,
          new Set(inBed),
        )
        .flatMap(({ people }) => people);
    expect(groups([ill!])).toEqual(others);
    expect(movingOut.isUnderWay(ill!)).toBe(true);
    // Whoever has come out already goes on, even if they fall ill on the way.
    movingOut.note(new Set([ill!]));
    expect(groups([ill!])).toContain(ill);
  });
});

const BEDS = 5;
/** The step after which nobody lives in the ship any more. */
const LAST = 410;

describe('a ship that people leave', () => {
  it('goes dark from the top down, cabin by cabin, and nobody is without a bed', () => {
    let before = stateOn(50 - STEP_DAYS);
    let cabins = cabinsFor(sleepersOn(before, before.clock.day), BEDS);
    expect(cabins).toHaveLength(16);
    const closes: number[] = [];
    for (let day = 50; day <= 430; day += STEP_DAYS) {
      const now = stateOn(day);
      const movingOut = new MovingOut();
      movingOut.follow(before, now);
      const movers = movingOut.aboard;
      for (const { id, end } of now.people)
        if (!end) expect(movingOut.isUnderWay(id) || bedOf(now, id, day) !== null).toBe(true);
      // They come out of the door one after the other, and nobody else notices.
      for (let gone = 0; gone <= movers.length; gone += 1) {
        if (gone > 0) movingOut.note(new Set(movers.slice(0, gone)));
        const aboard = [...sleepersOn(now, day), ...movingOut.aboard].sort((a, b) => a - b);
        const next = cabinsFor(aboard, BEDS);
        expect(next.flat().sort((a, b) => a - b)).toEqual(aboard);
        expect(next.length).toBeLessThanOrEqual(cabins.length);
        next.forEach((people, number) => {
          expect(people.length).toBeGreaterThan(0);
          expect(people.length).toBeLessThanOrEqual(BEDS);
          for (const person of cabins[number]!)
            // Nobody changes a cabin that they have landed in, as long as it is open.
            if (Math.floor(person / BEDS) === number && aboard.includes(person))
              expect(people).toContain(person);
        });
        if (next.length < cabins.length) closes.push(day);
        cabins = next;
      }
      before = now;
    }
    expect(cabins).toEqual([]);
    expect(closes).toHaveLength(16);
    expect(closes.filter((day) => day < LAST).length).toBeGreaterThan(5);
  });

  it('is left by the last ones in groups over the day, and each is heard only where they live', () => {
    const survey = JSON.parse(readFileSync('shared/founding-trial.json', 'utf8')) as Survey;
    const place = { ...placeOn(sharedExperiment(FOUNDING_REHEARSAL).planet), survey };
    const living = new Living(place, stateOn(LAST - STEP_DAYS), LAST - 0.02, 7 / 3600);
    const { colony, told } = living;
    colony.near = { x: -55, z: -35 };
    living.watch(5);
    living.day = LAST + 0.0001;
    living.grow(stateOn(LAST));
    const hull = colony.plan.placements.findIndex(({ kind }) => kind === 'home-ship');
    const [[x, , z]] = passageOf(colony.plan.placements[hull]!, hull, () => 0)!.points as [
      [number, number, number],
    ];
    const isHere = colony.state.people.filter(({ end }) => !end).map(({ id }) => id);
    const aboard = (): number[] => isHere.filter((id) => colony.homeOf(id) === ABOARD);
    const last = aboard().length;
    expect(last).toBe(44);
    const began = living.passed;
    const cameOut = new Map<number, number>();
    let [mostAtDoor, pictures, heard] = [0, 0, 0];
    living.watch(930, () => {
      pictures += 1;
      for (const { person, errand } of living.people)
        if (errand?.kind === 'move in' && !cameOut.has(person))
          cameOut.set(person, living.passed - began);
      if (pictures % 12 > 0) return;
      const atDoor = living.people.filter((one) => Math.hypot(one.x - x, one.z - z) < 6);
      mostAtDoor = Math.max(mostAtDoor, atDoor.length);
      expect(isHere.map((id) => colony.homeOf(id))).not.toContain(null);
      for (const { person, house, from, to } of colony.heard(living.passed).stays) {
        if (living.day < from || living.day >= to) continue;
        expect(colony.homeOf(person)).toBe(house);
        heard += 1;
      }
      // A cabin goes dark for good once all have come out who are not needed to fill the lower ones.
      const lit = colony.plan.placements.flatMap(({ kind }, row) =>
        kind === 'home-ship-cabins'
          ? [...told.lights.subarray(row * MAX_LAMPS, (row + 1) * MAX_LAMPS)]
          : [],
      );
      if (living.passed - began < 10) return;
      const open = Math.ceil((last - cameOut.size) / BEDS);
      // The lamps follow within a few seconds.
      const isSettled = [...cameOut.values()].every((at) => living.passed - began - at > 8);
      if (isSettled) expect(lit.slice(open).every((level) => level === 0)).toBe(true);
    });
    expect(cameOut.size).toBe(last);
    expect(aboard()).toEqual([]);
    const times = [...cameOut.values()].sort((a, b) => a - b);
    expect(times.at(-1)! - times[0]!).toBeGreaterThan(400);
    // Never more than two groups within half a minute.
    for (const [i, at] of times.entries())
      expect((times[i + 2 * MOST_TOGETHER] ?? Infinity) - at).toBeGreaterThan(30);
    expect(mostAtDoor).toBeLessThanOrEqual(2 * MOST_TOGETHER);
    expect(heard).toBeGreaterThan(0);
  }, 300_000);
});
