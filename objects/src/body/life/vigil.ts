/**
 * Beside the bed of somebody who is ill. Most of it is waiting: elbows on the knees, eyes on the face
 * in the pillow, and now and then a head that sinks. From time to time a hand goes over to them.
 */

import {
  type LifeFigure,
  type LifePose,
  legOf,
  type Side,
  signOf,
  type Skeleton,
} from './figure.ts';
import { byWay, onThigh, palmOn, type Rest } from './hands.ts';
import { add, clamp, mix, mix3, outOf, rotate, scale, sub, unit, type V3 } from './math.ts';
import type { Care } from './lying.ts';
import type { Act, Moment } from './moment.ts';
import { doing, type Temper } from './temper.ts';
import { chance, during, ease, slotAt, wander } from './time.ts';

/** What the one who watches does at a moment, from 0 to 1. */
export interface Vigil extends Care {
  /** How far they have fallen asleep over it, and the start with which they wake. */
  doze: number;
  start: number;
}

/** How long one thing goes on, in seconds. Nothing hurries anybody here. */
const STRETCH_SECONDS = 15;

export function vigilAt(temper: Temper, seed: number, time: number): Vigil {
  const { slow, tired } = temper;
  const slot = slotAt(time, STRETCH_SECONDS * (0.7 + 0.3 * slow), seed ^ 0x601);
  const { index, into, seconds } = slot;
  const roll = chance(seed ^ 0x602, index);
  const quiet: Vigil = { arm: 0, brow: 0, doze: 0, start: 0 };
  // Whoever has sat here for long falls asleep more often than they reach out.
  const sleepy = clamp(0.12 + 0.75 * tired, 0, 0.75);
  if (roll < sleepy) {
    const wakes = seconds - 1.9;
    const gone = ease((into - 0.6) / 4.5) - ease((into - wakes) / 0.42);
    return { ...quiet, doze: gone, start: during(into, wakes + 0.1, seconds, 0.3, 1.3) };
  }
  const left = (roll - sleepy) / (1 - sleepy);
  if (left < 0.22) return quiet;
  const share = doing(temper, into, 0.7, seconds - 0.2, 1.7 * slow, 1.6 * slow);
  return left < 0.72 ? { ...quiet, arm: share } : { ...quiet, brow: share };
}

/** Where the one in the bed can be touched, in the space of whoever sits there. */
export interface Ward {
  /** Top of the forearm that lies nearest, and the way from there to the hand. */
  arm: V3;
  along: V3;
  /** Middle of the forehead, and the way out of it. */
  brow: V3;
  out: V3;
}

/** The places of a ward, in the space of the one who lies there. */
export function wardOf({ sizes }: LifeFigure, bones: Skeleton, side: Side): Ward {
  const [elbow, wrist] = [bones[`fore${side}`].p, bones[`hand${side}`].p];
  return {
    arm: add(mix3(elbow, wrist, 0.72), [0, 0.04 * sizes.limb, 0]),
    along: unit(sub(wrist, elbow)),
    brow: outOf(bones.head, scale([0, 0.128, 0.083], sizes.head)),
    out: rotate(bones.head.q, [0, 0.3, 1]),
  };
}

/** The hand that is nearer to a place. */
const nearer = ([x]: V3): Side => (x > 0 ? 'L' : 'R');

/** Elbows on the knees, one hand held in the other. */
function clasped(moment: Moment, pose: LifePose, side: Side): Rest {
  const { figure, time, seed, shake } = moment;
  const { hand, limb } = figure.sizes;
  const s = signOf(side);
  const [left, right] = [legOf(figure, pose, 'L').knee, legOf(figure, pose, 'R').knee];
  const middle = mix3(left, right, 0.5);
  // The thumbs go over the knuckles, very slowly.
  const rubs = 0.006 * wander(time * 0.7, seed ^ 0x611);
  const at = add(middle, [
    s * 0.012,
    (side === 'L' ? 0.055 : 0.03) * limb + rubs * s,
    (side === 'L' ? 0.125 : 0.105) * limb,
  ]);
  return {
    hand: palmOn(hand, add(at, scale(shake, 0.4)), [-s * 0.7, -0.35, 0.62], [s * 0.62, 0.25, 0.74]),
    pole: [s * 0.62, -0.9, -0.35],
    fingers: side === 'L' ? 0.25 : 0.4,
  };
}

