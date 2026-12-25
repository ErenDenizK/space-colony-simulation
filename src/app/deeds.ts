/**
 * What a visitor can do to a colony, found at the thing that it concerns: a machine can be broken
 * or made new, and what comes from the sky is found at the sky. There is no list of disasters.
 *
 * The core decides what a deed does. Here it only gets its place and its words, as long as it
 * makes sense on the shown day.
 */

import { questionsAt, readQuestion, type Question } from '../core/colony/questions.ts';
import type { ColonyState, Experiment, Intervention, StructureKind } from '../core/colony/types.ts';
import type { PlanetFacts } from '../core/planet/physics.ts';
import type { Asked } from '../view/asking.ts';
import { statusAt } from '../view/windows.ts';
import type { Reply } from './answers.ts';
import { aboutShips } from './far.ts';
import { spokenDays } from '../core/colony/colony.ts';

/** The part of the picture that belongs to nobody, and from which ships and storms come. */
export interface Sky {
  readonly kind: 'sky';
}

export interface Deed {
  /** What a visitor chooses, as an order. */
  readonly words: string;
  readonly question: Question;
}

/** Where the spare parts of a town are made and kept. */
const STORES: ReadonlySet<StructureKind> = new Set<StructureKind>(['workshop']);

/** What a change is called for somebody who wants it now, and not in another past. */
function orderOf(intervention: Intervention): string | null {
  switch (intervention.kind) {
    case 'send-ship':
      return intervention.people
        ? `Send ${intervention.people} people`
        : `Send ${intervention.tonnes} tonnes of spares`;
    case 'end-ships':
      return 'Send no more ships';
    case 'keep-ships':
      return 'Never cancel a ship';
    case 'send-home':
      return 'Send half of the people home';
    case 'burn-stores':
      return 'Burn the spare parts';
    case 'renew':
      return 'Make it new';
    case 'break-machine':
      return 'Break it';
    case 'start-storm':
      return 'Let a storm come';
    default:
      return null;
  }
}

/** Everything that can be done to one thing on a day. Empty for people, and for what is gone. */
export function deedsFor(
  asked: Asked | Sky,
  state: ColonyState,
  experiment: Experiment,
  day: number,
): Deed[] {
  const all = questionsAt(state, experiment, day);
  const [any] = all;
  if (!any) return [];
  // The last question is the one about luck, and it stands on the step of the shown day.
  const today = all.at(-1)!.day;
  const ofKind = (...kinds: Intervention['kind'][]): (Question | null)[] =>
    all.filter(({ intervention }) => kinds.includes(intervention.kind));
  const named = (...texts: string[]): (Question | null)[] =>
    texts.map((text) => readQuestion(state, `${today}_${text}`));
  const found: (Question | null)[] = [];
  if (asked.kind === 'sky')
    found.push(...ofKind('send-ship', 'end-ships', 'keep-ships'), ...named('storm'));
  else if (asked.kind === 'structure') {
    const structure = state.structures[asked.structure]!;
    if (statusAt(structure, day) === 'ruined') return [];
    if (structure.kind === 'house') found.push(...ofKind('send-home'));
    else found.push(...named(`renew_${structure.id}`, `break_${structure.id}`));
    if (STORES.has(structure.kind)) found.push(...ofKind('burn-stores'));
  }
  const deeds = new Map<string, Deed>();
  for (const question of found) {
    const words = question && orderOf(question.intervention);
    // The same change can be found twice: about a blow of the past, and for today.
    if (words && question.day >= today) deeds.set(words, { words, question });
  }
  return [...deeds.values()];
}

/** What the sky brings on a day: a storm, and the next ship. */
export function answerOfSky(state: ColonyState, facts: PlanetFacts, day: number): Reply {
  const storm = state.environment.storms.findLast((one) => one.startDay <= day);
  const weather =
    !storm || storm.startDay > day
      ? 'No storm has come yet.'
      : storm.endDay > day
        ? `A storm has been blowing for ${spokenDays(Math.max(1, day - storm.startDay))}.`
        : `The last storm ended ${spokenDays(Math.max(1, day - storm.endDay))} ago.`;
  return { text: `${weather} ${aboutShips(state, facts, day)}`, person: null };
}
