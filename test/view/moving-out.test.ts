/** Families who walk over from the ship to their new house. */

import { describe, expect, it } from 'vitest';
import { STEP_DAYS, type ColonyState } from '../../src/core/colony/types.ts';
import { FOUNDING_REHEARSAL, SharedLife } from '../../src/core/shared.ts';
import { ABOARD, MOST_TOGETHER } from '../../src/view/errands.ts';
import { MovingOut } from '../../src/view/moving-out.ts';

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
    );
    expect(together[0]!.people).toEqual(movers.slice(0, MOST_TOGETHER));
    const apart = movingOut.errands(
      0.5,
      () => true,
      (a, b) => !isPair(a, b),
    );
    expect(apart.flatMap(({ people }) => people).toSorted()).toEqual(movers.toSorted());
    for (const { people, to } of apart) {
      expect(people.includes(one) && people.includes(other)).toBe(false);
      expect(to).toEqual({ structure: ABOARD });
    }
  });
});
