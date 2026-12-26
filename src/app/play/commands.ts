/**
 * What can be done to something on a day. Every key of the page that steps in asks here.
 *
 * The core will answer this by itself with a `commandsAt` of the same shape. Until then, the deeds
 * that a visitor has today stand behind it. Whoever plugs the new one in replaces the body of
 * `commandsAt` and gives each command its weight. Nothing else knows where they come from.
 */

import type { Question } from '../../core/colony/questions.ts';
import type { ColonyState, Experiment } from '../../core/colony/types.ts';
import type { Asked } from '../../view/asking.ts';
import { deedsFor, type Sky } from '../deeds.ts';
import type { Thing } from './things.ts';
import { toolFor } from './tools.ts';

/** What a command is given to: a place, everybody, or a structure by its number. */
export type Recipient = 'sky' | 'star' | 'ground' | 'pad' | 'people' | number;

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

/** To whom a command is given by somebody who touches a thing. Null for a person and a stone. */
export function recipientOf(thing: Thing): Recipient | null {
  if (thing.kind === 'sky') return 'sky';
  return thing.kind === 'structure' ? thing.structure : null;
}

/** The commands that make sense for a recipient on a day. */
export function commandsAt(
  state: ColonyState,
  experiment: Experiment,
  day: number,
  recipient: Recipient,
): Command[] {
  const asked: Asked | Sky | null =
    typeof recipient === 'number'
      ? { kind: 'structure', structure: recipient }
      : recipient === 'sky'
        ? { kind: 'sky' }
        : null;
  if (!asked) return [];
  return (
    deedsFor(asked, state, experiment, day)
      // Whoever touches one house does not mean half of the town. The tray has that one.
      .filter(({ question }) => question.intervention.kind !== 'send-home')
      .map(({ words, question }) => {
        const tool = toolFor(question);
        return {
          words: tool?.words ?? words,
          effect: tool?.effect ?? words,
          did: tool?.did ?? question.label,
          isHeavy: tool?.isHeavy ?? false,
          question,
        };
      })
  );
}
