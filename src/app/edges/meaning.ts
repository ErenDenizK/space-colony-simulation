/** What is known of a day or of a light that somebody points at, in as few words as it takes. */

import { DAYS_PER_YEAR, type Person } from '../../core/colony/types.ts';
import { populationOn, type TimelineContent } from '../timeline.ts';
import type { Meant } from './strip.ts';

export interface Known {
  readonly year: string;
  /** Whose light it is. The words go on from the name. */
  readonly who: string;
  /** What happened there, or how many lived there. */
  readonly words: string;
}

export const yearOf = (day: number): number => Math.floor(day / DAYS_PER_YEAR);

export function knownOf(content: TimelineContent, seen: number, meant: Meant): Known {
  const { day, told, light } = meant;
  const year = String(yearOf(day));
  // Of what is still to come, only the end of an earlier colony is told.
  if (told) return { year, who: '', words: told.text };
  if (day > seen) return { year, who: '', words: 'Nobody knows' };
  const { state, other } = content;
  if (!light) return { year, who: '', words: peopleIn(content, day) };
  const person = (light.future === 1 ? other!.state : state).people[light.person]!;
  return { year, who: person.name, words: lifeOf(person, seen) };
}

/** What a light stands for. One sentence says that it is a person, and why it burns or not. */
function lifeOf({ bornHere, end }: Person, seen: number): string {
  const coming = bornHere ? 'is born here' : 'arrives';
  // An end that the visitor has not seen yet stays untold.
  if (!end || end.day > seen) return coming;
  return `${coming}, and ${end.kind === 'died' ? 'dies' : 'leaves'} in year ${yearOf(end.day)}`;
}

/** How many lived there on a day. Once two futures have parted, each has its own number. */
function peopleIn({ state, other }: TimelineContent, day: number): string {
  const isOne = !other || day <= other.day;
  const counts = (isOne ? [state] : [state, other.state]).map((one) => populationOn(one, day));
  if (counts.every((count) => count === 0)) return 'Nobody left';
  const people = counts.every((count) => count === 1) ? 'person' : 'people';
  return `${counts.map((count) => count.toLocaleString('en-US')).join(' | ')} ${people}`;
}
