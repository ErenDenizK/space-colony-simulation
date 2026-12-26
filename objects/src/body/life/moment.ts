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
  clamp,
  type Frame,
  mix3,
  mixFrame,
  ORIGIN,
  outOf,
  rotate,
  scale,
  STILL,
  type Turn as Quaternion,
  turnFrom,
  unit,
  type V3,
  within,
} from './math.ts';
import type { Gust } from './gale.ts';
import type { LifeRoom, Turn } from './room.ts';
import type { Seat } from './seat.ts';
import type { Hop, Temper } from './temper.ts';
import { chance, type Slot, slotAt } from './time.ts';

export interface Moment {
  rig: Rig;
  figure: LifeFigure;
  rest: Skeleton;
  temper: Temper;
  hop: Hop;
  /** How those who have a seat use it. */
  seat: Seat;
  room: LifeRoom;
  seed: number;
  time: number;
  /** Who has the word, and how loud this person speaks. */
  turn: Turn;
  who: number;
  voice: number;
  /** How much this person laughs, from 0 to 1. */
  laugh: number;
  /** Is this person the speaker at some time? */
  speaksAt: (time: number) => boolean;
  /** Whether they hold on to somebody then, or somebody to them. */
  touchedAt: (time: number) => boolean;
  /** Face of whoever is spoken to, in the space of the figure. */
  toward: V3;
  /** 0 with the eyes at the work, 1 with the head turned to something else. */
  away: number;
  /** Tremor and shivering of the hands, in meters. */
  shake: V3;
  /** What the wind outside does to those inside, and whether a gust takes their mind at some time. */
  gust: Gust;
  startledAt: (time: number) => boolean;
  /** Side to which somebody turns away from the one they do not speak to, or 0. */
  aloof: -1 | 0 | 1;
}

/** Where a foot is, next to its sculpted place. */
export interface Step {
  /** Shift of the foot in meters: aside, up, and ahead. */
  at: V3;
  yaw: number;
  /** Lift of the toes of a foot that is in the air. */
  pitch: number;
  /** Turn around the ball of the foot, with the toes on the floor. */
  heel: number;
  /** Turn around the heel, with the toes up. */
  toe: number;
  /** 1 if the toes hang in the air, and 0 if the floor bends them. */
  hang?: number;
}
export const PLANTED: Step = { at: ORIGIN, yaw: 0, pitch: 0, heel: 0, toe: 0 };

/** Changes of the trunk, on top of the sculpted pose. Actions add to it before arms are placed. */
export interface Draft {
  pelvis: [number, number, number];
  pelvisTurn: [number, number, number];
  chestTurn: [number, number, number];
  /** Rounding of the upper back, in radians. */
  spine: number;
  headTurn: [number, number, number];
  shrug: number;
  /** How far the shoulders come forward, in meters. */
  round: number;
  /** Height of the hips in a hop: below 0 in the knees, above 0 in the air. */
  hop: number;
  feet: Record<Side, Step>;
  /** How much of a glance away from the work the head may follow. */
  free: number;
  lids: number;
  jaw: number;
}

/** The trunk of this moment, for hands that have to find a mouth or a cheek. */
export interface Trunk {
  /** The upper chest, which carries the shoulders and the neck. */
  chest: Frame;
  head: Frame;
  /** Motion of the upper chest since the rest. */
  moved: Frame;
  /** The lower back, which the hips carry, and both joints of the shoulders. */
  waist: Frame;
  shoulders: Record<Side, V3>;
}

export interface Act {
  /** Moves the trunk and the feet. */
  move: (moment: Moment, draft: Draft) => void;
  /** Places the hands and what they hold. */
  hold: (moment: Moment, trunk: Trunk, pose: LifePose) => void;
  /** Whether it can stand still for a moment, unlike a hop. */
  waits?: boolean;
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

/**
 * Turns the pole of an elbow with the chest. Elbows are heavy: when they have much to carry, or when
 * a back is bent, they sink to the ribs instead of standing out.
 */
export function turnPoles({ figure, temper }: Moment, { moved }: Trunk, pose: LifePose): void {
  const hang = clamp(0.75 * temper.load + 0.5 * temper.sink + 0.35 * temper.old, 0, 0.85);
  const poleOf = (side: Side): V3 =>
    mix3(rotate(moved.q, unit(figure.arms[side].pole)), [signOf(side) * 0.4, -0.65, -0.65], hang);
  pose.poles = { L: poleOf('L'), R: poleOf('R') };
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

/** Aside and ahead on the level of the floor, whichever way a trunk is bent. */
export function facing({ q }: Frame): { right: V3; ahead: V3 } {
  const [x, , z] = rotate(q, [1, 0, 0]);
  const right = unit([x, 0, z]);
  return { right, ahead: [-right[2], 0, right[0]] };
}

/**
 * The arm that hangs, and swings a little: `forward` and `out` are in meters at the wrist. It hangs
 * from the shoulder toward the ground, so it dangles in front of whoever is bent.
 */
export function hanging(
  { figure, temper }: Moment,
  { chest, shoulders }: Trunk,
  side: Side,
  forward: number,
  out: number,
): { hand: Frame; pole: V3 } {
  const s = signOf(side);
  const { upperArm, shoulderHalf } = figure.sizes;
  const k = upperArm / 0.262;
  const { right, ahead } = facing(chest);
  const at = (x: number, y: number, z: number): V3 =>
    add(add(scale(right, x), [0, y, 0]), scale(ahead, z));
  const beside = Math.max(0.02, 0.222 * k - shoulderHalf) + out * k;
  const straight = 0.455 + 0.012 * Math.min(1, temper.load);
  return {
    hand: {
      p: add(shoulders[side], at(s * beside, -straight * k, (0.056 + forward) * k)),
      q: turnFrom(at(s * 0.12, 1, -0.2 - forward * 1.5), at(s, 0, 0.25)),
    },
    pole: at(s * 0.5, 0, -1),
  };
}

/**
 * The stretch of an action, with a chance of its own for every question about it. Heavy and weary
 * bodies do fewer things, and wait longer between them.
 */
export function actSlot(
  { time, seed, temper }: Moment,
  beat: number,
  salt: number,
): Slot & { roll: (question: number) => number; before: (question: number) => number } {
  const own = seed ^ (salt * 7919);
  const slot = slotAt(time, beat * temper.pause, own);
  return {
    ...slot,
    roll: (question) => chance(own + question * 131, slot.index),
    before: (question) => chance(own + question * 131, slot.index - 1),
  };
}
