/** The tools that a visitor can hold: ways of seeing, and ways of stepping in. */

import { questionsAt, readQuestion, type Question } from '../../core/colony/questions.ts';
import type { ColonyState, Experiment, Intervention } from '../../core/colony/types.ts';
import type { EyeKind } from '../../view/eyes/eyes.ts';
import { statusAt } from '../../view/windows.ts';
import type { Thing } from './things.ts';

/** A way of seeing the same land. */
export interface Sight {
  readonly eye: EyeKind | null;
  readonly name: string;
  readonly words: string;
}

export const SIGHTS: readonly Sight[] = [
  { eye: null, name: 'Daylight', words: 'As a person would see it.' },
  { eye: 'heat', name: 'Heat', words: 'What each wall and each window loses into the cold.' },
];

export type DeedName =
  'break' | 'renew' | 'storm' | 'people' | 'spares' | 'burn' | 'home' | 'no ships' | 'all ships';

/** A way of stepping in. */
export interface DeedTool {
  readonly name: DeedName;
  readonly words: string;
  /** What it does, for somebody who has not used it yet. */
  readonly effect: string;
  /** Whether it is used on one thing in the picture, or happens to all of them. */
  readonly aims: boolean;
}

export const DEED_TOOLS: readonly DeedTool[] = [
  { name: 'break', words: 'Break', effect: 'A machine stops until somebody mends it.', aims: true },
  { name: 'renew', words: 'Renew', effect: 'A machine is as good as new.', aims: true },
  { name: 'storm', words: 'Storm', effect: 'A storm comes up and hides the sky.', aims: false },
  { name: 'spares', words: 'Send spares', effect: 'A ship lands with spare parts.', aims: false },
  { name: 'people', words: 'Send people', effect: 'A ship lands with volunteers.', aims: false },
  { name: 'burn', words: 'Burn stores', effect: 'All spare parts are gone.', aims: false },
  { name: 'home', words: 'Send home', effect: 'Half of the people leave.', aims: false },
  { name: 'no ships', words: 'End ships', effect: 'No ship ever comes again.', aims: false },
  { name: 'all ships', words: 'Keep ships', effect: 'No ship is ever canceled.', aims: false },
];

const KINDS: Partial<Record<DeedName, (change: Intervention) => boolean>> = {
  spares: (change) => change.kind === 'send-ship' && Boolean(change.tonnes),
  people: (change) => change.kind === 'send-ship' && Boolean(change.people),
  burn: ({ kind }) => kind === 'burn-stores',
  home: ({ kind }) => kind === 'send-home',
  'no ships': ({ kind }) => kind === 'end-ships',
  'all ships': ({ kind }) => kind === 'keep-ships',
};

/** The questions of the last day that somebody asked about. */
let asked: { state: ColonyState; day: number; all: readonly Question[] } | null = null;

/**
 * Every tool asks about the same day, and finding its questions takes milliseconds. A colony with
 * another experiment is another state, so the state and the day say enough.
 */
function questionsOn(state: ColonyState, experiment: Experiment, day: number): readonly Question[] {
  if (asked?.state !== state || asked.day !== day)
    asked = { state, day, all: questionsAt(state, experiment, day) };
  return asked.all;
}

/** Finds out what a tool would do on a day, or null where it can do nothing. */
export function deedOf(
  name: DeedName,
  thing: Thing | null,
  state: ColonyState,
  experiment: Experiment,
  day: number,
): Question | null {
  const all = questionsOn(state, experiment, day);
  const last = all.at(-1);
  if (!last) return null;
  // The last one is about luck, and it stands on the step of the shown day.
  const today = last.day;
  if (name === 'storm') return readQuestion(state, `${today}_storm`);
  if (name === 'break' || name === 'renew') {
    if (thing?.kind !== 'structure') return null;
    const structure = state.structures[thing.structure]!;
    if (structure.kind === 'house' || statusAt(structure, day) === 'ruined') return null;
    return readQuestion(state, `${today}_${name}_${structure.id}`);
  }
  return (
    all.find(({ day: one, intervention }) => one >= today && KINDS[name]?.(intervention)) ?? null
  );
}
