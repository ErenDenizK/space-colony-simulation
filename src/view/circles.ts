/**
 * Circles: people who meet, always at the same place and hour.
 *
 * Today they are read from the friendships and families of a day. Nothing outside of this module may
 * count on that, on how many people a circle has, or on whether it meets outside. One day the core
 * may say who eats at which table in the evening, and then only `circlesOf` changes.
 */

import { tiesOf } from '../core/colony/ties.ts';
import { DAYS_PER_YEAR, type ColonyState, type Person } from '../core/colony/types.ts';
import { RandomStream } from '../core/random.ts';
import { GROWN } from './stance.ts';

/** Where a circle meets that stays outside. A town without such a place gives it the next one. */
export const OUTSIDE = ['door', 'yard', 'rail', 'square'] as const;
export type Outside = (typeof OUTSIDE)[number];

/** People who meet, always at the same place and hour. Somebody who eats alone is one as well. */
export interface Circle {
  /** The same for as long as it is the same circle. */
  readonly key: string;
  /** From one to ten, in the order in which they stand or sit, from the left to the right. */
  readonly members: readonly number[];
  /** Before whose door they meet, if they do so before a door. */
  readonly host: number;
  /** A place outside, or the structure in which their table is. */
  readonly at: Outside | { readonly inside: number };
  /** From when to when, as shares of the day. */
  readonly hours: { readonly from: number; readonly to: number };
  /** Where no star tells the hour, the one of `TURNS` turns of 24 hours in which they meet. */
  readonly turn: number;
}
/**
 * All circles of a day. Those that have been there for longer come first. `clock` is null where no
 * star tells the hour. There they take turns, so there are more of them.
 */
export type CirclesOn = (day: number, clock: number | null) => readonly Circle[];

/**
 * Where no star tells the hour, 24 hours have so many turns in which circles meet. The record holds
 * no shifts, so this is invented, as are the hours of an evening.
 */
export const TURNS = 3;
/** They stay for so long after their turn, in days, until the next ones have come from far away. */
const STAYS_ON = 0.2;

/** Whether a circle is together at this hour of a world with days. */
export const isEveningOf = (
  { hours: { from, to } }: Pick<Circle, 'hours'>,
  clock: number,
): boolean => clock > from && clock < to;

/**
 * The circles of a day that are together at a moment, if `canCome` says that they can. `day` has its
 * fraction. Where no star tells the hour, they take turns around the clock. If nobody can come after
 * them, they stay for a second turn, but never for a third one: everybody goes home some time.
 */
export function meetingAt(
  circles: readonly Circle[],
  day: number,
  clock: number | null,
  canCome: (circle: Circle) => boolean,
): readonly Circle[] {
  if (clock !== null) return circles.filter((one) => isEveningOf(one, clock) && canCome(one));
  const able = circles.filter(canCome);
  const inTurn = (at: number): readonly Circle[] => {
    const own = (count: number): readonly Circle[] =>
      able.filter(({ turn }) => turn === ((count % TURNS) + TURNS) % TURNS);
    const count = Math.floor(at * TURNS);
    const now = own(count);
    return now.length > 0 ? now : own(count - 1);
  };
  const now = new Set([...inTurn(day), ...inTurn(day - STAYS_ON)]);
  return able.filter((one) => now.has(one));
}

/** As few as this show that they belong together. A smaller table has to be whole. */
export const enoughOf = ({ members }: Pick<Circle, 'members'>): number =>
  Math.min(LEAST, members.length);

/** People in a circle that is read from friendships. */
const LEAST = 3;
const MOST = 5;
/**
 * In most towns, nearly everybody is in some circle. If all of them met on every evening, no window
 * would be lit. So there is one circle for so many people who live here, and nobody says anything
 * about the evenings of the others (invented). Where they take turns, as many are out at one time.
 */
const LIVING_FOR_EACH = 30;
/**
 * When such a circle begins and ends, as shares of the day (invented). People sit on the bench from
 * 0.66 on, and a large page stands still at 0.68 or 0.77.
 */
const BEGINS = [0.66, 0.675] as const;
const ENDS = [0.84, 0.92] as const;

/** Two who matter to each other, seen from one of them. */
interface Known {
  readonly other: number;
  /** Day from which on both were grown up and knew each other. */
  readonly since: number;
  readonly isPartner: boolean;
  readonly isFriend: boolean;
}

/** Reads the circles of any day from who matters to whom. Each day is worked out only once. */
export function circlesOf(state: ColonyState): CirclesOn {
  let last: { day: number; turns: number; circles: readonly Circle[] } | null = null;
  return (day, clock) => {
    const turns = clock === null ? TURNS : 1;
    if (last?.day !== day || last.turns !== turns)
      last = { day, turns, circles: readCircles(state, day, turns) };
    return last.circles;
  };
}

