/** The town of a day in two numbers that anybody can picture. */

import { countOf } from '../../core/colony/colony.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { statusAt } from '../../view/windows.ts';
import { isHere } from '../known.ts';

const GROWN_UP_YEARS = 16;

export const childrenOn = (state: ColonyState, day: number): number =>
  state.people.filter(
    (person) => isHere(person, day) && day - person.bornDay < GROWN_UP_YEARS * DAYS_PER_YEAR,
  ).length;

/** "41 houses", of those that somebody can live in. */
export const housesOn = (state: ColonyState, day: number): string =>
  countOf(
    state.structures.filter((structure) => {
      return (
        structure.kind === 'house' &&
        structure.builtDay <= day &&
        statusAt(structure, day) === 'working'
      );
    }).length,
    'house',
  );

/** One sentence about the town as it is. */
export function townOn(state: ColonyState, day: number): string {
  if (!state.people.some((person) => isHere(person, day))) return 'Nobody lives here any more.';
  const children = childrenOn(state, day);
  return `${housesOn(state, day)}, and ${children === 0 ? 'no children' : countOf(children, 'child', 'children')}.`;
}
