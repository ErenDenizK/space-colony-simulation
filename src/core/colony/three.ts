/**
 * Three people of a town whom somebody meets again on every visit.
 *
 * They are found in what has happened to people and between them: who was asked to lead, who stood
 * against them, and whoever their lives are tied to. They stay for as long as they live there.
 * Somebody else takes the place of one who dies or leaves, on that day, because of what they were
 * to the one who has gone or are to the other two.
 *
 * The record alone decides, and only what had happened by then. So the same three are found at
 * every visit, by everybody, and nothing has to be kept. No system reads this.
 */

import { tiesOf } from './ties.ts';
import { turnsUntil, type Turn, type TurnKind } from './turns.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from './types.ts';

/** The places are filled by this day, also in a town where nobody has disagreed yet. */
export const ALL_KNOWN_BY_DAY = 160;
/** What happens to somebody is a story of its own from this worth on (invented). */
const A_STORY = 3;
/** For so many years, a place is safe once there was a story to tell (invented). */
const SAFE_YEARS = 3;
/** After that, it goes to one whose story weighs so much more today (invented). */
const MUCH_MORE = 2;
/** Whoever had nobody for a shorter time than this had only just arrived. */
const LONELY_DAYS = 300;
/** Every building that somebody led and every child is a little of a story, and ten are not ten. */
const SMALL_KINDS: ReadonlySet<TurnKind> = new Set([
  'builds',
  'mends',
  'couple',
  'parent',
  'refuses',
  'yields',
  'gets',
  'leads-again',
  'well',
]);
/** Nobody younger than this gets a place: what there is to tell of them are the lives of others. */
const LEAST_AGE = 16;
/** After this many years, something that happened makes only half as much of a story. */
const HALF_TOLD_YEARS = 5;

/** How much of a story it makes for the one to whom it happens (invented). */
const WORTH: Record<TurnKind, number> = {
  leads: 4,
  'leads-again': 1,
  unseated: 3.5,
  asks: 4.5,
  refuses: 0.5,
  gets: 2,
  yields: 0.5,
  'was-right': 5,
  'was-wrong': 4,
  loses: 4,
  'sees-off': 3,
  silent: 4,
  'speaks-again': 4,
  alone: 4,
  couple: 1,
  parent: 1,
  ill: 2,
  well: 1,
  stays: 4,
  'gives-bed': 2,
  rule: 4,
  mends: 1,
  builds: 0.5,
  dies: 0,
  'goes-home': 0,
};
/** What it adds to be tied to one of the other two, or to the one whose place is free (invented). */
const TIED = { family: 4, friend: 1.5, dispute: 4, silence: 5 } as const;
/** Of a loss, only what somebody was to them counts in full. */
const LOSS_WORTH = { partner: 1, child: 1.2, parent: 0.8, sibling: 0.5, friend: 0.25 } as const;

/** What binds somebody to another, the strongest first. */
export type Bond =
  | { readonly kind: 'family' | 'friend'; readonly to: number }
  | { readonly kind: 'dispute'; readonly to: number; readonly event: number }
  | { readonly kind: 'silence'; readonly to: number; readonly over: number };

export interface Place {
  readonly person: number;
  /** The day from which on one hears of them. */
  readonly since: number;
  /** Whose place they took, or null for the first three. */
  readonly after: number | null;
  /** What binds them to the one before them or to one of the other two, or null for nothing. */
  readonly bond: Bond | null;
  /** The day on which they gave it up, or null: they died, left, or one heard no more of them. */
  readonly until: number | null;
}

