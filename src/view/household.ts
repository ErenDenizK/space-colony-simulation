/**
 * Who and what can be seen in a home on a given day.
 *
 * The room is not decoration. Its things follow the work of whoever lives
 * there, its shelf follows the stores of the colony, and those who are close
 * to them stand or sit beside them.
 */

import { DAYS_PER_YEAR, type ColonyState, type Person, type Sample } from '../core/colony/types.ts';
import type { Pose } from './objects/people.ts';

type Fortune = 'well' | 'short' | 'empty';

/** Days of food below which the shelves at home are half empty, and empty. */
const LEAN_FOOD_DAYS = 45;
const NO_FOOD_DAYS = 6;
/** Share of the needed power below which people put on their coats. */
const COLD_POWER = 0.72;
/** Most people drawn in one room. */
const COMPANY = 3;

export interface Weather {
  fortune: Fortune;
  cold: boolean;
}

/** How life at home is on a day, seen from the stores and the power of the colony. */
export function lifeAtHome(sample: Sample | undefined, inhabited: boolean): Weather {
  if (!sample) return { fortune: 'well', cold: false };
  const cold = sample.powerGeneration < sample.powerDemand * COLD_POWER;
  if (!inhabited || sample.foodDays < NO_FOOD_DAYS) return { fortune: 'empty', cold };
  return { fortune: sample.foodDays < LEAN_FOOD_DAYS || cold ? 'short' : 'well', cold };
}

/** Who shares the room: the partner first, then children, then others of the house. */
export function companyOf(
  state: ColonyState,
  person: Person,
  atHome: readonly number[],
  day: number,
): number[] {
  const rank = (id: number): number => {
    if (id === person.partner) return 0;
    const other = state.people[id]!;
    if (other.parents?.includes(person.id) || person.parents?.includes(id)) return 1;
    return 3;
  };
  return atHome
    .filter((id) => {
      if (id === person.id) return false;
      const age = (day - state.people[id]!.bornDay) / DAYS_PER_YEAR;
      return age >= 3 && rank(id) < 3;
    })
    .sort((a, b) => rank(a) - rank(b) || a - b)
    .slice(0, COMPANY - 1);
}

/** What someone does at home. The same person does the same thing until life changes. */
export function poseOf(
  person: Person,
  place: { first: boolean; company: boolean; bench: boolean },
  life: Weather,
  ageYears: number,
): Pose {
  if (life.cold || life.fortune === 'empty') return 'cold';
  if (place.first && place.bench && ageYears > 9 && person.id % 3 !== 1)
    return person.occupation === null || person.occupation === 'grower' || person.id % 2 === 0
      ? 'watering'
      : 'working';
  const calm: Pose[] = place.company ? ['talking', 'cup', 'talking', 'book'] : ['book', 'cup'];
  return calm[(person.id * 5 + (place.first ? 0 : 2)) % calm.length]!;
}
