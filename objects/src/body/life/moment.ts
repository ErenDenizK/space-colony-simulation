/** What an action knows about a moment, and what it may change. */

import {
  type LifeFigure,
  type LifePose,
  type Rig,
  type Side,
  signOf,
  type Skeleton,
} from './figure.ts';
import {
  add,
  type Frame,
  mixFrame,
  ORIGIN,
  outOf,
  rotate,
  scale,
  STILL,
  type Turn as Quaternion,
  turnFrom,
  type V3,
  within,
} from './math.ts';
import type { LifeRoom, Turn } from './room.ts';
import type { Hop, Temper } from './temper.ts';
import { chance, ease, type Slot, slotAt } from './time.ts';

export interface Moment {
  rig: Rig;
  figure: LifeFigure;
  rest: Skeleton;
  temper: Temper;
  hop: Hop;
  room: LifeRoom;
  seed: number;
  time: number;
  /** Who has the word, and how loud this person speaks. */
  turn: Turn;
  who: number;
  voice: number;
  /** Is this person the speaker at some time? */
  speaksAt: (time: number) => boolean;
  /** Face of whoever is spoken to, in the space of the figure. */
  toward: V3;
  /** 0 with the eyes at the work, 1 with the head turned to something else. */
  away: number;
  /** Tremor and shivering of the hands, in meters. */
  shake: V3;
}

/** Changes of the trunk, on top of the sculpted pose. Actions add to it before arms are placed. */
export interface Draft {
  pelvis: [number, number, number];
  pelvisTurn: [number, number, number];
  chestTurn: [number, number, number];
  headTurn: [number, number, number];
  shrug: number;
  /** Height of the hips in a hop: below 0 in the knees, above 0 in the air. */
  hop: number;
  /** How far each foot is off the floor, and the lift of its toes. */
  feet: Record<Side, [height: number, pitch: number]>;
  /** How much of a glance away from the work the head may follow. */
  free: number;
  lids: number;
  jaw: number;
}

/** The trunk of this moment, for hands that have to find a mouth or a cheek. */
export interface Trunk {
  chest: Frame;
  head: Frame;
  /** Motion of the chest since the rest. */
  moved: Frame;
}

export interface Act {
  /** Moves the trunk and the feet. */
  move: (moment: Moment, draft: Draft) => void;
  /** Places the hands and what they hold. */
  hold: (moment: Moment, trunk: Trunk, pose: LifePose) => void;
}

const NOWHERE: Frame = { p: ORIGIN, q: STILL };

/** A turn around a point, and a shift after it. */
export const about = (pivot: V3, q: Quaternion, shift: V3 = ORIGIN): Frame => ({
  p: add(add(pivot, shift), scale(rotate(q, pivot), -1)),
  q,
});

/** Follows the chest only in part, like hands that rest on something. */
export const partly = (moved: Frame, share: number): Frame => mixFrame(NOWHERE, moved, share);

/** Moves a hand together with what it holds, as one stiff piece. */
export function carry(moment: Moment, pose: LifePose, side: Side, moved: Frame): void {
  pose.hands[side] = within(moved, moment.rest[`hand${side}`]);
}

/** Turns the pole of an elbow with the chest. */
export function turnPoles({ figure }: Moment, { moved }: Trunk, pose: LifePose): void {
  pose.poles = {
    L: rotate(moved.q, figure.arms.L.pole),
    R: rotate(moved.q, figure.arms.R.pole),
  };
}

/** A hand on its own, given in the space of the chest for arms of ordinary length. */
export function handNear(
  { figure }: Moment,
  { chest }: Pick<Trunk, 'chest'>,
  at: V3,
  fingers: V3,
  behind: V3,
): Frame {
  const k = figure.sizes.upperArm / 0.262;
  return {
    p: outOf(chest, scale(at, k)),
    q: turnFrom(scale(rotate(chest.q, fingers), -1), rotate(chest.q, behind)),
  };
}

/** The arm that hangs, and swings a little: `forward` and `out` are in meters at the wrist. */
export const hanging = (
  moment: Moment,
  trunk: Trunk,
  side: Side,
  forward: number,
  out: number,
): Frame => {
  const s = signOf(side);
  return handNear(
    moment,
    trunk,
    [s * (0.222 + out), -0.122, 0.05 + forward],
    [-s * 0.12, -1, 0.2 + forward * 1.5],
    [s, 0, 0.25],
  );
};
export const HANGING_POLE = (side: Side): V3 => [signOf(side) * 0.5, 0, -1];

/** The stretch of an action, with a chance of its own for every question about it. */
export function actSlot(
  { time, seed }: Moment,
  beat: number,
  salt: number,
): Slot & { roll: (question: number) => number; before: (question: number) => number } {
  const own = seed ^ (salt * 7919);
  const slot = slotAt(time, beat, own);
  return {
    ...slot,
    roll: (question) => chance(own + question * 131, slot.index),
    before: (question) => chance(own + question * 131, slot.index - 1),
  };
}

/** A reach that ends beyond its goal and comes back, as by hands that expect another weight. */
export function reach(share: number, overshoot: number): number {
  if (share <= 0 || share >= 1) return share <= 0 ? 0 : 1;
  return ease(share) + overshoot * 29 * share ** 3 * (1 - share) ** 2;
}