const isThere = ({ arrivedDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && (end === null || end.day > day);

function weightOfReason(why: string): number {
  if (/ had to repair /.test(why)) return 0.5;
  return / died | lies ill/.test(why) ? 1.2 : 0.9;
}

function worthOf(turn: Turn, on: number): number {
  const worth = WORTH[turn.kind];
  if (turn.kind === 'loses' || turn.kind === 'sees-off') return worth * LOSS_WORTH[turn.relation];
  // Everybody repairs something one day. Whoever asks for a child or for somebody dead has a story.
  if (turn.kind === 'asks') return worth * weightOfReason(turn.dispute.why);
  if (turn.kind !== 'alone') return worth;
  return Math.min(turn.until ?? on, on) - turn.day < LONELY_DAYS ? 1 : worth;
}

/** What one person is to another on a day, as far as it makes a story. */
export function bondBetween(
  state: ColonyState,
  turns: readonly Turn[],
  person: number,
  other: number,
  day: number,
): Bond | null {
  const silence = turns.findLast(
    (turn) =>
      (turn.kind === 'silent' || turn.kind === 'speaks-again') &&
      turn.person === person &&
      turn.whom === other &&
      turn.day <= day,
  );
  if (silence?.kind === 'silent') return { kind: 'silence', to: other, over: silence.over };
  // Somebody who has gone is asked about as of the last day on which they were there.
  const end = state.people[other]!.end;
  const on = end && end.day <= day ? end.day - 1 : day;
  const tie = tiesOf(state, person, on).find((one) => one.person === other);
  if (tie && tie.relation !== 'friend') return { kind: 'family', to: other };
  const dispute = turns.findLast(
    (turn) =>
      (turn.kind === 'asks' || turn.kind === 'refuses') &&
      turn.person === person &&
      turn.day <= day &&
      (turn.dispute.opponent === other || turn.dispute.leader === other),
  );
  if (dispute && (dispute.kind === 'asks' || dispute.kind === 'refuses'))
    return { kind: 'dispute', to: other, event: dispute.dispute.event };
  return tie ? { kind: 'friend', to: other } : null;
}

function grouped<Key, One>(all: readonly One[], keyOf: (one: One) => Key): Map<Key, One[]> {
  const groups = new Map<Key, One[]>();
  for (const one of all) {
    const key = keyOf(one);
    const group = groups.get(key);
    if (group) group.push(one);
    else groups.set(key, [one]);
  }
  return groups;
}

/** Everybody who has had a place up to a day, in the order in which one heard of them. */
export function placesUntil(
  state: ColonyState,
  day: number,
  turns: readonly Turn[] = turnsUntil(state, day),
): Place[] {
  const places: { -readonly [K in keyof Place]: Place[K] }[] = [];
  const byPerson = grouped(turns, ({ person }) => person);
  const seated = (): typeof places => places.filter(({ until }) => until === null);
  const isFree = (id: number): boolean => places.every(({ person }) => person !== id);
  /** Places that somebody has left and nobody has taken, by who had them. */
  const empty: number[] = [];

  /** What has happened to somebody, the older the less. Of small things, only the best one counts. */
  const storyOf = (person: number, on: number): number => {
    let [sum, small] = [0, 0];
    for (const turn of byPerson.get(person) ?? []) {
      if (turn.day > on) break;
      const worth = worthOf(turn, on) / (1 + (on - turn.day) / (HALF_TOLD_YEARS * DAYS_PER_YEAR));
      if (SMALL_KINDS.has(turn.kind)) small = Math.max(small, worth);
      else sum += worth;
    }
    return sum + small;
  };
  const take = (person: number, since: number, after: number | null): void => {
    const others = [...(after === null ? [] : [after]), ...seated().map((one) => one.person)];
    const bonds = others
      .map((other) => bondBetween(state, turns, person, other, since))
      .filter((bond) => bond !== null)
      .sort((a, b) => TIED[b.kind] - TIED[a.kind]);
    places.push({ person, since, after, bond: bonds[0] ?? null, until: null });
  };
  /** The one whose life makes the most of a story with those of the others. */
  const findOne = (on: number, after: number | null): number | null => {
    const others = [...(after === null ? [] : [after]), ...seated().map((one) => one.person)];
    let best: number | null = null;
    let most = -1;
    // Whoever nothing has happened to is tied to the others, or has no place here.
    const near = others.flatMap((id) => {
      const end = state.people[id]!.end;
      return tiesOf(state, id, end && end.day <= on ? end.day - 1 : on).map((tie) => tie.person);
    });
    for (const id of new Set([...byPerson.keys(), ...near].sort((a, b) => a - b))) {
      const person = state.people[id]!;
      const isGrown = on - person.bornDay >= LEAST_AGE * DAYS_PER_YEAR;
      if (!isFree(id) || !isGrown || !isThere(person, on)) continue;
      let worth = storyOf(id, on);
      if (worth + others.length * TIED.silence <= most) continue;
      for (const other of others) {
        const bond = bondBetween(state, turns, id, other, on);
        // To be close to somebody is no story yet.
        if (bond) worth += TIED[bond.kind] * (worth < A_STORY ? 0.5 : 1);
      }
      if (worth > most) [best, most] = [id, worth];
    }
    return best;
  };
  const fill = (on: number): void => {
    while (seated().length < 3) {
      const after = empty[0] ?? null;
      const person = findOne(on, after);
      if (person === null) return;
      empty.shift();
      take(person, on, after);
    }
  };

  let leader: number | null = null;
  /** Gives the place of somebody of whom one hears little to one to whom something happened today. */
  const makeRoom = (today: number): void => {
    const news = byDay.get(today) ?? [];
    for (const turn of news) if (turn.kind === 'leads') leader = turn.person;
    const others = (one: Place): Place[] => seated().filter((other) => other !== one);
    const [best] = news
      .filter(({ person, kind }) => isFree(person) && kind !== 'dies' && kind !== 'goes-home')
      // A wish is more than nothing, where somebody has no story at all.
      .filter((turn) => turn.kind === 'asks' || worthOf(turn, today) >= A_STORY)
      .filter(({ person: id }) => {
        const person = state.people[id]!;
        return isThere(person, today) && today - person.bornDay >= LEAST_AGE * DAYS_PER_YEAR;
      })
      .sort((a, b) => storyOf(b.person, today) - storyOf(a.person, today) || a.person - b.person);
    if (!best) return;
    const worth = storyOf(best.person, today);
    const [quiet] = seated()
      .filter((place) => {
        const { person, since } = place;
        if (person === leader) return false;
        const isSafe = (byPerson.get(person) ?? []).some(
          (turn) =>
            turn.day <= today &&
            worthOf(turn, today) >= A_STORY &&
            today - Math.max(turn.day, since) < SAFE_YEARS * DAYS_PER_YEAR,
        );
        if (isSafe || storyOf(person, today) * MUCH_MORE > worth) return false;
        // Whoever leads from today on has to do with everybody.
        return (
          best.kind === 'leads' ||
          others(place).some(
            (one) => bondBetween(state, turns, best.person, one.person, today) !== null,
          )
        );
      })
      .sort((a, b) => storyOf(a.person, today) - storyOf(b.person, today));
    if (!quiet) return;
    quiet.until = today;
    take(best.person, today, quiet.person);
  };

  const days = [...new Set([...turns.map((turn) => turn.day), ALL_KNOWN_BY_DAY])]
    .filter((one) => one <= day)
    .sort((a, b) => a - b);
  const byDay = grouped(turns, ({ day: on }) => on);
  for (const today of days) {
    for (const place of seated()) {
      const end = state.people[place.person]!.end;
      if (!end || end.day > today) continue;
      place.until = end.day;
      empty.push(place.person);
    }
    if (today >= ALL_KNOWN_BY_DAY) {
      if (seated().length < 3) fill(today);
      makeRoom(today);
      continue;
    }
    // In the first weeks, one hears of them one after the other: who leads, and who disagrees.
    for (const turn of byDay.get(today) ?? []) {
      if (turn.kind === 'leads') leader = turn.person;
      const isOne =
        turn.kind === 'leads' || (worthOf(turn, today) >= A_STORY && turn.kind !== 'loses');
      if (!isOne || seated().length >= 3 || !isFree(turn.person)) continue;
      if (isThere(state.people[turn.person]!, today)) take(turn.person, today, null);
    }
  }
  return places;
}
