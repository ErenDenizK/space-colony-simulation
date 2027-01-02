/**
 * Takes one event out of a past: which small change of the experiment makes it not happen.
 *
 * Everything else stays as it was up to that day, also what chance has in store. A change is as
 * small as it can be. One storm passes by, and the next one still comes. Where a thing cannot
 * just be left out, the town gets what it lacked, and `isGift` says so.
 */

import { pluralOf, structureName } from './colony.ts';
import { STRUCTURE_TYPES } from './content.ts';
import { EVENT_TYPES, isYours, nameDisease } from './events.ts';
import { WAVE, waveUpTo } from './report.ts';
import { IS_ELECTED } from './seat.ts';
import { beginningOf } from './systems/farm.ts';
import { STORED } from './systems/interventions.ts';
import { DRAWS_TOGETHER } from './systems/retreat.ts';
import { VOTES_TO_LEAVE } from './systems/society.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyEvent,
  type ColonyState,
  type Experiment,
  type ShortageKind,
  type Undo,
} from './types.ts';

export interface Undoing {
  /** The event that does not happen. For a wave, the last of it. */
  event: number;
  /** The last day that both pasts share. */
  day: number;
  /** The day of the event. Until then, luck is the same in both pasts. */
  until: number;
  intervention: Undo & { day: number };
  /** Whether the town got something that nobody had, and not only one trouble less. */
  isGift: boolean;
  /** A name for the other past, such as "Without the storm". */
  label: string;
  /** What somebody asks who takes it out, such as "Did the storm decide it?" */
  question: string;
}

/** Whoever would have died lives for at least this long. After that, luck decides again. */
const SAVED_DAYS = DAYS_PER_YEAR;
/** So long nobody asks for another vote on going home. */
const STAYS_DAYS = 3 * DAYS_PER_YEAR;

const WITH_ENOUGH: Partial<Record<ShortageKind, string>> = {
  parts: 'spare parts',
  electronics: 'electronics',
  food: 'food',
  water: 'water',
  oxygen: 'air',
  nitrogen: 'nitrogen',
};

/** "the lung fever", or other words where a line does not name it. */
function theDisease(event: ColonyEvent, otherwise: string): string {
  return nameDisease(event)?.replace(/^an? /, 'the ') ?? otherwise;
}

/**
 * How to take an event out of the past, or null where it only follows from others, or from the
 * world. Every kind of event has a case here, also one that nobody can take out. A kind without one
 * throws, because a rule that nobody can take out is a rule that nobody can judge.
 */
