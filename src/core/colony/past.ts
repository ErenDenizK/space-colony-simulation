/**
 * The past of a colony: everything that anyone can look up about a day that is over.
 *
 * The state holds it all, each entry with its date, and entries are only ever added at the end.
 * For the shared colony this is a promise. Two states of it, made by different versions of the
 * rules, must agree about every day that both have lived.
 */

import { MOST_NAMES } from './sites.ts';
import type { ColonyState, HomeShip, TiesState, Site } from './types.ts';

/** Entries that were there on a day. Older rules may not have kept such a list at all. */
function upTo<T>(list: readonly T[] | undefined, day: number, dayOf: (entry: T) => number): T[] {
  return (list ?? []).filter((entry) => dayOf(entry) <= day);
}

/** The same for a list that newer rules may fill in, because older ones did not keep it. */
function kept<T, U>(
  list: readonly T[] | undefined,
  day: number,
  dayOf: (entry: T) => number,
  shown: (entry: T) => U,
): U[] | undefined {
  return list && upTo(list, day, dayOf).map(shown);
}

/** What was open at the end of the step that ends on a day. Under old rules, nobody kept the past. */
function sitesOn(state: ColonyState, day: number): Site[] {
  const decidedBy = ({ decision }: Site): boolean =>
    typeof decision === 'number' && state.log[decision]!.day <= day;
  const later = state.structures.filter(({ builtDay }) => builtDay > day);
  return [...later, ...state.projects].filter(decidedBy).sort((a, b) => a.plot - b.plot);
}

/** What a visitor who comes on some day can learn about that day and all days before it. */
export function pastUntil(state: ColonyState, day: number): Record<string, unknown> {
  const { people } = state;
  const ties = state.ties as TiesState | undefined;
  const ship = state.ship as HomeShip | null | undefined;
  // A storm and a disease have their last day from the start, and nobody there knows it.
  const seen = Math.min(day, state.clock.day);
  const dated = <T extends { day: number }>(list: readonly T[] | undefined): T[] | undefined =>
    kept(
      list,
      day,
      (entry) => entry.day,
      (entry) => entry,
    );
  const over = (end: number | null): number | null => (end !== null && end > seen ? null : end);
  return {
    log: upTo(state.log, day, (event) => event.day),
    history: upTo(state.history, day, (sample) => sample.day),
    storms: upTo(state.environment.storms, day, (storm) => storm.startDay).map((storm) => ({
      ...storm,
      endDay: over(storm.endDay),
    })),
    quakes: dated(state.environment.quakes),
    flares: dated(state.environment.flares),
    fields: dated(state.site.fields),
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
      trades: kept(
        person.trades,
        day,
        (trade) => trade.day,
        (trade) => trade,
      ),
      partners: upTo(person.partners, day, (bond) => bond.from).map((bond) =>
        bond.until !== null && bond.until > day ? { ...bond, until: null, end: null } : bond,
      ),
      alone: kept(
        person.alone,
        day,
        ({ since }) => since,
        ({ since, until }) => ({ since, until: over(until) }),
      ),
      end: person.end && person.end.day <= day ? person.end : null,
    })),
    structures: upTo(state.structures, day, (structure) => structure.builtDay).map(
      ({ id, kind, number, builtDay, clearedDay, raft, cell, sunkDay, timeline, ...site }) => ({
        id,
        kind,
        number,
        plot: site.plot,
        decision: site.decision,
        begunDay: site.begunDay,
        builtDay,
        doneDay: site.doneDay,
        lead: site.lead,
        crew: site.crew,
        // A step later, a large crew is forgotten, and nobody promises more than what stays.
        spells:
          builtDay === seen && site.crew > MOST_NAMES
            ? site.spells.filter(({ person }) => person === site.lead)
            : site.spells,
        growth: site.growth,
        clearedDay: over(clearedDay),
        raft,
        cell,
        sunkDay: over(sunkDay),
        timeline: upTo(timeline, day, (change) => change.day),
      }),
    ),
    sites: sitesOn(state, seen).map(({ kind, plot, number, decision, begunDay, growth }) => ({
      kind,
      plot,
      number,
      decision,
      begunDay: begunDay !== null && begunDay < seen ? begunDay : null,
      // A mark without new work only says that nobody came, which is known when the next one comes.
      growth: growth?.filter(
        ({ day: on, labor }, i) => on <= seen && labor > (growth[i - 1]?.labor ?? 0),
      ),
    })),
    aboard: kept(
      ship?.days,
      day,
      (one) => one.day,
      (one) => one,
    ),
    halts: kept(
      ship?.halts,
      day,
      ({ from }) => from,
      ({ until, ...halt }) => ({ ...halt, until: over(until) }),
    ),
    rules: upTo(state.rules, day, (rule) => rule.since).map(({ kind, since, event, until }) => ({
      kind,
      since,
      event,
      until: over(until),
    })),
    friendships: kept(
      ties?.friendships,
      day,
      ({ from }) => from,
      ({ a, b, ground, from, until }) => ({ a, b, ground, from, until: over(until) }),
    ),
    quarrels: kept(
      ties?.quarrels,
      day,
      ({ since }) => since,
      ({ until, ...quarrel }) => ({ ...quarrel, until: over(until) }),
    ),
    blights: kept(
      state.farm.past,
      day,
      ({ startDay }) => startDay,
      ({ endDay, ...blight }) => ({ ...blight, endDay: over(endDay) }),
    ),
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
