/**
 * The past of a colony: everything that anyone can look up about a day that is over.
 *
 * The state holds it all, each entry with its date, and entries are only ever added at the end.
 * For the shared colony this is a promise. Two states of it, made by different versions of the
 * rules, must agree about every day that both have lived.
 */

import type { ColonyState } from './types.ts';

/** Entries that were there on a day. Older rules may not have kept such a list at all. */
function upTo<T>(list: readonly T[] | undefined, day: number, dayOf: (entry: T) => number): T[] {
  return (list ?? []).filter((entry) => dayOf(entry) <= day);
}

/** What a visitor who comes on some day can learn about that day and all days before it. */
export function pastUntil(state: ColonyState, day: number): Record<string, unknown> {
  const { people } = state;
  return {
    log: upTo(state.log, day, (event) => event.day),
    history: upTo(state.history, day, (sample) => sample.day),
    storms: upTo(state.environment.storms, day, (storm) => storm.startDay),
    people: upTo(people, day, (person) => person.arrivedDay).map((person) => ({
      id: person.id,
      name: person.name,
      female: person.female,
      bornDay: person.bornDay,
      arrivedDay: person.arrivedDay,
      bornHere: person.bornHere,
      parents: person.parents,
      children: upTo(person.children, day, (child) => people[child]?.arrivedDay ?? 0),
      homes: upTo(person.homes, day, (home) => home.day),
      partners: upTo(person.partners, day, (bond) => bond.from).map((bond) =>
        bond.until !== null && bond.until > day ? { ...bond, until: null, end: null } : bond,
      ),
      end: person.end && person.end.day <= day ? person.end : null,
    })),
    structures: upTo(state.structures, day, (structure) => structure.builtDay).map(
      ({ id, kind, number, builtDay, timeline }) => ({
        id,
        kind,
        number,
        builtDay,
        timeline: upTo(timeline, day, (change) => change.day),
      }),
    ),
    rules: upTo(state.rules, day, (rule) => rule.since).map(({ kind, since, event, until }) => ({
      kind,
      since,
      event,
      until: until !== null && until > day ? null : until,
    })),
    outcome: state.outcome && state.outcome.day <= day ? state.outcome : null,
  };
}

/** Where a value differs from what it was, or null. Newer rules may add fields, but no entries. */
function difference(was: unknown, is: unknown, path: string): string | null {
  if (was === undefined) return null;
  if (typeof was !== 'object' || was === null) return was === is ? null : path;
  if (typeof is !== 'object' || is === null) return path;
  if (Array.isArray(was) && was.length !== (is as unknown[]).length) return `${path}.length`;
  for (const [key, value] of Object.entries(was)) {
    const found = difference(value, (is as Record<string, unknown>)[key], `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

/**
 * Compares a colony with what it was earlier. Says where the later state tells the past in
 * another way, for example `log.12.text`, or returns null if everything still holds.
 */
export function changedPast(earlier: ColonyState, later: ColonyState): string | null {
  const { day } = earlier.clock;
  if (later.clock.day < day) return 'clock';
  return difference(pastUntil(earlier, day), pastUntil(later, day), '')?.slice(1) ?? null;
}
