/**
 * Takes one event out of a past: which small change of the experiment makes it not happen.
 *
 * Everything else stays as it was up to that day, also what chance has in store. A change is as
 * small as it can be. One storm passes by, and the next one still comes. Where a thing cannot
 * just be left out, the town gets what it lacked, and `isGift` says so.
 */

import { pluralOf, structureName } from './colony.ts';
import { STRUCTURE_TYPES } from './content.ts';
import { EVENT_TYPES, isYours } from './events.ts';
import { WAVE, waveUpTo } from './report.ts';
import { beginningOf } from './systems/farm.ts';
import { STORED } from './systems/interventions.ts';
import { DRAWS_TOGETHER } from './systems/retreat.ts';
import { VOTES_TO_LEAVE } from './systems/society.ts';
import {
  DAYS_PER_YEAR,
  STEP_DAYS,
  type ColonyEvent,
  type ColonyState,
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

/** How to take an event out of the past, or null where it only follows from others, or from the world. */
export function undoingOf(state: ColonyState, event: ColonyEvent): Undoing | null {
  if (isYours(event)) return null;
  const { day, kind } = event;
  const undo = (
    label: string,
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
    };
  };
  /** The undoing of what brought this about, if it is one of these kinds. */
  const behind = (...kinds: ColonyEvent['kind'][]): Undoing | null => {
    for (const cause of event.causes) {
      const other = 'event' in cause ? state.log[cause.event] : undefined;
      if (other && kinds.includes(other.kind)) return undoingOf(state, other);
    }
    return null;
  };
  switch (kind) {
    case 'storm':
    case 'flare':
    case 'quake':
    case 'impact':
    case 'outbreak':
    case 'ship-lost':
      return undo(EVENT_TYPES[kind].without![1]);
    case 'blight': {
      const first = beginningOf(state, event);
      return first.id < event.id ? undoingOf(state, first) : undo(EVENT_TYPES[kind].without![1]);
    }
    case 'support-changed':
      return undo('With the money for the ships');
    case 'fire':
      return undo('Without the fire');
    case 'unrest':
      // The end of a strike is told as unrest, too.
      return event.weight < 2 ? null : undo('Without the strike');
    case 'election':
      return undo('Without that election');
    case 'departure':
      // Whoever leaves for good has voted on it.
      return behind('decision') ?? undo('With those who went home');
    case 'decision':
      return event.text.startsWith(VOTES_TO_LEAVE)
        ? undo('With a vote to stay', { days: STAYS_DAYS })
        : null;
    case 'illness':
      return undo(
        `With ${state.people[event.people[0]!]!.name}`,
        { people: event.people.slice(0, 1), days: SAVED_DAYS },
        'death',
      );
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
      return undo(
        people.length === 1 ? `With ${state.people[people[0]!]!.name}` : 'With those who died',
        { people, days: SAVED_DAYS },
      );
    }
    case 'failure': {
      const caused = behind('storm', 'quake', 'flare', 'failure');
      if (caused) return caused;
      const { structures, since } = waveUpTo(state, event);
      const [first] = event.structures;
      if (first === undefined) return null;
      const { kind: machine } = state.structures[first]!;
      return structures.length < WAVE
        ? undo(`Without the breakdown of ${structureName(state.structures[first]!)}`, {
            structures: [first],
          })
        : undo(`Without the breakdowns of ${pluralOf(STRUCTURE_TYPES[machine].label)}`, {
            structures,
            since,
            days: day - since,
          });
    }
    case 'worn-out': {
      const [first] = event.structures;
      if (first === undefined || event.weight === 0) return null;
      const { structures, since } = waveUpTo(state, event);
      const { label } = STRUCTURE_TYPES[state.structures[first]!.kind];
      return structures.length < WAVE
        ? undo(`With a new ${label.toLowerCase()}`, { structures: [first], isGift: true })
        : undo(`With new ${pluralOf(label)}`, { structures, since, isGift: true });
    }
    case 'abandoned':
      return event.text.startsWith(DRAWS_TOGETHER)
        ? undo('With the streets that they gave up')
        : behind('failure', 'worn-out');
    case 'shortage': {
      const { shortage } = event;
      if (!shortage || !STORED.includes(shortage)) return null;
      const label = `With ${WITH_ENOUGH[shortage]} for one more year`;
      return undo(label, { shortage, isGift: true });
    }
    default:
      return null;
  }
}
