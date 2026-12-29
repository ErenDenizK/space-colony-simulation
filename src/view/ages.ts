/**
 * How dark the walls of a home have become.
 *
 * Wind presses dust into a wall that pale binder holds together, and people who overhaul a home coat
 * it anew. That older means darker is a choice of the picture; the simulation knows only the days.
 */

import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';

/** What a new coat throws back, against the paint of the design, and one of so many years. */
const NEW = 1.08;
const OLD = 0.78;
const OLD_YEARS = 25;
/** It changes in steps, so that the copies of all things are not arranged anew every day. */
const STEP = 0.02;

/** How the log ends its sentence about a building that was made as good as new. */
const OVERHAULED = 'is overhauled.';

export class AgeRecord {
  /** Days on which each home got a new coat, the first one being the day on which it was built. */
  private readonly coats = new Map<number, number[]>();

  constructor({ structures, log }: Pick<ColonyState, 'structures' | 'log'>) {
    for (const { id, kind, builtDay } of structures)
      if (kind === 'house') this.coats.set(id, [builtDay]);
    for (const { kind, day, text, structures: ids = [] } of log)
      if (kind === 'repaired' && text.endsWith(OVERHAULED))
        for (const id of ids) this.coats.get(id)?.push(day);
  }

  /** Light that the earthen walls of a home throw back on a day. It is 1 for all but homes. */
  toneAt(structure: number | null, day: number): number {
    const coats = structure === null ? undefined : this.coats.get(structure);
    if (!coats) return 1;
    const last = coats.findLast((coat) => coat <= day) ?? day;
    // Dust settles fast at first, and later there is hardly room for more.
    const share = Math.min(1, (day - last) / (OLD_YEARS * DAYS_PER_YEAR)) ** 0.7;
    return Math.round((NEW + (OLD - NEW) * share) / STEP) * STEP;
  }
}
