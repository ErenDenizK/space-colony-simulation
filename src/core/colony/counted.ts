/**
 * What a town can say of how often a blow comes.
 *
 * The rules know a rate, and nobody who lives there does. Whoever has seen one storm knows of one.
 * So the log counts what the town has seen, and never names a rate (decision 0074).
 */

import { spokenDays } from './colony.ts';
import { DAYS_PER_YEAR, type EventCause } from './types.ts';

/** A town speaks of the blows of so many years in one breath (invented). */
const MEMORY_DAYS = 10 * DAYS_PER_YEAR;

const ORDINALS = [
  'first',
  'second',
  'third',
  'fourth',
  'fifth',
  'sixth',
  'seventh',
  'eighth',
  'ninth',
  'tenth',
];

function ordinalOf(count: number): string {
  const teen = count % 100 > 10 && count % 100 < 14;
  const ending = teen ? 'th' : (['th', 'st', 'nd', 'rd'][count % 10] ?? 'th');
  return ORDINALS[count - 1] ?? `${count}${ending}`;
}

/**
 * Says the how manieth of its kind a blow is, such as "It is the third storm in a year.". `before`
 * holds the days of all earlier ones, the first one first.
 */
export function townsCount(kind: string, before: readonly number[], today: number): EventCause {
  const last = before.at(-1);
  if (last === undefined) return { fact: `It is the first ${kind} since the landing.` };
  const since = (days: number): number[] => before.filter((day) => today - day <= days);
  const thisYear = since(DAYS_PER_YEAR);
  if (thisYear.length > 1)
    return { fact: `It is the ${ordinalOf(thisYear.length + 1)} ${kind} in a year.` };
  const near = since(MEMORY_DAYS);
  const [first] = near;
  return {
    fact:
      first === undefined
        ? `The last ${kind} came ${spokenDays(today - last)} ago.`
        : `It is the ${ordinalOf(near.length + 1)} ${kind} in ${spokenDays(today - first)}.`,
  };
}