const isHere = ({ arrivedDay, bornDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && bornDay <= day && (!end || end.day > day);
const isGrown = (person: Person, day: number): boolean =>
  isHere(person, day) && day - person.bornDay >= GROWN * DAYS_PER_YEAR;

/**
 * Grows circles around the oldest friendships, the oldest one first. So a new tie changes nothing
 * about those who have met for years, and somebody who is gone leaves only their own circle smaller.
 */
function readCircles(state: ColonyState, day: number, turns: number): Circle[] {
  const { people } = state;
  const known = new Map<number, Map<number, Known>>();
  /** Those who do not speak to each other, by both. */
  const silent = new Set<string>();
  let living = 0;
  const friends: { one: number; other: number; since: number }[] = [];
  for (const person of people) {
    if (!isHere(person, day)) continue;
    living += 1;
    if (!isGrown(person, day)) continue;
    const { id } = person;
    const own = new Map<number, Known>();
    for (const { person: other, relation, since, speaking } of tiesOf(state, id, day)) {
      if (!speaking || !isGrown(people[other]!, day)) continue;
      const grown = Math.max(person.bornDay, people[other]!.bornDay) + GROWN * DAYS_PER_YEAR;
      const [isPartner, isFriend] = [relation === 'partner', relation === 'friend'];
      const tie = { other, since: Math.max(since, grown), isPartner, isFriend };
      own.set(other, tie);
      if (isFriend && id < other) friends.push({ one: id, other, since: tie.since });
    }
    known.set(id, own);
    for (const number of person.quarrels) {
      const { a, b, since, until } = state.ties.quarrels[number]!;
      if (since <= day && (until === null || until > day)) silent.add(`${a} ${b}`);
    }
  }
  friends.sort((a, b) => a.since - b.since || a.one - b.one || a.other - b.other);

  const speak = (one: number, other: number): boolean =>
    !silent.has(`${one} ${other}`) && !silent.has(`${other} ${one}`);
  const tiesIn = (one: number, members: readonly number[]): number =>
    members.filter((other) => known.get(one)!.has(other)).length;
  /** Whether each of some people knows at least half of the others, and all of them speak. */
  const isCircle = (members: readonly number[]): boolean =>
    members.every(
      (one, i) =>
        2 * tiesIn(one, members) >= members.length - 1 &&
        members.slice(i + 1).every((other) => speak(one, other)),
    );

  const taken = new Set<number>();
  const circles: Circle[] = [];
  for (const { one, other } of friends) {
    if (circles.length * LIVING_FOR_EACH >= living * turns) break;
    if (taken.has(one) || taken.has(other)) continue;
    const members = [one, other];
    while (members.length < MOST) {
      const next = nextFor(members, known, (id) => !taken.has(id) && isCircle([...members, id]));
      if (next === null) break;
      members.push(next);
    }
    if (members.length < LEAST) continue;
    for (const id of members) taken.add(id);
    const key = `${one} ${other}`;
    const luck = new RandomStream('circle', key);
    circles.push({
      ...{ key, members: inOrder(members, known), host: luck.chance(0.5) ? one : other },
      at: OUTSIDE[luck.integer(0, OUTSIDE.length - 1)]!,
      hours: { from: luck.between(...BEGINS), to: luck.between(...ENDS) },
      turn: circles.length % TURNS,
    });
  }
  return circles;
}

type AllKnown = ReadonlyMap<number, ReadonlyMap<number, Known>>;

/** Whoever may join some people and has known one of them for longest. A partner comes along first. */
function nextFor(
  members: readonly number[],
  known: AllKnown,
  mayJoin: (id: number) => boolean,
): number | null {
  const all = members.flatMap((one) => [...known.get(one)!.values()]);
  all.sort(
    (a, b) => Number(b.isPartner) - Number(a.isPartner) || a.since - b.since || a.other - b.other,
  );
  return all.find(({ other }) => !members.includes(other) && mayJoin(other))?.other ?? null;
}

/**
 * The order in which they stand: beside each one a partner, or else whoever they have known for
 * longest. It follows from their ties alone, so everybody has the same place for years.
 */
function inOrder(members: readonly number[], known: AllKnown): number[] {
  const [first] = members as [number];
  const order = [first];
  while (order.length < members.length) {
    const left = members.filter((one) => !order.includes(one));
    const next = nextFor([order.at(-1)!], known, (id) => left.includes(id));
    order.push(next ?? left[0]!);
  }
  return order;
}