export function undoingOf(state: ColonyState, event: ColonyEvent): Undoing | null {
  const { day, kind } = event;
  const undo = (
    label: string,
    question: string,
    more: Omit<Partial<Undo>, 'kind' | 'what'> & { since?: number; isGift?: boolean } = {},
    what: Undo['what'] = kind as Undo['what'],
  ): Undoing | null => {
    const { since = day, isGift = false, ...rest } = more;
    // Nothing can be changed about the day of the landing.
    if (since <= STEP_DAYS) return null;
    return {
      event: event.id,
      day: since - STEP_DAYS,
      until: day,
      intervention: { day: since, kind: 'undo', what, ...rest },
      isGift,
      label,
      question,
    };
  };
  const without = (thing: string): Undoing | null =>
    undo(`Without ${thing}`, `Did ${thing} decide it?`);
  /** The undoing of what brought this about, if it is one of these kinds. */
  const behind = (...kinds: ColonyEvent['kind'][]): Undoing | null => {
    for (const cause of event.causes) {
      const other = 'event' in cause ? state.log[cause.event] : undefined;
      if (other && kinds.includes(other.kind)) return undoingOf(state, other);
    }
    return null;
  };
  if (isYours(event)) {
    // Several deeds of one day are taken out together, so they are one question.
    const first = state.log.find((one) => one.day === day && isYours(one))!;
    return first.id < event.id
      ? undoingOf(state, first)
      : undo('Without what you did', 'Did what you did decide it?', {}, 'intervention');
  }
  switch (kind) {
    case 'storm':
      return without('the storm');
    case 'flare':
      return without('the flare');
    case 'quake':
      return without('the quake');
    case 'impact':
      return without('the falling rock');
    case 'fire':
      return without('the fire');
    case 'election':
      // Only a vote turns the course. Whoever is asked to lead, or takes over, keeps to it.
      return event.text.includes(IS_ELECTED) ? without('that election') : null;
    case 'outbreak':
      return without(theDisease(event, 'the illness'));
    case 'blight': {
      const first = beginningOf(state, event);
      return first.id < event.id
        ? undoingOf(state, first)
        : without(theDisease(event, 'the crop disease'));
    }
    case 'unrest':
      // The end of a strike is told as unrest, too.
      return event.weight < 2 ? null : without('the strike');
    case 'ship-lost':
      return undo(EVENT_TYPES[kind].without![1], 'Did the loss of the ship decide it?');
    case 'support-changed':
      return event.weight === 3
        ? undo('With the ships still coming', 'Did the end of the ships decide it?')
        : undo('With the ships that did not come', 'Did the missing ships decide it?');
    case 'departure': {
      // Whoever leaves for good has voted on it.
      const voted = behind('decision');
      if (voted) return voted;
      const { length } = event.people;
      return undo(
        length === 1
          ? `With ${state.people[event.people[0]!]!.name} still there`
          : `With the ${length} who went home still there`,
        length === 1 ? 'Did it matter that one of them left?' : 'Did it matter that they left?',
      );
    }
    case 'decision':
      return event.text.startsWith(VOTES_TO_LEAVE)
        ? undo('With a vote to stay', 'Did this vote decide it?', { days: STAYS_DAYS })
        : null;
    case 'illness': {
      const { name } = state.people[event.people[0]!]!;
      return undo(
        `With ${name} in good health`,
        `Did the illness of ${name} decide it?`,
        { people: event.people.slice(0, 1), days: SAVED_DAYS },
        'death',
      );
    }
    case 'death': {
      const cause = state.people[event.people[0] ?? -1]?.end?.cause;
      const people = state.people
        .filter(
          ({ end }) =>
            end?.kind === 'died' &&
            end.cause === cause &&
            end.day >= day &&
            (end.event === event.id || event.people.length > 1) &&
            end.day <= day + SAVED_DAYS,
        )
        .map(({ id }) => id);
      if (people.length === 0) return null;
      const { name } = state.people[people[0]!]!;
      return people.length === 1
        ? undo(`With ${name} alive`, `Did the death of ${name} decide it?`, {
            people,
            days: SAVED_DAYS,
          })
        : undo(`With ${people.length} of them alive`, 'Did these deaths decide it?', {
            people,
            days: SAVED_DAYS,
          });
    }
    case 'failure': {
      const caused = behind('storm', 'quake', 'flare', 'failure');
      if (caused) return caused;
      const { structures, since } = waveUpTo(state, event);
      const [first] = event.structures;
      if (first === undefined) return null;
      const { kind: machine } = state.structures[first]!;
      return structures.length < WAVE
        ? undo(
            `With ${structureName(state.structures[first]!).toLowerCase()} in order`,
            'Did this breakdown decide it?',
            { structures: [first] },
          )
        : undo(
            `With those ${structures.length} ${pluralOf(STRUCTURE_TYPES[machine].label)} in order`,
            'Did these breakdowns decide it?',
            { structures, since, days: day - since },
          );
    }
    case 'worn-out': {
      const [first] = event.structures;
      if (first === undefined || event.weight === 0) return null;
      const { structures, since } = waveUpTo(state, event);
      const { label } = STRUCTURE_TYPES[state.structures[first]!.kind];
      const one = `a new ${label.toLowerCase()}`;
      const many = `${structures.length} new ${pluralOf(label)}`;
      return structures.length < WAVE
        ? undo(`With ${one}`, `Would ${one} have saved them?`, {
            structures: [first],
            isGift: true,
          })
        : undo(`With ${many}`, `Would ${many} have saved them?`, {
            structures,
            since,
            isGift: true,
          });
    }
    case 'abandoned':
      return event.text.startsWith(DRAWS_TOGETHER)
        ? undo('With the streets that they gave up', 'Did giving up these streets decide it?')
        : behind('failure', 'worn-out');
    case 'shortage': {
      const { shortage } = event;
      if (!shortage || !STORED.includes(shortage)) return null;
      const stored = WITH_ENOUGH[shortage]!;
      return undo(
        `With ${stored} for one more year`,
        `Would ${stored} for one more year have saved them?`,
        { shortage, isGift: true },
      );
    }
    // What the world is like, what people build and learn, and what only tells of something else.
    case 'landing':
    case 'giant':
    case 'ship-arrived':
    case 'ship-missed':
    case 'storm-ended':
    case 'climate':
    case 'season':
    case 'deposit':
    case 'built':
    case 'moved':
    case 'repaired':
    case 'cleared':
    case 'shortage-ended':
    case 'outbreak-ended':
    case 'illness-ended':
    case 'birth':
    case 'tie':
    case 'knowledge':
    case 'milestone':
    case 'rule':
    case 'intervention':
    case 'end':
      return null;
    default: {
      const forgotten: never = kind;
      throw new Error(
        `undoingOf() has no case for events of the kind "${String(forgotten)}". Say there how to take one out of the past, or that nobody can.`,
      );
    }
  }
}

/** The experiment in which it does not happen. What a visitor did is not undone, but never done. */
export function withoutIt(
  experiment: Experiment,
  { intervention, day, until }: Undoing,
): Experiment {
  const { interventions } = experiment;
  const isDeed = (one: Experiment['interventions'][number]): boolean =>
    one.kind !== 'other-luck' && Math.max(one.day, 1) > day && one.day <= until;
  return {
    ...experiment,
    interventions:
      intervention.what === 'intervention'
        ? interventions.filter((one) => !isDeed(one))
        : [...interventions, intervention],
  };
}
