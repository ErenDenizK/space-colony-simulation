/** What is known of a day or of a light that somebody points at, in as few words as it takes. */

import { DAYS_PER_YEAR } from '../../core/colony/types.ts';
import { peopleInWords, populationOn, type TimelineContent } from '../timeline.ts';
import type { Meant } from './strip.ts';

export interface Known {
  readonly year: string;
  /** What happened there, or how many lived there. */
  readonly words: string;
  /** Whose light it is. */
  readonly who: string;
}

const yearOf = (day: number): string => String(Math.floor(day / DAYS_PER_YEAR));

export function knownOf(content: TimelineContent, seen: number, meant: Meant): Known {
  const { day, told, light } = meant;
  const year = yearOf(day);
  if (day > seen) return { year, words: 'Nobody knows', who: '' };
  if (told) return { year, words: told.text, who: '' };
  const { state, other } = content;
  const words = [peopleInWords(state, day)];
  if (other && day > other.day && populationOn(other.state, day) !== populationOn(state, day))
    words.push(peopleInWords(other.state, day));
  if (!light) return { year, words: words.join(', or '), who: '' };
  const { name, end } = (light.future === 1 ? other!.state : state).people[light.person]!;
  // An end that the visitor has not seen yet stays untold.
  const gone = end && end.day <= seen ? `, ${end.kind} in year ${yearOf(end.day)}` : '';
  return { year, words: words.join(', or '), who: `${name}${gone}` };
}
