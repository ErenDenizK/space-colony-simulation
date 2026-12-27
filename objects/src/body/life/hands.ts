/** Where hands rest while they have nothing to do, and how they get there. */

import { legOf, type LifePose, openHand, type Side, signOf } from './figure.ts';
import {
  add,
  clamp,
  dot,
  type Frame,
  length,
  mix,
  mix3,
  mixTurnBy,
  outOf,
  rotate,
  scale,
  sub,
  turnFrom,
  unit,
  type V3,
} from './math.ts';
import {
  actSlot,
  type Draft,
  handNear,
  facing,
  hanging,
  type Moment,
  type Trunk,
} from './moment.ts';
import { stanceAt } from './legs.ts';
import { doing } from './temper.ts';
import { chance, ease, slotAt, swing, wander, detour } from './time.ts';

/** Somewhere for a hand to be: the hand, where its elbow points, and the bend of its fingers. */
export interface Rest {
  hand: Frame;
  pole: V3;
  fingers: number;
}

/** Inner side of the palm, and the first joints of the fingers, in the space of a hand. */
export const PALM: V3 = [0, -0.06, -0.02];

/** A hand that touches a place with its palm. */
export function palmOn(size: number, place: V3, fingers: V3, behind: V3, point: V3 = PALM): Frame {
  const q = turnFrom(scale(fingers, -1), behind);
  return { p: sub(place, rotate(q, scale(point, size))), q };
}

/** Brings a hand up from the side, with the palm turned inward on its way. */
export function byWay(
  moment: Moment,
  trunk: Pick<Trunk, 'chest'>,
  side: Side,
  from: Frame,
  to: Frame,
  share: number,
): Frame {
  const s = signOf(side);
  const { q } = handNear(moment, trunk, [0, 0, 0], [-s * 0.2, -0.15, 1], [s, 0, 0.1]);
  // A hand may swing past its goal, but it hardly turns any farther there.
  const past = Math.max(0, share - 1);
  const turned = Math.max(0, Math.min(1, share)) + 0.06 * Math.tanh(past / 0.06);
  return { p: mix3(from.p, to.p, share), q: mixTurnBy(from.q, q, to.q, turned) };
}

/**
 * An arm that hangs. Every shift of the body sets it swinging, in the beat of a pendulum. The same
 * push swings it farther where the weight is small, for less pulls it back.
 */
function dangling(moment: Moment, side: Side): { forward: number; out: number } {
  const { temper, time, seed, figure, turn, who } = moment;
  const { since, step } = stanceAt(moment);
  const k = (figure.sizes.upperArm + figure.sizes.foreArm) / 0.5;
  // An arm of 50 cm that is a little bent swings about once in 1.25 seconds on Earth.
  const beat = 1.25 * temper.fall * Math.sqrt(k);
  const damping = 0.075 * Math.sqrt(temper.fall);
  const far = Math.min(1.9, temper.fall) * k;
  const push = swing(since, beat, damping) * step * far;
  // The arm that has just finished a sentence is dropped, and swings on.
  const drops = side === 'L' && turn.speaker === who && figure.doing === 'talking' ? 1 : 0;
  const dropped = drops * swing(time - turn.to - 0.25, beat, damping) * far * fadeIn(moment);
  return {
    forward:
      0.062 * push * (side === 'L' ? 1 : -0.8) -
      0.07 * dropped +
      0.008 * wander(time / beat, seed ^ (side === 'L' ? 71 : 72)),
    out: 0.018 * Math.abs(push) * signOf(side) * Math.sign(push),
  };
}
/** A swing belongs to its turn, and has to be over when that is. */
const fadeIn = ({ time, turn }: Moment): number => ease((turn.start + turn.seconds - time) / 0.8);

/** Beyond this lean a back asks for a hand on the thigh, for one on the hip carries nothing. */
const BOWED = 0.34;

/** Chance from which on a hand goes to the chin. Nobody holds a heavy arm up there for long. */
const chinFrom = ({ temper }: Moment): number =>
  0.95 - 0.04 * temper.old + 0.1 * Math.min(1, temper.load);

