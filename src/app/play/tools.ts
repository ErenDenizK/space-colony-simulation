/** The tools that a visitor can hold: ways of seeing, and ways of stepping in. */

import { questionsAt, readQuestion, type Question } from '../../core/colony/questions.ts';
import type { ColonyState, Experiment, Intervention } from '../../core/colony/types.ts';
import { statusAt } from '../../view/windows.ts';
import type { Thing } from './things.ts';

/** The eyes that have a key. Each of them has more than one look, and this is the plain one. */
export type SightKind = 'heat' | 'stores' | 'ground';

/** A way of seeing the same land. */
export interface Sight {
  readonly eye: SightKind | null;
  readonly name: string;
  readonly words: string;
}

export const SIGHTS: readonly Sight[] = [
  { eye: null, name: 'Daylight', words: 'As a person would see it.' },
  { eye: 'heat', name: 'Heat', words: 'How warm each wall, window, and person is.' },
  { eye: 'stores', name: 'Stores', words: 'What is left of food, spare parts, and water.' },
  { eye: 'ground', name: 'Ground', words: 'What the ground is made of.' },
];

export type DeedName =
  'break' | 'renew' | 'storm' | 'people' | 'spares' | 'burn' | 'home' | 'no ships' | 'all ships';

/** A way of stepping in. */
export interface DeedTool {
  readonly name: DeedName;
  readonly words: string;
  /** What it does, for somebody who has not used it yet. After "Hold to" for a heavy one. */
  readonly effect: string;
  /** What is said once it has been done. */
  readonly did: string;
  /** Whether it is used on one thing in the picture, or happens to all of them. */
  readonly aims: boolean;
  /** Whether it takes away what nobody can make good. Then it has to be held, and not clicked. */
  readonly isHeavy: boolean;
}

const aimed = { aims: true, isHeavy: false };
const light = { aims: false, isHeavy: false };
const heavy = { aims: false, isHeavy: true };

export const DEED_TOOLS: readonly DeedTool[] = [
  {
    name: 'break',
    words: 'Break',
    effect: 'It stops until somebody mends it.',
    did: 'You broke it.',
    ...aimed,
  },
  {
    name: 'renew',
    words: 'Renew',
    effect: 'It is as good as on its first day.',
    did: 'You made it new.',
    ...aimed,
  },
  {
    name: 'storm',
    words: 'Storm',
    effect: 'A storm comes up and hides the sky.',
    did: 'You let a storm come.',
    ...light,
  },
  {
    name: 'spares',
    words: 'Send spares',
    effect: 'A ship lands with spare parts.',
    did: 'You sent a ship with spare parts.',
    ...light,
  },
  {
    name: 'people',
    words: 'Send people',
    effect: 'A ship lands with volunteers.',
    did: 'You sent a ship with people.',
    ...light,
  },
  {
    name: 'burn',
    words: 'Burn stores',
    effect: 'burn all spare parts',
    did: 'You burned the stores.',
    ...heavy,
  },
  {
    name: 'home',
    words: 'Send home',
    effect: 'send half of the people home',
    did: 'You sent half of the people home.',
    ...heavy,
  },
  {
    name: 'no ships',
    words: 'End ships',
    effect: 'end the ships for good',
    did: 'You ended the ships.',
    ...heavy,
  },
  {
    name: 'all ships',
    words: 'Keep ships',
    effect: 'No ship is ever canceled.',
    did: 'You promised every ship.',
    ...light,
  },
];

const NAMES: Partial<Record<Intervention['kind'], DeedName>> = {
  'end-ships': 'no ships',
  'keep-ships': 'all ships',
  'send-home': 'home',
  'burn-stores': 'burn',
  renew: 'renew',
  'break-machine': 'break',
  'start-storm': 'storm',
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

/** The tool that does what a question asks about, so that one deed has one name everywhere. */
export function toolFor({ intervention }: Question): DeedTool | undefined {
  const ship = intervention.kind === 'send-ship' && (intervention.people ? 'people' : 'spares');
  const name = ship || NAMES[intervention.kind];
  return DEED_TOOLS.find((tool) => tool.name === name);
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
  return all.find((one) => one.day >= today && toolFor(one)?.name === name) ?? null;
}
