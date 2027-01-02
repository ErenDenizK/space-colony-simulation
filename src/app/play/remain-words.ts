/** What a thing in the street says that a blow has left there: the line of the log that knows it. */

import { YOURS, isYours } from '../../core/colony/events.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../../core/colony/types.ts';
import type { RemainKind } from '../../view/objects/remains/kinds.ts';
import type { Thing } from './things.ts';

type Remain = Extract<Thing, { kind: 'remain' }>;

const TITLES: Readonly<Record<RemainKind, string>> = {
  quake: 'After a quake',
  hunger: 'After a hunger',
  illness: 'After an illness',
  flare: 'After a flare',
  fire: 'After a fire',
  storm: 'After a great storm',
  emptied: 'Outside an empty house',
  council: 'After a strike',
  death: 'For somebody who died',
  'burned-stores': 'After a fire in the stores',
};

/** What a thing is called, and when it was left, or null before that. */
export function nameOfRemain(
  { event, of }: Remain,
  { log }: ColonyState,
  day: number,
): { title: string; state: string; isTrouble: boolean } | null {
  const told = log[event];
  if (!told || told.day > day) return null;
  const year = Math.floor(told.day / DAYS_PER_YEAR);
  return { title: TITLES[of], state: `Year ${year}`, isTrouble: false };
}

/** The sentence of the log, and that it was the visitor who did it. */
export function aboutRemain({ event }: Remain, { log }: ColonyState): string {
  const told = log[event]!;
  return isYours(told) ? `${told.text} ${YOURS}` : told.text;
}
