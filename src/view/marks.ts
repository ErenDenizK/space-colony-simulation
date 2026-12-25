/**
 * What the past has left on each structure.
 *
 * Everything here is read from the finished run, so any day shows the same marks, whether a
 * visitor plays forward, plays back, or jumps.
 */

import type { ColonyState, Ending } from '../core/colony/types.ts';

/** What one structure bears. */
export interface Marks {
  /** People took it apart. Its floor and the lowest part of its walls are left. */
  takenApart: boolean;
}

/** What one step of `packMarks` adds to the tone of a structure, which stays below it. */
export const TONE_ROOM = 4;
/** The place of each mark in the packed number: the product of the choices of those before it. */
export const MARK_PLACES = { takenApart: 4 } as const;
/** How high the walls of a building are that has been taken apart, in meters. Floors lie below. */
export const FLOOR_LEFT = 0.95;

/**
 * Packs marks into one whole number. It travels to the shader above the tone of a structure:
 * `tone + TONE_ROOM * packMarks(marks)`.
 */
export function packMarks({ takenApart }: Marks): number {
  return takenApart ? MARK_PLACES.takenApart : 0;
}

/** Whether packed marks tell of a building that people took apart. */
export function isTakenApart(packed: number): boolean {
  return Math.floor(packed / MARK_PLACES.takenApart) % 2 === 1;
}

/** The end of a structure, and its day. */
export interface End {
  day: number;
  ending: Ending;
}

/** Answers for one run what each structure bears on any day. */
export class MarkRecord {
  private readonly ends = new Map<number, End>();

  constructor({ structures }: Pick<ColonyState, 'structures'>) {
    for (const { id, timeline } of structures) {
      const ruin = timeline.find((change) => change.status === 'ruined');
      if (ruin) this.ends.set(id, { day: ruin.day, ending: ruin.ending ?? 'fallen' });
    }
  }

  /** How a structure ended, or null while it stands. */
  endOf(structure: number | null, day: number): End | null {
    const end = structure === null ? undefined : this.ends.get(structure);
    return end && end.day < day ? end : null;
  }

  /** The marks of a structure on a day, packed. */
  at(structure: number | null, day: number): number {
    return packMarks({ takenApart: this.endOf(structure, day)?.ending === 'taken apart' });
  }
}
