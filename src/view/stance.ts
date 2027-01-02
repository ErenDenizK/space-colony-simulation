/**
 * How close people stand and walk, and which way they turn, by what they are to each other.
 *
 * Seen from far away, nobody has a face. That two belong together shows only in how far apart they
 * are and where they look, so both come from their tie, and the tie comes from the record.
 */

import { quarrelOf, tiesOf, type Tie } from '../core/colony/ties.ts';
import { DAYS_PER_YEAR, type ColonyState } from '../core/colony/types.ts';
import { isNewLook } from './figures.ts';

/** What two people are to each other, as far as it shows in how they stand. */
export interface Bond {
  readonly kind: 'partner' | 'small child' | 'family' | 'friend' | 'stranger' | 'silent';
  /** How much they matter to each other, from 0 to 1. */
  readonly strength: number;
}
export type BondOf = (one: number, other: number) => Bond;

export const STRANGERS: Bond = { kind: 'stranger', strength: 0 };
export const SILENT: Bond = { kind: 'silent', strength: 0 };

/** Age from which somebody is grown up here, in years. */
export const GROWN = 16;
/** Below this age, a child stays as close to its parents as they do to each other, in years. */
const SMALL = 9;
/**
 * From the middle of one to the middle of the next, in meters (invented, after what people on Earth
 * keep to). Suits with packs do not come closer than the first two.
 */
const APART: Record<Exclude<Bond['kind'], 'friend'>, number> = {
  partner: 0.7,
  'small child': 0.7,
  family: 0.8,
  stranger: 2,
  // As far as the place has room.
  silent: 5,
};
/** The same for friends. The closer their friendship, the less it is. */
const FRIENDS = { most: 0.9, less: 0.1 };
/** Between two who do some work together, in meters: whoever is close to the other, and all others. */
const AT_WORK = { close: 1.2, most: 1.4 };
/** Those who come to one stone stand close together, whoever they are, in meters. */
const AT_STONE = 0.9;
/** Two who go somewhere together are never farther apart than this. Paths are not wide. */
const ON_THE_WAY = 1.4;

/** Partners in a new look of `figures.ts`, who hold hands: with room for two arms between two suits. */
const ARM_IN_ARM = 0.84;

/** How far apart two people stand who have a choice, in meters. */
export const apartBy = ({ kind, strength }: Bond): number =>
  kind === 'friend'
    ? FRIENDS.most - FRIENDS.less * strength
    : kind === 'partner' && isNewLook()
      ? ARM_IN_ARM
      : APART[kind];

const isClose = ({ kind }: Bond): boolean => kind !== 'stranger' && kind !== 'silent';

/** The same for two who go together. */
export const apartOnTheWay = (bond: Bond): number => Math.min(apartBy(bond), ON_THE_WAY);

/**
 * From one group to the next in the line before a door, in meters. They stand one behind the other
 * there, with packs on their backs. Those who wait to begin the same work are no strangers, unless
 * they do not speak.
 */
export const apartInLine = (bond: Bond, isSameWork: boolean): number =>
  isSameWork && bond.kind !== 'silent'
    ? apartAt('work', bond)
    : isClose(bond)
      ? AT_WORK.close
      : APART.stranger;

/**
 * What people do at a place: be with each other, work on something, look at one stone, or look out
 * from a rail.
 */
export type Stance = 'meet' | 'work' | 'stone' | 'rail';

/** How far apart two stand who came to a place together, or to the same stone. */
export function apartAt(stance: Stance, bond: Bond): number {
  // Whatever brings them there, two who do not speak go as far from each other as they can.
  if (bond.kind === 'silent') return apartBy(bond);
  if (stance === 'work') return isClose(bond) ? AT_WORK.close : AT_WORK.most;
  return stance === 'stone' ? Math.min(apartBy(bond), AT_STONE) : apartBy(bond);
}

/**
 * Finds what people are to each other on one day. Each of them is looked up only once. Whoever has
 * died or left is to the others what they were on their last day, so the place that they leave free
 * is as wide as they were close.
 */