/** What the hand of somebody who stands does when it has nothing to hold. */
export function restingHand(
  moment: Moment,
  trunk: Trunk,
  side: Side,
  pose: LifePose,
  plays = false,
): Rest {
  const { temper, figure } = moment;
  const { sizes } = figure;
  const s = signOf(side);
  const { forward, out } = dangling(moment, side);
  // A resting arm is bent by the pull of its own muscles, until its weight has the same say.
  const bent = Math.min(0.24, 0.078 * temper.float) * (sizes.upperArm / 0.262);
  const hung = hanging(moment, trunk, side, forward + bent, out + 0.2 * bent);
  const hand: Frame = { p: add(hung.hand.p, [0, 0.45 * bent, 0]), q: hung.hand.q };
  const { pole } = hung;
  const slot = actSlot(moment, 10 * temper.slow, side === 'L' ? 17 : 18);
  const kind = slot.roll(1);
  const tense = clamp(temper.brace + 0.4 * temper.sink, 0, 1);
  if (plays || kind < 0.6 * (1 - 0.6 * tense)) return { hand, pole, fingers: 0 };
  const up = 1.2 * temper.slow * temper.lift;
  const down = 0.95 * temper.slow * mix(1, temper.fall, 0.8);
  const share = doing(temper, slot.into, 0.6, slot.seconds, up, down);
  const onBody = { chest: trunk.waist };
  let place: Frame;
  let elbow: V3;
  let fingers = 0.05;
  let behind = false;
  const support = 0.12 + 0.4 * temper.brace;
  if (kind > chinFrom(moment)) {
    // At the chin, with bent fingers beside the jaw and the elbow close to the body.
    fingers = 0.8;
    const jaw = outOf(trunk.head, scale([s * 0.064, -0.03, 0.062], sizes.head));
    const q = turnFrom(
      rotate(trunk.head.q, [s * 0.28, -0.9, 0.2]),
      rotate(trunk.head.q, [s * 0.75, -0.1, 0.65]),
    );
    // The first joints of the fingers touch, not their tips: those are bent back into the hand.
    place = { p: sub(jaw, rotate(q, scale([0, -0.1, -0.024], sizes.hand))), q };
    elbow = [s * 0.45, -1, 0.2];
  } else if (temper.stoop > BOWED) {
    const rest = propped(moment, trunk, pose, side);
    [place, elbow, fingers] = [rest.hand, rest.pole, rest.fingers];
  } else if (kind > 0.95 - support) {
    // In the small of the back, which carries the most.
    behind = true;
    place = handNear(
      moment,
      onBody,
      [s * 0.155, -0.03, -0.105],
      [-s * 0.85, -0.4, -0.2],
      [s * 0.15, 0.1, -1],
    );
    place = {
      p: add(place.p, rotate(trunk.waist.q, [0, 0, 0.07 - sizes.chestDeep * 0.9])),
      q: place.q,
    };
    elbow = [s, -0.1, -0.75];
  } else {
    // On the hip.
    place = handNear(
      moment,
      onBody,
      [s * 0.215, 0.015, 0.035],
      [-s * 0.75, -0.55, 0.42],
      [s * 0.5, 0.25, 0.75],
    );
    elbow = [s, -0.1, -0.7];
  }
  const way = byWay(moment, trunk, side, hand, place, share);
  const arc = 0.09 * detour(share);
  return {
    hand: {
      p: add(way.p, rotate(trunk.chest.q, [s * arc * 0.7, 0, behind ? -0.4 * arc : arc])),
      q: way.q,
    },
    pole: mix3(pole, elbow, share),
    fingers: fingers * share,
  };
}

/**
 * A palm above the knee of somebody who stands bent: the arm is a strut, and carries a part of the
 * trunk that the back would have to hold.
 */
export function propped(
  { figure }: Moment,
  { chest, shoulders }: Trunk,
  pose: LifePose,
  side: Side,
): Rest {
  const { sizes } = figure;
  const { limb } = sizes;
  const s = signOf(side);
  const { hip, knee } = legOf(figure, pose, side);
  const { right, ahead } = facing(chest);
  const shoulder = shoulders[side];
  // As low on the thigh as an arm that is almost straight gets: a line that meets a ball.
  const reach = 0.93 * (sizes.upperArm + sizes.foreArm);
  const front = add(scale(ahead, 0.078 * limb), scale(right, s * 0.05 * limb));
  const [from, way] = [sub(add(hip, front), shoulder), sub(knee, hip)];
  const [a, b] = [dot(way, way), dot(way, from)];
  const inside = Math.max(0, b * b - a * (dot(from, from) - reach * reach));
  const along = clamp((Math.sqrt(inside) - b) / a, 0.15, 0.9);
  const place = add(add(hip, front), scale(way, along));
  const fingers = add(add(scale(right, -s * 0.2), scale(ahead, 0.1)), [0, -1, 0]);
  return {
    hand: palmOn(sizes.hand, place, fingers, add(add(ahead, scale(right, s * 0.5)), [0, 0.2, 0])),
    pole: add(add(scale(right, s * 0.9), scale(ahead, -0.6)), [0, 0.1, 0]),
    fingers: 0.2,
  };
}

/** Tilts the head into a hand that holds the chin. */
export function chinInHand(moment: Moment, side: Side, draft: Draft): void {
  const { temper } = moment;
  const slot = actSlot(moment, 10 * temper.slow, side === 'L' ? 17 : 18);
  if (slot.roll(1) <= chinFrom(moment)) return;
  const share = doing(
    temper,
    slot.into,
    1,
    slot.seconds,
    1.2 * temper.slow * temper.lift,
    temper.slow,
  );
  draft.headTurn[2] -= 0.1 * signOf(side) * share;
  draft.headTurn[0] += 0.05 * share;
  draft.free *= 1 - 0.5 * share;
}

