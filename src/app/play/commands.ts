/**
 * What can be done to something on a day. Every key of a card that steps in asks here. The core
 * says what makes sense (`commandsAt`), and the tools say it in few words.
 */

import type { Question } from '../../core/colony/questions.ts';
import type { ColonyState, Experiment } from '../../core/colony/types.ts';
import type { Thing } from './things.ts';
import { ordersAt, toolFor, type Recipient } from './tools.ts';

export interface Command {
  /** What stands on its key. */
  readonly words: string;
  /** What it does, for whoever has not used it yet. After "Hold to" for a heavy one. */
  readonly effect: string;
  /** What is said once it has happened. */
  readonly did: string;
  /** Whether it takes away what nobody can make good. Then its key has to be held. */
  readonly isHeavy: boolean;
  readonly question: Question;
}

/** To whom a command is given by somebody who touches a thing. Nobody can be told what to do. */
export function recipientsOf(thing: Thing): readonly Recipient[] {
  if (thing.kind === 'structure') return [thing.structure];
  // Storms, flares, and ships all come from above.
  return thing.kind === 'sky' ? ['sky', 'star', 'pad'] : [];
}

/** The commands that make sense for a thing on a day. */
export function commandsFor(
  thing: Thing,
  state: ColonyState,
  experiment: Experiment,
  day: number,
): Command[] {
  return recipientsOf(thing)
    .flatMap((at) => ordersAt(at, state, experiment, day))
    .flatMap((question) => {
      const tool = toolFor(question);
      if (!tool) return [];
      const { words, effect, did, isHeavy } = tool;
      return [{ words, effect, did, isHeavy, question }];
    });
}
