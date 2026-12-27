/** Life at home never repeats, but a stage may need a stretch of it that meets its own beginning. */

import type { FreePose, LifePose, Side } from './figure.ts';
import type { Household } from './life.ts';
import { add, length, mix, mix3, mixFrame, mixTurn, sub, type V3 } from './math.ts';
import { ease } from './time.ts';

const both = <T>(make: (side: Side) => T): Record<Side, T> => ({ L: make('L'), R: make('R') });

/** A pose on the way from one to another. Feet that have to move are lifted for it. */
const mixFree = (a: FreePose, b: FreePose, t: number): FreePose => ({
  root: b.root,
  knees: both((side) => mix3(a.knees[side], b.knees[side], t)),
  soles: both((side) => mixTurn(a.soles[side], b.soles[side], t)),
});

export function mixPose(a: LifePose, b: LifePose, t: number): LifePose {
  const number = (key: 'spine' | 'shrug' | 'round' | 'breath' | 'lids' | 'jaw' | 'brows'): number =>
    mix(a[key], b[key], t);
  const place = (key: 'pelvis' | 'pelvisTurn' | 'chestTurn' | 'headTurn'): V3 =>
    mix3(a[key], b[key], t);
  return {
    pelvis: place('pelvis'),
    pelvisTurn: place('pelvisTurn'),
    chestTurn: place('chestTurn'),
    headTurn: place('headTurn'),
    spine: number('spine'),
    shrug: number('shrug'),
    round: number('round'),
    breath: number('breath'),
    lids: number('lids'),
    jaw: number('jaw'),
    brows: number('brows'),
    hands: both((side) => mixFrame(a.hands[side], b.hands[side], t)),
    poles: both((side) => mix3(a.poles[side], b.poles[side], t)),
    fingers: both((side) => mix(a.fingers[side], b.fingers[side], t)),
    ankles: both((side) => {
      const way = length(sub(b.ankles[side], a.ankles[side]));
      const lift = Math.min(0.03, way) * 4 * t * (1 - t);
      return add(mix3(a.ankles[side], b.ankles[side], t), [0, lift, 0]);
    }),
    feet: both((side) => mix3(a.feet[side], b.feet[side], t)),
    eyes: both((side) => {
      const [from, to] = [a.eyes[side], b.eyes[side]];
      return [mix(from[0], to[0], t), mix(from[1], to[1], t)];
    }),
    thing: a.thing && b.thing ? mixFrame(a.thing, b.thing, t) : a.thing,
    thingSize: mix(a.thingSize, b.thingSize, t),
    ...(b.free && { free: a.free ? mixFree(a.free, b.free, t) : b.free }),
    carrier: a.carrier,
    partCarrier: a.partCarrier,
    partTurn: mixTurn(a.partTurn, b.partTurn, t),
    partSize: mix(a.partSize, b.partSize, t),
  };
}

/** Seconds in which the end of a loop goes over into its beginning. */
const MEETING_SECONDS = 1.6;

/** The pose of one person in a stretch of life that begins at `from` and closes after `seconds`. */
export function loopedPose(
  household: Household,
  who: number,
  { from, seconds }: { from: number; seconds: number },
  time: number,
): LifePose {
  const into = ((time % seconds) + seconds) % seconds;
  const now = household.pose(who, from + into);
  const share = ease((into - seconds + MEETING_SECONDS) / MEETING_SECONDS);
  return share === 0 ? now : mixPose(now, household.pose(who, from + into - seconds), share);
}
