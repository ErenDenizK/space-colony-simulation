/** How many live in a town, day by day, as a line that can be compared with another one. */

import type { ColonyState } from '../core/colony/types.ts';

/** How many lived there on a day. */
export type Count = readonly [day: number, people: number];

/** When a town ended, and whether the last people died or went home. */
export interface End {
  readonly day: number;
  readonly kind: 'died-out' | 'abandoned';
}

/** One life of a town. */
export interface Line {
  readonly counts: readonly Count[];
  /** Null for a town that still lives on the last day of the line. */
  readonly end: End | null;
}

export function endOfTown({ outcome }: ColonyState): End | null {
  return outcome && outcome.kind !== 'alive' ? { day: outcome.day, kind: outcome.kind } : null;
}

/** The counts of a record from one of them on. */
export const countsFrom = ({ history }: ColonyState, first: number): Count[] =>
  history.slice(first).map(({ day, population }) => [day, population]);

/** The line of a town as it was, up to a day. */
export function lineOf(state: ColonyState, until: number): Line {
  const end = endOfTown(state);
  return {
    counts: countsFrom(state, 0).filter(([day]) => day <= until),
    end: end && end.day <= until ? end : null,
  };
}

/** How many lived there on a day: what the last count before it says, and nobody after the end. */
export function peopleAt({ counts, end }: Line, day: number): number {
  if (end && day >= end.day) return 0;
  return counts.findLast(([counted]) => counted <= day)?.[1] ?? 0;
}
