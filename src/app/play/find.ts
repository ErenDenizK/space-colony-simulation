/** Finds people, buildings, and told moments by a few letters. */

import { typeOf } from '../../core/colony/colony.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import { statusAt } from '../../view/windows.ts';
import type { Beat } from '../beats.ts';
import { yearOf } from '../entries.ts';
import { isHere } from '../known.ts';
import type { Thing } from './things.ts';

export interface Found {
  readonly title: string;
  readonly note: string;
  /** Leads to a thing in the world, or to a moment. */
  readonly to: Thing | Beat;
}

const MOST = 7;
/** Fewer letters than this stand in almost every sentence that is told. */
const LETTERS_OF_A_WORD = 3;

/** What the letters may mean on a day. Whoever lives comes first, then buildings, then the past. */
export function find(
  words: string,
  state: ColonyState,
  told: readonly Beat[],
  day: number,
): Found[] {
  const wanted = words.trim().toLowerCase();
  if (wanted === '') return [];
  const means = (text: string): boolean =>
    text.toLowerCase().startsWith(wanted) || text.toLowerCase().includes(` ${wanted}`);
  const people = state.people
    .filter((person) => person.arrivedDay <= day && means(person.name))
    .sort((a, b) => Number(isHere(b, day)) - Number(isHere(a, day)))
    .map((person): Found => {
      const age = Math.floor((day - person.bornDay) / DAYS_PER_YEAR);
      const work = person.occupation && age >= 16 ? `, ${person.occupation}` : '';
      if (isHere(person, day))
        return {
          title: person.name,
          note: `${age}${work}`,
          to: { kind: 'person', person: person.id },
        };
      const { day: gone, kind } = person.end!;
      return {
        title: person.name,
        note: `${kind === 'left' ? 'went home' : 'died'} in year ${yearOf(gone)}`,
        to: { kind: kind === 'left' ? 'person' : 'stone', person: person.id },
      };
    });
  const buildings = state.structures
    .filter(({ builtDay }) => builtDay <= day)
    .map((structure) => ({ structure, title: `${typeOf(structure).label} ${structure.number}` }))
    .filter(({ title }) => means(title))
    .map(({ structure, title }): Found => {
      const status = statusAt(structure, day);
      return {
        title,
        note: status === 'working' ? `since year ${yearOf(structure.builtDay)}` : status,
        to: { kind: 'structure', structure: structure.id },
      };
    });
  const moments = told
    .filter(({ text }) => wanted.length >= LETTERS_OF_A_WORD && text.toLowerCase().includes(wanted))
    .map((beat): Found => ({ title: beat.text, note: `year ${yearOf(beat.day)}`, to: beat }));
  // Each kind gets a share, so that a common name does not hide the house of the same letters.
  const share = Math.ceil(MOST / 2);
  const rest = [...buildings, ...moments];
  return [...people.slice(0, Math.max(share, MOST - rest.length)), ...rest].slice(0, MOST);
}