export function bondsOn(state: ColonyState, day: number): BondOf {
  const known = new Map<string, Map<number, Tie>>();
  const tiesFor = (person: number, on: number): Map<number, Tie> => {
    const key = `${person} ${on}`;
    let ties = known.get(key);
    if (!ties)
      known.set(key, (ties = new Map(tiesOf(state, person, on).map((tie) => [tie.person, tie]))));
    return ties;
  };
  const lastDayOf = (person: number): number => {
    const { end } = state.people[person]!;
    return end && end.day <= day ? end.day - 1 : day;
  };
  return (one, other) => {
    const on = Math.min(lastDayOf(one), lastDayOf(other));
    const isSmall = (person: number): boolean =>
      on - state.people[person]!.bornDay < SMALL * DAYS_PER_YEAR;
    const tie = tiesFor(one, on).get(other);
    // Two may stop speaking who were never close.
    if (!tie) return quarrelOf(state, one, other, on) ? SILENT : STRANGERS;
    const { relation, strength, speaking } = tie;
    if (!speaking) return SILENT;
    if (relation === 'partner' || relation === 'friend') return { kind: relation, strength };
    const isBrought =
      (relation === 'child' && isSmall(other)) || (relation === 'parent' && isSmall(one));
    return { kind: isBrought ? 'small child' : 'family', strength };
  };
}

/** Somebody in a group that stands, seen by whoever looks where the place leads. */
export interface Standing {
  /** Meters to the right of the middle of the group, and ahead of it. */
  readonly right: number;
  readonly ahead: number;
  /** How far they turn to the left from there, as an angle. */
  readonly turn: number;
}

/** How far those at the ends of a group at work turn from it to the others. */
const HALF_TURN = Math.PI / 4;
/** Those at a rail look at one place so far out, so they turn to each other a little, in meters. */
const LOOKS_OUT = 1.5;

/**
 * How much of a circle a group stands on, as an angle. Two turn half to each other and half to what
 * lies before them. From three on, there is room for one more in the opening.
 */
const spanOf = (count: number): number =>
  count < 3 ? Math.PI / 2 : (2 * Math.PI * (count - 1)) / (count + 1);

/**
 * An open arc of people who look at its middle. `gaps` are the meters from each to the next, so
 * there is one person more. The arc opens ahead.
 */
export function openArc(gaps: readonly number[]): Standing[] {
  if (gaps.length === 0) return [{ right: 0, ahead: 0, turn: 0 }];
  const span = spanOf(gaps.length + 1);
  const angles = (radius: number): number[] =>
    gaps.map((gap) => 2 * Math.asin(Math.min(1, gap / (2 * radius))));
  const sum = (values: readonly number[]): number => values.reduce((all, one) => all + one, 0);
  let [low, high] = [Math.max(...gaps) / 2, sum(gaps)];
  for (let round = 0; round < 40; round += 1) {
    const middle = (low + high) / 2;
    if (sum(angles(middle)) > span) low = middle;
    else high = middle;
  }
  const steps = angles(high);
  let turn = -sum(steps) / 2;
  const turns = [turn, ...steps.map((step) => (turn += step))];
  return centered(
    turns.map((angle) => ({
      right: high * Math.sin(angle),
      ahead: -high * Math.cos(angle),
      turn: angle,
    })),
  );
}

/** Moves a group so that its middle is where the place is. */
function centered(group: readonly Standing[]): Standing[] {
  const middle = (axis: 'right' | 'ahead'): number =>
    group.reduce((sum, one) => sum + one[axis], 0) / group.length;
  const [right, ahead] = [middle('right'), middle('ahead')];
  return group.map((one) => ({ ...one, right: one.right - right, ahead: one.ahead - ahead }));
}

/** People side by side before something, from the left to the right. */
function row(gaps: readonly number[], turnAt: (right: number, half: number) => number): Standing[] {
  const half = gaps.reduce((sum, gap) => sum + gap, 0) / 2;
  let right = -half;
  return [right, ...gaps.map((gap) => (right += gap))].map((at) => ({
    ...{ right: at, ahead: 0 },
    turn: half > 0 ? turnAt(at, half) : 0,
  }));
}

/**
 * How a group stands at a place, from the left to the right. Whoever comes to a stone looks at it
 * from wherever they stand, so there the turn follows from the place. See `Traffic`.
 */
export function standingAt(stance: Stance, gaps: readonly number[]): Standing[] {
  if (stance === 'meet') return openArc(gaps);
  if (stance === 'work') return row(gaps, (right, half) => (HALF_TURN * right) / half);
  return row(gaps, (right) => Math.atan2(right, LOOKS_OUT));
}
