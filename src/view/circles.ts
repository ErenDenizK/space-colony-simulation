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
import { ABOARD } from './windows.ts';

/** Where a circle meets that stays outside. A town without such a place gives it the next one. */
export const OUTSIDE = ['door', 'yard', 'rail', 'square'] as const;
export type Outside = (typeof OUTSIDE)[number];

/** People who meet, always at the same place and hour. Somebody who eats alone is one as well. */
export interface Circle {
  /** The same for as long as it is the same circle. */
  readonly key: string;
  /**
   * From one to ten, in the order in which they stand or sit, from the left to the right. Those who
   * are `missing` are among them, because the others leave their places free.
   */
  readonly members: readonly number[];
  /** Members who have died or gone home not long ago. */
  readonly missing?: readonly number[];
  /** Before whose door they meet, if they do so before a door. */
  readonly host: number;
  /** Where the host lived to the end, if the host is missing. They still meet at that door. */
  readonly house?: number | null;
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

/** Those of a circle who are still here. */
export const stillIn = ({ members, missing = [] }: Pick<Circle, 'members' | 'missing'>): number[] =>
  members.filter((one) => !missing.includes(one));

/**
 * As few as this show that they belong together. A smaller table has to be whole, and so has a
 * circle that is that small because somebody is missing.
 */
export const enoughOf = (circle: Pick<Circle, 'members' | 'missing'>): number =>
  Math.min(LEAST, stillIn(circle).length);

/** Two who are left of a circle still meet, and one alone does not. */
const isMet = (circle: Circle): boolean => stillIn(circle).length > 1;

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

/**
 * For so many days, the others leave the place of somebody free who has died or gone home. The record
 * does not say when they close up, so this is invented. It is half a year: the stone is set by then,
 * so whoever comes back to a town after some weeks finds both, and it is over before a gap is all
 * that anybody sees of a town in which many have died.
 */
export const GAP_DAYS = DAYS_PER_YEAR / 2;
/** By this share of the day, nobody has come to a circle yet. */
const BEFORE_EVENING = 0.6;

/**
 * When whoever is out at a moment may have come at the earliest, as a day. A gap closes between two
 * evenings or two turns, while nobody stands there. Only where days pass and the hour is held, no
 * evening ends. There, whoever stands beside the gap goes home first. See `closesGap` in traffic.ts.
 */
function sinceWhen(day: number, clock: number | null, turn: number, dayHours: number): number {
  if (clock !== null) return day - (((clock - BEFORE_EVENING + 1) % 1) * dayHours) / 24;
  const count = Math.floor(day * TURNS);
  return (count - ((((count - turn) % TURNS) + TURNS) % TURNS)) / TURNS;
}

/** So many days of circles are kept. A plan asks for its moment, and for the evening of its day. */
const KEPT = 4;

/** Two who matter to each other, seen from one of them. */
interface Known {
  readonly other: number;
  /** Day from which on both were grown up and knew each other. */
  readonly since: number;
  readonly isPartner: boolean;
  readonly isFriend: boolean;
}

/**
 * Reads the circles of any day from who matters to whom. Each day is worked out only once. `dayHours`
 * is how long a day lasts there.
 */
export function circlesOf(state: ColonyState, dayHours = 24): CirclesOn {
  const last = new Map<string, readonly Circle[]>();
  /** By whoever is gone and the number of turns, the key of their circle on their last day. */
  const lastCircles = new Map<string, string | null>();

  const lastCircleOf = ({ id, end }: Person, turns: number): string | null => {
    const known = lastCircles.get(`${id} ${turns}`);
    if (known !== undefined) return known;
    const day = end!.day - 1;
    const since = (turn: number): number => (turns > 1 ? sinceWhen(day, null, turn, 0) : day);
    const circles = withGaps(day, turns, since, goneOn(state, day, earliest(turns, since)));
    const key = circles.find(({ members }) => members.includes(id))?.key ?? null;
    lastCircles.set(`${id} ${turns}`, key);
    return key;
  };
  /**
   * Nobody leaves a gap where they never stood, or where the others have closed up by now. So this
   * reads the circles again until every gap in them is one that somebody has left. Circles in which
   * one is left alone are among them, because that one does not join others at once: it would part
   * a circle that has nothing to do with it.
   */
  const withGaps = (
    day: number,
    turns: number,
    since: (turn: number) => number,
    all: readonly Person[],
  ): readonly Circle[] => {
    let gone = all;
    for (;;) {
      const circles = readCircles(state, day, turns, gone);
      const none = new Set(
        circles.flatMap(({ key, missing = [], turn }) =>
          missing.filter((id) => {
            const person = state.people[id]!;
            const isOver = person.end!.day + GAP_DAYS <= since(turn);
            return isOver || lastCircleOf(person, turns) !== key;
          }),
        ),
      );
      if (none.size === 0) return circles;
      gone = gone.filter(({ id }) => !none.has(id));
    }
  };

  return (day, clock) => {
    const turns = clock === null ? TURNS : 1;
    const since = (turn: number): number => sinceWhen(day, clock, turn, dayHours);
    const gone = goneOn(state, day, earliest(turns, since));
    // The record tells of whole days, so within one of them only a gap can close.
    const part = clock === null ? Math.floor(day * TURNS) : 0;
    const key = [Math.floor(day), part, turns, ...gone.map(({ id }) => id)].join(' ');
    let circles = last.get(key);
    if (!circles) {
      circles = withGaps(day, turns, since, gone).filter(isMet);
      if (last.size >= KEPT) last.clear();
      last.set(key, circles);
    }
    return circles;
  };
}

const earliest = (turns: number, since: (turn: number) => number): number =>
  Math.min(...Array.from({ length: turns }, (_, turn) => since(turn)));

/** Those who have died or left by a day, but less than `GAP_DAYS` before another one. */
const goneOn = ({ people }: ColonyState, day: number, since: number): Person[] =>
  people.filter(({ end }) => end && end.day <= day && end.day + GAP_DAYS > since);

const isHere = ({ arrivedDay, bornDay, end }: Person, day: number): boolean =>
  arrivedDay <= day && bornDay <= day && (!end || end.day > day);
const isGrown = (person: Person, day: number): boolean =>
  isHere(person, day) && day - person.bornDay >= GROWN * DAYS_PER_YEAR;

/**
 * Grows circles around the oldest friendships, the oldest one first. So a new tie changes nothing
 * about those who have met for years, and somebody who is gone leaves only their own circle smaller.
 * Those of `gone` still count, with the ties that they had on their last day.
 */
function readCircles(
  state: ColonyState,
  day: number,
  turns: number,
  gone: readonly Person[],
): Circle[] {
  const { people } = state;
  const known = new Map<number, Map<number, Known>>();
  /** Those who do not speak to each other, by both. */
  const silent = new Set<string>();
  let count = 0;
  const friends: { one: number; other: number; since: number }[] = [];
  const isGone = new Set(gone.map(({ id }) => id));
  const mayCome = (person: Person, on: number): boolean =>
    isGrown(person, on) && (isHere(person, day) || isGone.has(person.id));
  for (const person of people) {
    const { id } = person;
    if (!isHere(person, day) && !isGone.has(id)) continue;
    count += 1;
    const on = isGone.has(id) ? person.end!.day - 1 : day;
    if (!isGrown(person, on)) continue;
    const own = knownBy(known, id);
    for (const { person: other, relation, since, speaking } of tiesOf(state, id, on)) {
      if (!speaking || !mayCome(people[other]!, on)) continue;
      // Of two, only whoever went first still has the other among their ties.
      if (own.has(other)) continue;
      const grown = Math.max(person.bornDay, people[other]!.bornDay) + GROWN * DAYS_PER_YEAR;
      const [isPartner, isFriend] = [relation === 'partner', relation === 'friend'];
      const tie = { since: Math.max(since, grown), isPartner, isFriend };
      own.set(other, { ...tie, other });
      knownBy(known, other).set(id, { ...tie, other: id });
      if (isFriend)
        friends.push({ one: Math.min(id, other), other: Math.max(id, other), since: tie.since });
    }
    for (const number of person.quarrels) {
      const { a, b, since, until } = state.ties.quarrels[number]!;
      if (since <= on && (until === null || until > on)) silent.add(`${a} ${b}`);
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
    // One who is left alone does not meet, so somebody else may.
    const meet = circles.filter(isMet).length;
    if (meet * LIVING_FOR_EACH >= count * turns) break;
    if (taken.has(one) || taken.has(other)) continue;
    const members = [one, other];
    while (members.length < MOST) {
      const next = nextFor(members, known, (id) => !taken.has(id) && isCircle([...members, id]));
      if (next === null) break;
      members.push(next);
    }
    const missing = members.filter((id) => isGone.has(id));
    if (members.length < LEAST) continue;
    for (const id of members) taken.add(id);
    const key = `${one} ${other}`;
    const luck = new RandomStream('circle', key);
    const host = luck.chance(0.5) ? one : other;
    circles.push({
      ...{ key, members: inOrder(members, known), host },
      ...(missing.length > 0 && { missing }),
      ...(isGone.has(host) && { house: lastHouseOf(state, people[host]!) }),
      at: OUTSIDE[luck.integer(0, OUTSIDE.length - 1)]!,
      hours: { from: luck.between(...BEGINS), to: luck.between(...ENDS) },
      turn: circles.length % TURNS,
    });
  }
  return circles;
}

function knownBy(known: Map<number, Map<number, Known>>, id: number): Map<number, Known> {
  let own = known.get(id);
  if (!own) known.set(id, (own = new Map()));
  return own;
}

/** Where somebody lived who is gone. Whoever had no bed yet slept aboard the ship. */
const lastHouseOf = ({ ship }: ColonyState, { homes, end }: Person): number | null =>
  homes.findLast(({ day }) => day < end!.day)?.house ?? (ship ? ABOARD : null);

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
