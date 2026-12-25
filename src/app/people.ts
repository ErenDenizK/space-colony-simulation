/** Tells who lives behind a window, as far as the visitor has come in time. */

import { isSplit } from '../core/colony/quarters.ts';
import { HOW_THEY_DIE } from '../core/colony/words.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';

export interface Portrait {
  name: string;
  lines: string[];
}

const HOW_ONE_DIES = {
  ...HOW_THEY_DIE,
  accident: 'in an accident at work',
  suffocation: 'when the air ran out',
  decompression: 'behind a wall that lost its air',
  'the fall of the platform': 'when the platform fell',
};

function year(day: number): number {
  return Math.floor(day / DAYS_PER_YEAR);
}

function names(state: ColonyState, ids: readonly number[]): string {
  const found = ids
    .map((id) => state.people[id]?.name.split(' ')[0])
    .filter((n) => n !== undefined);
  if (found.length < 2) return found.join('');
  return `${found.slice(0, -1).join(', ')} and ${found.at(-1)}`;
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
    const own = isSplit(state.log[end.event]!);
    lines.push(
      own
        ? `Lived here until year ${year(end.day)}, when the whole quarter left to live on its own.`
        : `Lived here until year ${year(end.day)}, and went home by ship.`,
    );
  } else {
    const age = Math.floor((end.day - person.bornDay) / DAYS_PER_YEAR);
    lines.push(
      `Lived here and died ${HOW_ONE_DIES[end.cause!]} in year ${year(end.day)}, aged ${age}.`,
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
  const age = Math.floor((day - person.bornDay) / DAYS_PER_YEAR);
  const lines: string[] = [];
  const work = person.occupation && age >= 16 ? `, ${person.occupation}` : '';
  lines.push(age < 1 ? 'Not yet one year old.' : `${age} years old${work}.`);
  lines.push(
    person.bornHere
      ? `Born here in year ${year(person.bornDay)}.`
      : person.arrivedDay <= 0
        ? 'Came with the first ship.'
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
  for (const bond of person.partners) {
    if (bond.end !== 'died' || bond.until === null || bond.until > day) continue;
    const partner = state.people[bond.id]!;
    // The one who died first is not the one who is widowed.
    if (partner.end?.day !== bond.until) continue;
    const then = Math.floor((bond.until - person.bornDay) / DAYS_PER_YEAR);
    lines.push(
      `Widowed at ${then}. ${partner.name.split(' ')[0]} died ${HOW_ONE_DIES[partner.end.cause!]} in year ${year(bond.until)}.`,
    );
  }
  return { name: person.name, lines };
}