/** A hand on the arm or on the forehead of the one who lies there. */
function handOver(moment: Moment, { arm, along, brow, out }: Ward, onBrow: number): Rest {
  const { figure, time, seed } = moment;
  const { hand } = figure.sizes;
  const side = nearer(onBrow > 0 ? brow : arm);
  const s = signOf(side);
  // On an arm the thumb strokes; on a forehead the hand lies still, and then goes back over the hair.
  const strokes = 0.012 * wander(time * 0.55, seed ^ 0x612);
  const reach = (place: V3): V3 => unit([place[0], 0, place[2]]);
  if (onBrow > 0) {
    const way = reach(brow);
    return {
      hand: palmOn(
        hand,
        add(brow, scale(out, 0.012)),
        add(way, [0, -0.1, 0]),
        add(out, [0, 0.4, 0]),
      ),
      pole: [s * 0.7, -0.6, -0.3],
      fingers: -0.2,
    };
  }
  const way = reach(arm);
  const over = add(scale(way, 0.8), scale(along, 0.35));
  return {
    hand: palmOn(hand, add(arm, scale(along, strokes)), add(over, [0, -0.25, 0]), [0, 1, 0.15]),
    pole: [s * 0.6, -0.8, -0.3],
    fingers: 0.35,
  };
}

/** Sits beside a bed. `wardAt` says where the one in it can be touched at a moment. */
export function watching(wardAt: (time: number) => Ward): Act {
  return {
    move: (moment, draft) => {
      const { temper, seed, time, figure } = moment;
      const { arm, brow, doze, start } = vigilAt(temper, seed, time);
      const reach = Math.max(arm, brow);
      const ward = wardAt(time);
      const [x, , z] = brow > 0 ? ward.brow : ward.arm;
      const { shoulderUp, waistUp, upperArm, foreArm } = figure.sizes;
      // As far over as an arm that is a little bent needs it.
      const far = Math.hypot(x, z) - 0.8 * (upperArm + foreArm);
      const over = clamp(far / (shoulderUp + waistUp), 0.2, 0.95);
      const rests = 0.6 + 0.07 * wander(time / 11, seed ^ 0x613);
      draft.chestTurn[0] +=
        mix(rests, over, reach) - figure.chestTurn[0] + 0.1 * doze - 0.08 * start;
      draft.pelvisTurn[0] += 0.24;
      draft.spine += 0.3 - 0.12 * reach + 0.14 * doze - 0.1 * start;
      draft.round += 0.018 * figure.sizes.limb;
      draft.chestTurn[1] += 0.42 * reach * Math.atan2(x, Math.max(0.1, z));
      // The eyes stay on the face, so the head is held against the bend of the back.
      draft.headTurn[0] += -0.5 + 0.12 * reach + 0.95 * doze - 0.2 * start;
      draft.headTurn[2] += 0.14 * doze * (seed & 1 ? 1 : -1);
      draft.lids += 0.95 * doze - 0.3 * start;
      draft.free *= 1 - 0.9 * doze;
    },
    hold: (moment, trunk, pose) => {
      const { temper, seed, time, figure } = moment;
      const { arm, brow } = vigilAt(temper, seed, time);
      const reach = Math.max(arm, brow);
      const ward = wardAt(time);
      const side = nearer(brow > 0 ? ward.brow : ward.arm);
      for (const own of ['L', 'R'] as const) {
        const rest = clasped(moment, pose, own);
        if (reach > 0 && own !== side) {
          // The other hand is left alone, and lies down on the thigh.
          const lies = onThigh(moment, pose, own, 0.8);
          rest.hand = byWay(moment, trunk, own, rest.hand, lies.hand, reach);
          rest.pole = mix3(rest.pole, lies.pole, reach);
          rest.fingers = mix(rest.fingers, lies.fingers, reach);
        }
        pose.hands[own] = rest.hand;
        pose.poles[own] = rest.pole;
        pose.fingers[own] = rest.fingers;
      }
      // The mug, or the book, stands on the floor beside the stool.
      putDown(figure, pose);
      if (reach <= 0) return;
      const over = handOver(moment, ward, brow);
      const { hand } = pose.hands[side] ? { hand: pose.hands[side] } : over;
      const way = byWay(moment, trunk, side, hand, over.hand, reach);
      // Up and over, so that it comes down on them instead of sliding there.
      const arc = 0.1 * Math.sin(Math.PI * reach);
      pose.hands[side] = { p: add(way.p, [0, arc, 0]), q: way.q };
      pose.poles[side] = mix3(pose.poles[side], over.pole, reach);
      pose.fingers[side] = mix(pose.fingers[side], over.fingers, reach);
    },
  };
}

/** Puts what somebody held on the floor beside them, or out of sight if it cannot stand there. */
export function putDown({ things, sizes }: LifeFigure, pose: LifePose): void {
  const [thing] = things;
  if (!thing) return;
  if (thing.name !== 'mug') {
    pose.thingSize = 0.001;
    pose.partSize = 0.001;
    return;
  }
  const goal: V3 = [-0.36 * sizes.limb, 0.048, 0.16];
  pose.thing = { p: sub(goal, thing.at), q: [0, 0, 0, 1] };
}
