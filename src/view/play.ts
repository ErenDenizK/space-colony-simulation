/**
 * Children who play near the school once it is over.
 *
 * Today the groups are read from friendships and families of a day. As with the circles, nothing
 * outside of this module may count on that: one day the core may say who plays with whom.
 */

import { quarrelOf } from '../core/colony/ties.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { choiceOf } from './choice.ts';
import { TURNS } from './circles.ts';
import { statusAt } from './windows.ts';

/** Children who play with each other, always near the same school. */
export interface Playing {
  /** The same for as long as the two who have been friends for longest are in it. */
  readonly key: string;
  /** From two to five. */
  readonly members: readonly number[];
  readonly school: number;
  /** Where no star tells the hour, the one of `TURNS` turns of 24 hours in which they play. */
  readonly turn: number;
}
export type PlayingOn = (day: number) => readonly Playing[];

/** Age of those who play outside, in years: from the first one on, and below the second one. */
const PLAYS = [6, 14] as const;
/** Brothers and sisters play together if they are no more than this apart, in years. */
const SAME_AGE = 3;
const LEAST = 2;
const MOST = 5;
/** Most groups in a town. Each needs ground of its own. */
const MOST_GROUPS = 3;
/**
 * From the end of school until dusk, as shares of the day (invented). The sun goes down at 0.75.
 * Nobody calls all of them in at one moment.
 */
const HOURS = { from: 0.64, to: 0.715, late: 0.015 } as const;
/** School is over from this hour on, but those who play stay there until they come out together. */
const STAYS_FROM = 0.5;
/** Where no star tells the hour, they play for this share of their turn. */
const SHARE_OF_TURN = 0.4;

/** Reads the groups of any day. Each day is worked out only once. */
export function playingOf(state: ColonyState): PlayingOn {
  let last: { day: number; groups: readonly Playing[] } | null = null;
  return (time) => {
    const day = Math.floor(time);
    if (last?.day !== day) last = { day, groups: readGroups(state, day) };
    return last.groups;
  };
}

/** Grows groups around the oldest friendships, as `circles.ts` does. */
function readGroups(state: ColonyState, day: number): Playing[] {
  const { people, structures, ties } = state;
  const schools = structures
    .filter((one) => one.kind === 'school' && statusAt(one, day) === 'working')
    .map(({ id }) => id);
  if (schools.length === 0) return [];
  const plays = ({ arrivedDay, bornDay, end }: Person): boolean => {
    const age = (day - bornDay) / DAYS_PER_YEAR;
    return arrivedDay <= day && age >= PLAYS[0] && age < PLAYS[1] && (!end || end.day > day);
  };
  const children = people.filter(plays);
  const known = new Map(children.map(({ id }) => [id, new Set<number>()]));
  const pairs: { one: number; other: number; since: number }[] = [];
  const add = (one: number, other: number, since: number): void => {
    if (known.get(one)!.has(other) || quarrelOf(state, one, other, day)) return;
    known.get(one)!.add(other);
    known.get(other)!.add(one);
    pairs.push({ one: Math.min(one, other), other: Math.max(one, other), since });
  };
  children.forEach((child, i) => {
    for (const number of child.friends) {
      const { a, b, from, until } = ties.friendships[number]!;
      const isNow = from <= day && (until === null || until > day);
      if (isNow && known.has(a) && known.has(b)) add(a, b, from);
    }
    for (const other of children.slice(i + 1)) {
      const areSiblings = child.parents?.some((id) => other.parents?.includes(id));
      const apart = Math.abs(child.bornDay - other.bornDay) / DAYS_PER_YEAR;
      if (areSiblings && apart <= SAME_AGE)
        add(child.id, other.id, Math.max(child.bornDay, other.bornDay));
    }
  });
  pairs.sort((a, b) => a.since - b.since || a.one - b.one || a.other - b.other);

  const taken = new Set<number>();
  const groups: Playing[] = [];
  /** Whoever joins knows at least half of the others, and speaks with all of them. */
  const fits = (id: number, members: readonly number[]): boolean =>
    !taken.has(id) &&
    !members.includes(id) &&
    2 * members.filter((one) => known.get(id)!.has(one)).length >= members.length &&
    members.every((one) => !quarrelOf(state, one, id, day));
  for (const { one, other } of pairs) {
    if (groups.length >= MOST_GROUPS) break;
    if (taken.has(one) || taken.has(other)) continue;
    const members = [one, other];
    while (members.length < MOST) {
      const next = pairs.find(
        (pair) =>
          (members.includes(pair.one) && fits(pair.other, members)) ||
          (members.includes(pair.other) && fits(pair.one, members)),
      );
      if (!next) break;
      members.push(members.includes(next.one) ? next.other : next.one);
    }
    for (const id of members) taken.add(id);
    const key = `${one} ${other}`;
    const turn = new RandomStream('play', key).integer(0, TURNS - 1);
    groups.push({ key, members, school: choiceOf(one, schools), turn });
  }
  return groups;
}

/** As few as this are a group. */
const arePlaying = (children: readonly number[]): boolean => children.length >= LEAST;

/**
 * Who of a group plays now, or is still in the school and will come out to play. `able` are those
 * who can today, and `day` has its fraction. Nobody plays alone, so the last two go home together.
 */
export function gameAt(
  { turn }: Pick<Playing, 'turn'>,
  able: readonly number[],
  day: number,
  clock: number | null,
): { does: 'plays' | 'waits'; children: readonly number[] } | null {
  if (!arePlaying(able)) return null;
  if (clock === null) {
    const at = day * TURNS;
    const isTurn = Math.floor(at) % TURNS === turn && at % 1 < SHARE_OF_TURN;
    return isTurn ? { does: 'plays', children: able } : null;
  }
  if (clock <= STAYS_FROM) return null;
  if (clock <= HOURS.from) return { does: 'waits', children: able };
  const children = able.filter((child) => clock < HOURS.to + HOURS.late * ((child * 0.618034) % 1));
  return arePlaying(children) ? { does: 'plays', children } : null;
}
