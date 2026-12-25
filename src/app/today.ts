/** Says in a few plain values how a colony is doing on a given day. */

import { spokenDays } from '../core/colony/colony.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { statusAt } from '../view/windows.ts';
import { spoken } from './dom.ts';
import { populationOn } from './timeline.ts';

const GROWN_UP_YEARS = 16;

function mood(morale: number): string {
  if (morale > 0.72) return 'High';
  if (morale > 0.55) return 'Good';
  if (morale > 0.4) return 'Uneasy';
  return morale > 0.25 ? 'Low' : 'Despair';
}

/** Label and value of everything worth knowing about the colony on this day. */
export function colonyToday(state: ColonyState, day: number): [string, string][] {
  const sample = state.history.findLast((line) => line.day <= day) ?? state.history[0];
  const population = populationOn(state, day);
  if (!sample || population === 0) return [['People', 'Nobody']];
  const children = state.people.filter(
    (person) =>
      person.arrivedDay <= day &&
      (!person.end || person.end.day > day) &&
      day - person.bornDay < GROWN_UP_YEARS * DAYS_PER_YEAR,
  ).length;
  const houses = state.structures.filter(
    (structure) => structure.kind === 'house' && statusAt(structure, day) === 'working',
  ).length;
  const power = sample.powerGeneration / Math.max(sample.powerDemand, 1e-6);
  return [
    [
      'People',
      children > 0 ? `${population}, ${children} under ${GROWN_UP_YEARS}` : String(population),
    ],
    ['Houses', String(houses)],
    ['Food', sample.foodDays < 2 ? 'None left' : `For ${spokenDays(sample.foodDays)}`],
    ['Power', power >= 0.995 ? 'Enough' : `${Math.round(power * 100)}% of the need`],
    ['Spare parts', `${spoken(sample.partsKilograms / 1000)} tonnes`],
    ['Mood', mood(sample.morale)],
  ];
}
