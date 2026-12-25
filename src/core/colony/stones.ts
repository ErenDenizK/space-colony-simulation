/**
 * Who got a stone, and when.
 *
 * A stone is set by those who are left. After a disaster it takes them a while, and whoever dies
 * last has none. Nothing here changes the run; it only reads what follows from it.
 */

import { WORKING_AGE } from './systems/labor.ts';
import { DAYS_PER_YEAR, type ColonyState } from './types.ts';

/** Days between a death and the burial, at least. */
const MOURNING_DAYS = 20;
/** Days that one person needs to break a slab from the wall, cut a name into it, and bring it. */
const CARVING_DAYS = 8;

export interface Stone {
  person: number;
  /** Day on which it was set. */
  day: number;
}

/** The stones of a colony in the order in which they were set. */
export function stonesOf({ people, clock }: ColonyState): Stone[] {
  const came: number[] = [];
  const went: number[] = [];
  for (const { bornDay, arrivedDay, end } of people) {
    const from = Math.max(arrivedDay, bornDay + WORKING_AGE * DAYS_PER_YEAR);
    if (end && end.day <= from) continue;
    came.push(from);
    if (end) went.push(end.day);
  }
  came.sort((a, b) => a - b);
  went.sort((a, b) => a - b);
  const adultsOn = (day: number): number => upTo(came, day) - upTo(went, day);

  const dead = people
    .filter(({ end }) => end?.kind === 'died')
    .sort((a, b) => a.end!.day - b.end!.day || a.id - b.id);
  const stones: Stone[] = [];
  let ready = 0;
  for (const { id, end } of dead) {
    const from = Math.max(end!.day + MOURNING_DAYS, ready);
    const hands = adultsOn(from);
    if (hands < 1) break;
    // Half of them have other work that cannot wait.
    ready = from + CARVING_DAYS / Math.max(1, hands / 2);
    if (ready > clock.day || adultsOn(ready) < 1) break;
    stones.push({ person: id, day: ready });
  }
  return stones;
}

/** How many entries of a sorted list are not later than a day. */
function upTo(days: readonly number[], day: number): number {
  let low = 0;
  let high = days.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (days[middle]! <= day) low = middle + 1;
    else high = middle;
  }
  return low;
}