/** A palm on the thigh. `along` is 0 at the hip and 1 at the knee, over which the fingers droop. */
export function onThigh(moment: Moment, pose: LifePose, side: Side, along: number): Rest {
  const { figure } = moment;
  const { limb, hand } = figure.sizes;
  const s = signOf(side);
  const { hip, knee } = legOf(figure, pose, side);
  const way = unit(sub(knee, hip));
  // Its upper side, which is the front of a leg that stands.
  const up = unit(sub([0, 1, 1], scale(way, way[1] + way[2])));
  const thick = (0.083 - 0.014 * along) * limb + 0.004;
  const place = add(add(mix3(hip, knee, along), scale(up, thick)), [s * 0.012, 0, 0]);
  const droop = 0.8 * ease((along - 0.66) / 0.42);
  const fingers = add(add(way, [-s * 0.3, 0, 0]), scale(up, 0.12 - droop));
  return {
    hand: palmOn(hand, place, fingers, add(up, scale(way, droop))),
    // The elbow comes down onto the thigh as the hand goes to the knee.
    pole: mix3([s * 0.7, -0.3, -0.65], [s * 0.35, -0.75, -0.6], ease((along - 0.56) / 0.42)),
    fingers: openHand(figure) + 0.35 * droop,
  };
}

/** A forearm on the table, with the hand flat. */
export function onTable(
  moment: Moment,
  { shoulders }: Trunk,
  tableMeters: number,
  side: Side,
): Rest {
  const { figure } = moment;
  const s = signOf(side);
  const k = figure.sizes.upperArm / 0.262;
  // Whoever hangs over the table has to reach farther ahead, or the arm would fold up below.
  const usual = figure.pelvis[2] + 0.42 * k;
  const more = shoulders[side][2] + 0.24 * k - usual;
  return {
    hand: palmOn(
      figure.sizes.hand,
      [s * 0.17 * k, tableMeters + 0.004, usual + (more + Math.hypot(more, 0.05)) / 2],
      [-s * 0.55, 0.02, 0.8],
      [0, 1, 0.05],
    ),
    pole: [s * 2.7, -0.6, -1],
    fingers: openHand(figure),
  };
}

/**
 * How far one hand has let go of what two hands held, for somebody who sits. The worn out hold a mug
 * in one hand and let the other one lie, and so do those whose years ask for support.
 */
export function letGo({ temper, time, seed }: Moment, salt: number): number {
  const slot = slotAt(time, 15 * (0.6 + 0.4 * temper.slow), seed ^ salt);
  const wish = 0.42 + 0.5 * temper.sink + 0.3 * temper.brace;
  const on = (index: number): number => (chance(seed ^ (salt + 1), index) < wish ? 1 : 0);
  const [last, next] = [on(slot.index - 1), on(slot.index)];
  if (last === next) return next;
  const share = doing(temper, slot.into, 0, Infinity, 1.15 * temper.slow, 1);
  return last + (next - last) * share;
}

/**
 * Keeps wrist and palm in front of the ribs. A deep bend brings the chest to the hands, and hands
 * that hold something together have to give way together. Returns how far they move ahead.
 */
export function clearOfChest(
  { figure }: Moment,
  { chest }: Trunk,
  hands: readonly Frame[],
  roomMeters: number,
): V3 {
  const { sizes } = figure;
  const [wide, deep] = [sizes.shoulderHalf * 0.95 + roomMeters, sizes.chestDeep + roomMeters];
  const ahead = rotate(chest.q, [0, 0, 1]);
  const right = rotate(chest.q, [1, 0, 0]);
  const up = rotate(chest.q, [0, 1, 0]);
  // The farthest of them counts, with no corner where another one takes its place.
  let sum = 0;
  for (const hand of hands)
    for (const point of [[0, 0, 0], scale(PALM, sizes.hand)] as const) {
      const off = sub(outOf(hand, point), chest.p);
      const at = (axis: V3): number => off[0] * axis[0] + off[1] * axis[1] + off[2] * axis[2];
      const [x, y, z] = [at(right) / wide, at(up), at(ahead)];
      const inside = 1 - x * x;
      // It fades toward every edge, so that no hand is thrown out as it passes one.
      const near =
        ease(inside * 2.5) *
        ease((y + 0.2) / 0.16) *
        ease((sizes.neckUp - y) / 0.1) *
        ease((z + 0.6 * deep) / (0.6 * deep));
      if (near === 0) continue;
      const below = 1 - clamp(-y / 0.2, 0, 1);
      const over = deep * Math.sqrt(inside) * Math.sqrt(below) - z + 0.02;
      if (over > 0) sum += ((near * over * over) / (over + 0.03)) ** 8;
    }
  return scale(ahead, sum ** 0.125);
}

/** Way from a hand to a place that is no farther than an arm. */
export const heldOut = ({ toward, figure }: Moment, from: V3, share: number): V3 => {
  const way = sub(toward, from);
  const arm = figure.sizes.upperArm + figure.sizes.foreArm;
  return scale(way, (arm * share) / (length(way) || 1));
};
