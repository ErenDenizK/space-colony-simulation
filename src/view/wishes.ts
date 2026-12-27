/**
 * What kind of home a town needed on the day on which it began one.
 *
 * Whoever builds a house mostly does not know yet who will live in it. But a town knows its
 * households, and it knows how many beds are free. So it builds the kind of which it has too few,
 * and prints lower walls while people wait for a bed. Everything here looks at the days before,
 * so a home never changes when its people do.
 */

import { HOUSE_CAPACITY } from '../core/colony/content.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';

/**
 * The plans of a coil, in the order of their numbers in `objects/`: a tower for those without
 * children, a round house with an annex that is not closed yet, and a long house with a room for each child.
 */
export const TOWER = 0;
export const ANNEX = 1;
export const LONG = 2;
export type Outline = typeof TOWER | typeof ANNEX | typeof LONG;

export interface Wish {
  outline: Outline;
  /** Whether people waited for it, and so built it lower than they could have. */
  low: boolean;
}

/** Below this age, somebody lives with their parents. */
const GROWN = 18 * DAYS_PER_YEAR;
/** With no more free beds than one house has, people cannot wait for high walls. */
const SHORT_OF_BEDS = HOUSE_CAPACITY;

const isHere = ({ arrivedDay, end }: Person, day: number): boolean =>
  arrivedDay < day && !(end && end.day < day);

/** How many people lived in households that want each outline, on the evening before a day. */
export function householdsBefore(
  day: number,
  { people }: Pick<ColonyState, 'people'>,
): [tower: number, annex: number, long: number] {
  const count: [number, number, number] = [0, 0, 0];
  const isChild = (person: Person): boolean =>
    person.bornDay < day && day - person.bornDay < GROWN && isHere(person, day);
  const outlineFor = (grown: Person): Outline => {
    const children = grown.children.filter((id) => isChild(people[id]!)).length;
    return children === 0 ? TOWER : children === 1 ? ANNEX : LONG;
  };
  for (const person of people) {
    if (!isHere(person, day)) continue;
    // Children live as the first of their parents does who is here.
    const head = isChild(person)
      ? person.parents?.map((id) => people[id]!).find((one) => isHere(one, day))
      : person;
    count[head ? outlineFor(head) : TOWER] += 1;
  }
  return count;
}

/** Beds that were free on the evening before a day. Less than none while people wait for one. */
export function freeBedsBefore(
  day: number,
  state: Pick<ColonyState, 'people' | 'structures'>,
): number {
  const homes = state.structures.filter(
    ({ kind, builtDay, timeline }) =>
      kind === 'house' &&
      builtDay < day &&
      !timeline.some((change) => change.day < day && change.status === 'ruined'),
  ).length;
  return homes * HOUSE_CAPACITY - state.people.filter((person) => isHere(person, day)).length;
}

/**
 * Says for one home after another, in the order of building, what the town wished it to be, among
 * the outlines that somebody can build there.
 */
export function wishesOf(
  state: Pick<ColonyState, 'people' | 'structures'>,
): (day: number, outlines?: readonly Outline[]) => Wish {
  const built = [0, 0, 0];
  let last: Outline | null = null;
  return (day, outlines = [TOWER, ANNEX, LONG]) => {
    const people = householdsBefore(day, state);
    const all = Math.max(
      1,
      people.reduce((sum, count) => sum + count, 0),
    );
    const homes = built.reduce((sum, count) => sum + count, 1);
    // Homes that follow one another stand side by side, so two of them never get the same plan.
    const others = outlines.filter((outline) => outline !== last);
    const lacking = (others.length > 0 ? others : [last ?? TOWER]).map((outline) => ({
      outline,
      by: (people[outline] / all) * homes - built[outline]!,
    }));
    const { outline } = lacking.reduce((most, one) => (one.by > most.by ? one : most));
    built[outline]! += 1;
    last = outline;
    return { outline, low: freeBedsBefore(day, state) <= SHORT_OF_BEDS };
  };
}
