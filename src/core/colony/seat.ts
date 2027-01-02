/**
 * Whom people look to, and why.
 *
 * Nobody has a talent for leading, and no lot is drawn. Somebody has friends and a family, helped
 * when it counted, or was right when the leader was not. All of that is in the record, so a
 * visitor can follow it back. `systems/seat.ts` writes it down and hands the seat over.
 */

import { ageYears, countOf, listOf, living, record } from './colony.ts';
import { tiesOf } from './ties.ts';
import {
  DAYS_PER_YEAR,
  type ColonyContext,
  type ColonyState,
  type EventCause,
  type Person,
} from './types.ts';

/** Until then, the town is led by whoever was asked at the landing. */
export const FIRST_VOTE_DAY = 5 * DAYS_PER_YEAR;
/** Below this, people talk things over at one table. */
export const SMALLEST_ELECTORATE = 12;
/** How the log says that somebody won a vote, and was not only asked. */
export const IS_ELECTED = ' is elected to lead the council ';
/** After this time, nobody thinks of a good or a bad turn any more (invented). */
export const REMEMBERED_DAYS = 3 * DAYS_PER_YEAR;
/**
 * What something counts for those whom it touched only as it touched the whole town, next to 1 for
 * those who felt it themselves (invented). With `INERTIA`, it says that a town forgives one
 * mistake, and not two within a year.
 */
const SHARE_OF_ALL = 0.15;
/** What whoever leads already has ahead of anybody else (invented). */
const INERTIA = 0.35;
const GROWN_UP = 16;
const YOUNGEST_LEADER = 28;
const OLDEST_LEADER = 74;

/** Those who can have a say. */
export function grownUps(state: ColonyState): Person[] {
  return living(state).filter((person) => ageYears(state, person) >= GROWN_UP);
}

/** Those who are of an age to lead. */
export function candidates(state: ColonyState): Person[] {
  return living(state).filter((person) => {
    const age = ageYears(state, person);
    return age >= YOUNGEST_LEADER && age <= OLDEST_LEADER;
  });
}

/**
 * How much everybody thinks of a person: what they are to each other, what this person did for
 * them, and what they hold against them. Whoever is close to somebody does not join in when the
 * whole town complains.
 */
export function regardFor(state: ColonyState, person: Person): (other: Person) => number {
  const ties = new Map(
    tiesOf(state, person.id).map((tie) => [tie.person, tie.speaking ? tie.strength : -1]),
  );
  for (const id of person.quarrels) {
    const { a, b, until } = state.ties.quarrels[id]!;
    if (until === null) ties.set(a === person.id ? b : a, -1);
  }
  const marks = state.society.council.marks
    .filter((mark) => mark.person === person.id)
    .map((mark) => ({
      ...mark,
      by: new Set(mark.by),
      weight: Math.max(0, 1 - (state.clock.day - mark.day) / REMEMBERED_DAYS),
    }));
  return (other) => {
    const tie = ties.get(other.id) ?? 0;
    let sum = tie;
    for (const { isGood, by, isForAll, weight } of marks) {
      const isTouched = by.has(other.id);
      if (!isGood && !isTouched && tie > 0) continue;
      const share = isTouched ? 1 : isForAll ? SHARE_OF_ALL : 0;
      sum += (isGood ? share : -share) * weight;
    }
    return sum;
  };
}

/** How much a whole town looks to a person. */
export function standingOf(state: ColonyState, person: Person, voters: readonly Person[]): number {
  const regard = regardFor(state, person);
  return voters.reduce((sum, voter) => (voter === person ? sum : sum + regard(voter)), 0);
}

/** Those to whom most people look, the first one first. */
export function mostLookedTo(state: ColonyState, field: readonly Person[]): Person[] {
  const voters = grownUps(state);
  return field
    .map((person) => ({ person, standing: standingOf(state, person, voters) }))
    .sort((a, b) => b.standing - a.standing || a.person.id - b.person.id)
    .map(({ person }) => person);
}

/** How many would rather be led by somebody else than by whoever leads now. */
export function voicesFor(
  state: ColonyState,
  rival: Person,
  leader: Person,
  voters: readonly Person[],
): number {
  const [forRival, forLeader] = [regardFor(state, rival), regardFor(state, leader)];
  return voters.filter((voter) => {
    if (voter === rival) return true;
    return voter !== leader && forRival(voter) > forLeader(voter) + INERTIA;
  }).length;
}

/** Why people look to somebody: what this person did for them, and who is close to them. */
export function whyThem(state: ColonyState, person: Person): EventCause[] {
  const deeds = state.society.council.marks
    .filter((mark) => mark.person === person.id && mark.isGood)
    .slice(-2)
    .map(({ event }) => ({ event }));
  const close = tiesOf(state, person.id)
    .map((tie) => state.people[tie.person]!)
    .filter((other) => ageYears(state, other) >= GROWN_UP);
  if (close.length === 0) return deeds;
  const names = close.slice(0, 3).map(({ name }) => name);
  const others = close.length - names.length;
  const who = listOf([...names, ...(others > 0 ? [countOf(others, 'other')] : [])]);
  return [...deeds, { fact: `Close to ${person.name}: ${who}.` }];
}

/**
 * The town asks whomever most people look to. Nobody has promised anything, so the course stays
 * as it is until the first vote.
 */
export function askSomebody({ state }: ColonyContext, causes: EventCause[]): void {
  const { council } = state.society;
  council.leader = null;
  const field = candidates(state);
  if (living(state).length < SMALLEST_ELECTORATE) return;
  const [person] = mostLookedTo(state, field.length > 0 ? field : grownUps(state));
  if (!person) return;
  council.leader = person.id;
  record(state, {
    kind: 'election',
    weight: 1,
    text: `The others ask ${person.name} to lead the council. ${person.female ? 'She' : 'He'} is the one they look to.`,
    causes: [...causes, ...whyThem(state, person)],
    people: [person.id],
  });
}
