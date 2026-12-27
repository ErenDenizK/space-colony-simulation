/** Tells who lives behind a window, as far as the visitor has come in time. */

import { countOf, listOf, spokenAge, tradeOn } from '../core/colony/colony.ts';
import { HOW_THEY_DIE } from '../core/colony/report.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { cameWith, foundersOf, known } from './known.ts';

export interface Portrait {
  name: string;
  lines: string[];
}

/** How one person dies, in words that fit behind "died". */
export const HOW_ONE_DIES = {
  ...HOW_THEY_DIE,
  accident: 'in an accident at work',
  suffocation: 'when the air ran out',
  decompression: 'behind a wall that lost its air',
  'the fall of the platform': 'when the platform fell',
};

function year(day: number): number {
  return Math.floor(day / DAYS_PER_YEAR);
}

/** The age that somebody had on a day, such as "at 41", or "not yet a year old". */
export function ageAt({ bornDay }: Person, day: number, word = 'at'): string {
  const years = (day - bornDay) / DAYS_PER_YEAR;
  return years < 1 ? spokenAge(years) : `${word} ${spokenAge(years)}`;
}

function names(state: ColonyState, ids: readonly number[]): string {
  const found = ids
    .map((id) => state.people[id]?.name.split(' ')[0])
    .filter((n) => n !== undefined);
  return listOf(found);
}

/** What became of the person whose room is empty now. */
export function farewell(state: ColonyState, id: number, day: number): Portrait {
  const person = state.people[id] as Person;
  const { end } = person;
  const lines: string[] = [];
  if (!end || end.day > day) {
    const moved = person.homes.findLast((home) => home.day <= day);
    lines.push(
      `Lived here until year ${year(moved?.day ?? day)}, and then moved to another house.`,
    );
  } else if (end.kind === 'left') {
    lines.push(`Lived here until year ${year(end.day)}, and went home by ship.`);
  } else {
    lines.push(
      `Lived here and died ${HOW_ONE_DIES[end.cause!]} in year ${year(end.day)}, ${ageAt(person, end.day, 'aged')}.`,
    );
  }
  const survivors = state.people.some(
    (other) => other.arrivedDay <= day && (!other.end || other.end.day > day),
  );
  if (survivors) lines.push('Nobody has moved in since.');
  return { name: person.name, lines };
}

/** The life of one person up to a given day, without telling the future. */
export function portrait(state: ColonyState, id: number, day: number): Portrait {
  const person = state.people[id] as Person;
  const { end } = person;
  if (end && end.day <= day) {
    const then = `in year ${year(end.day)}, ${ageAt(person, end.day)}.`;
    const how = end.kind === 'left' ? 'Went home by ship' : `Died ${HOW_ONE_DIES[end.cause!]}`;
    return { name: person.name, lines: [`${how} ${then}`] };
  }
  const age = Math.floor((day - person.bornDay) / DAYS_PER_YEAR);
  const lines: string[] = [];
  const trade = tradeOn(person, day);
  const work = trade ? `, ${trade}` : '';
  lines.push(age < 1 ? 'Not yet one year old.' : `${countOf(age, 'year')} old${work}.`);
  const along = cameWith(state, person);
  lines.push(
    person.bornHere
      ? `Born here in year ${year(person.bornDay)}.`
      : person.arrivedDay <= 0
        ? day < 1
          ? along
            ? `Landed today with ${along}.`
            : 'Landed today.'
          : along
            ? `Came with the first ship, with ${along}.`
            : person === known(state)
              ? `The youngest of the ${foundersOf(state).length} who came with the first ship.`
              : 'Came with the first ship.'
        : `Came by ship in year ${year(person.arrivedDay)}.`,
  );
  const children = person.children.filter((child) => (state.people[child]?.bornDay ?? 0) <= day);
  if (children.length > 0) lines.push(`Parent of ${names(state, children)}.`);
  if (person.parents) {
    const lost = person.parents.filter((parent) => {
      const end = state.people[parent]?.end;
      return end?.kind === 'died' && end.day <= day;
    });
    if (lost.length > 0) lines.push(`Lost ${names(state, lost)} here.`);
  }
  // The one who died first is not the one who is widowed.
  const lost = person.partners.filter(
    ({ id, end, until }) => end === 'died' && until! <= day && state.people[id]!.end!.day === until,
  );
  const [only] = lost;
  if (only && lost.length === 1) {
    const partner = state.people[only.id]!;
    const then = Math.floor((only.until! - person.bornDay) / DAYS_PER_YEAR);
    lines.push(
      `Widowed at ${then}. ${partner.name.split(' ')[0]} died ${HOW_ONE_DIES[partner.end!.cause!]} in year ${year(only.until!)}.`,
    );
  } else if (only)
    lines.push(
      `Outlived ${countOf(lost.length, 'partner')}: ${names(
        state,
        lost.map(({ id }) => id),
      )}.`,
    );
  return { name: person.name, lines };
}
