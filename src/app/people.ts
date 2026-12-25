/** Tells who lives behind a window, as far as the visitor has come in time. */

import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';

export interface Portrait {
  name: string;
  lines: string[];
}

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
  const partner = person.partner === null ? null : state.people[person.partner];
  if (partner?.end?.kind === 'died' && partner.end.day <= day) {
    lines.push(
      `${partner.name.split(' ')[0]}, the partner, died of ${partner.end.cause} in year ${year(partner.end.day)}.`,
    );
  }
  return { name: person.name, lines };
}
