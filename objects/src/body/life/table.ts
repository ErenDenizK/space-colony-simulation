/** What people do while they sit: a mug that warms both hands, and a book. */

import { legOf, type LifePose, PAGE_LEAN, type Side, SIDES, signOf } from './figure.ts';
import {
  add,
  after,
  back,
  clamp,
  type Frame,
  mix,
  mix3,
  motion,
  outOf,
  rotate,
  scale,
  sub,
  type Turn as Quaternion,
  turnOf,
  type V3,
} from './math.ts';
import { byWay, clearOfChest, letGo, onTable, onThigh, type Rest, restingHand } from './hands.ts';
import { cupTurn, TURNED, type Turning } from './apart.ts';
import { figureIsChild } from './legs.ts';
import { type Act, actSlot, carry, type Moment, partly, type Trunk, turnPoles } from './moment.ts';
import { leaningAt } from './posture.ts';
import { arrive } from './temper.ts';
import { chance, during, ease, slotAt, wander, detour } from './time.ts';

/** How low the hands rest: tired, old, or heavy arms look for the lap or for the table. */
const lowness = ({ temper }: Moment): number =>
  clamp(
    0.1 + 1.7 * temper.load + 0.9 * temper.sink * (1 - 0.7 * temper.light) + 0.35 * temper.old,
    0,
    1,
  );

/** Where a mug or a book can be put down, or how low it is held by somebody on their feet. */
function support({ figure, room, seat }: Moment, trunk: Trunk, height: number): V3 {
  const [thing] = figure.things;
  const [hx, hy, hz] = figure.pelvis;
  const { limb, thigh } = figure.sizes;
  const low: V3 =
    room.tableMeters === undefined
      ? [hx + 0.01, hy + 0.075 * limb + height, hz + thigh * 0.52]
      : [thing!.at[0], room.tableMeters + height, thing!.at[2] + 0.07];
  if (seat.up === 0) return low;
  const held = outOf(trunk.moved, add(thing!.at, [0, -0.1 * limb, -0.03]));
  return mix3(low, held, ease(seat.up * 1.6));
}

/**
 * Keeps what is held above a table top, by going softly up to it, and an arm's bend ahead of the
 * shoulders of somebody who hangs over the table.
 */
function overTable({ room, figure }: Moment, { shoulders }: Trunk, at: V3, height: number): V3 {
  if (room.tableMeters === undefined) return at;
  const over = at[1] - room.tableMeters - height;
  const soft = 0.02;
  const k = figure.sizes.upperArm / 0.262;
  const more = (shoulders.L[2] + shoulders.R[2]) / 2 + 0.27 * k - at[2];
  return [
    at[0],
    room.tableMeters + height + (over + Math.hypot(over, soft)) / 2,
    at[2] + (more + Math.hypot(more, 0.04)) / 2,
  ];
}

/** Forearms that lie on a table push the elbows out and up, for they cannot go through it. */
function elbowsOut({ room }: Moment, pose: LifePose): void {
  if (room.tableMeters === undefined) return;
  for (const side of SIDES) pose.poles[side] = [signOf(side) * 2.7, -0.6, -1];
}

/** How far down a thigh a hand lies: at the knee to lean on it, and closer for a push. */
function thighPlace(moment: Moment, { shoulders }: Trunk, pose: LifePose, side: Side): number {
  const { temper, seat, figure } = moment;
  const wish = 0.62 + 0.34 * leaningAt(moment).lean + 0.05 * temper.sink + 0.14 * seat.push;
  // A chest that lies on the thighs leaves room only ahead of the shoulders.
  const { hip } = legOf(figure, pose, side);
  const long = 0.9 * figure.sizes.thigh;
  const ahead = (shoulders[side][2] + 0.17 * figure.sizes.limb - hip[2]) / long;
  const more = ahead - wish;
  const left = Math.max(0.05, 1.04 - wish);
  return (
    wish + left * Math.tanh(((more + Math.hypot(more, 0.08)) / 2 / left) * ease(1 - 2 * seat.up))
  );
}

/** What the hand does that has let go: it lies on the table, or on the thigh, or hangs from it. */
function idleHand(moment: Moment, trunk: Trunk, pose: LifePose, side: Side): Rest {
  const { room, temper, time, seed } = moment;
  const { tableMeters } = room;
  const rest =
    tableMeters === undefined
      ? onThigh(moment, pose, side, thighPlace(moment, trunk, pose, side))
      : onTable(moment, trunk, tableMeters, side);
  // Fingers that drum, or that turn over a fold of cloth.
  const drums = slotAt(time, 7, seed ^ 0x2c1);
  const on = chance(seed ^ 0x2c2, drums.index) < 0.35 * (1 - temper.sink) ? 1 : 0;
  const drum =
    on * during(drums.into, 0.5, 3.4, 0.4, 0.4) * Math.max(0, Math.sin(time * Math.PI * 2 * 2.3));
  rest.hand = {
    p: add(rest.hand.p, clearOfChest(moment, trunk, [rest.hand], 0.035)),
    q: rest.hand.q,
  };
  const { up } = moment.seat;
  if (up > 0) {
    // It only hangs. Those who hold something in the other hand do not strike a pose.
    const stands = restingHand(moment, trunk, side, pose, true);
    const gone = ease(up * 1.25 - 0.25);
    rest.hand = byWay(moment, trunk, side, rest.hand, stands.hand, gone);
    rest.pole = mix3(rest.pole, stands.pole, gone);
    rest.fingers = mix(rest.fingers, stands.fingers, gone);
  }
  return { ...rest, fingers: rest.fingers - 0.14 * drum };
}

/** One reason or the other, without a kink where they change places. */
const either = (a: number, b: number): number => 1 - (1 - a) * (1 - b);

/** Moves one hand from what it held over to where it rests, and up again to talk. */
function parted(moment: Moment, trunk: Trunk, pose: LifePose, side: Side, share: number): void {
  if (share === 0) return;
  const { voice, temper, time, seed } = moment;
  const rest = idleHand(moment, trunk, pose, side);
  const held = pose.hands[side];
  // Out to the side and over the rim, not through what the other hand holds.
  const off = detour(share);
  const s = side === 'L' ? 1 : -1;
  const talk = voice * (1 - 0.8 * temper.sink) * temper.size;
  const lift: V3 = [
    0.05 * talk * wander(time * 1.2, seed ^ 0x2c4),
    talk * (0.09 + 0.05 * wander(time * 1.5, seed ^ 0x2c5)),
    0.04 * talk,
  ];
  const { q } = byWay(moment, trunk, side, held, rest.hand, share);
  pose.hands[side] = {
    p: add(mix3(held.p, add(rest.hand.p, scale(lift, share)), share), [
      s * 0.05 * off,
      0.03 * off,
      0,
    ]),
    q,
  };
  pose.poles[side] = mix3(pose.poles[side], rest.pole, share);
  pose.fingers[side] = mix(pose.fingers[side], rest.fingers, share);
}

interface Sip {
  /** 0 with the mug at rest, 1 with it at the lips. */
  near: number;
  blow: number;
  tilt: number;
}

interface PutDown {
  /** 1 with the mug on the table, and 1 with both hands away from it. */
  down: number;
  off: number;
}

/** A mug is put down on a table, waits there, and is taken up again. */
function putDownAt({ room, temper, time, seed, aloof }: Moment): PutDown {
  if (room.tableMeters === undefined) return { down: 0, off: 0 };
  if (aloof !== 0) {
    // The cup stays where it is, with both hands around it, and is hardly ever drunk from.
    const slot = slotAt(time, 31, seed ^ 0x2f6);
    const lifts = chance(seed ^ 0x2f5, slot.index) < 0.45 ? 1 : 0;
    return { down: 1 - lifts * during(slot.into, 2, 15, 1.7, 1.8), off: 0 };
  }
  const { slow, fall, lift, sink, pause } = temper;
  const { index, into, seconds } = slotAt(time, 24 * pause, seed ^ 0x2f7);
  const roll = (question: number): number => chance(seed ^ (0x2f8 + question), index);
  if (roll(0) > 0.7 + 0.25 * sink) return { down: 0, off: 0 };
  const from = 1 + 0.25 * seconds * roll(1);
  const lowers = 0.8 * slow * mix(1, fall, 0.6);
  const lifts = 0.8 * slow * lift;
  const leaves = 0.75 * slow;
  const to = Math.min(seconds, from + lowers + 2 * leaves + lifts + 3.5 + 6 * roll(2) + 4 * sink);
  return {
    down: during(into, from, to, lowers, lifts),
    off: during(into, from + lowers + 0.1, to - lifts - 0.15, leaves, leaves),
  };
}

function sipAt(moment: Moment): Sip {
  const { temper, speaksAt } = moment;
  const { slow, fall, lift } = temper;
  const slot = actSlot(moment, 9 * slow, 11);
  const up = 1.05 * slow * lift;
  // Arms are lowered against the weight, or let down by it.
  const down = 1.1 * slow * mix(1, fall, 0.6);
  const blows = slot.roll(1) < 0.45 ? 1.5 : 0;
  const drinks = (1.1 + 0.8 * slot.roll(2)) * Math.sqrt(slow);
  const total = 0.4 + up + blows + drinks + down;
  const { into, start } = slot;
  // Nobody speaks into a mug, and the weary often only hold it.
  const talks = [0.3, 0.5, 0.75, 1].some((share) => speaksAt(start + total * share));
  if (talks || slot.roll(3) < 0.18 + 0.5 * temper.rest) return { near: 0, blow: 0, tilt: 0 };
  const hurry = Math.min(1, (slot.seconds - 0.2) / total);
  const t = into / hurry - 0.4;
  // Nobody drinks on the way up from a seat, or from a mug that stands on the table.
  const calm = (1 - moment.seat.busy) * (1 - putDownAt(moment).down);
  return {
    near:
      calm *
      (arrive(t / up, { ...temper, miss: temper.miss * 0.3 }) -
        ease((t - total + 0.4 + down) / down)),
    blow: blows ? calm * during(t, up, up + blows, 0.3, 0.3) : 0,
    tilt: calm * during(t, up + blows, up + blows + drinks, 0.45, 0.4),
  };
}

/** Height of a mug from its middle to its foot. */
const MUG_HALF = 0.048;

export const mug: Act = {
  waits: true,
  move: (moment, draft) => {
    const { near, tilt, blow } = sipAt(moment);
    const { load, old, sink } = moment.temper;
    // Under a great weight, or in weak hands, the head comes down to the mug.
    const bow = near * (0.1 + 0.3 * load + 0.12 * old);
    draft.chestTurn[0] += bow;
    draft.spine += 0.1 * near * (load + old + sink);
    draft.headTurn[0] += 0.1 * near + 0.08 * blow - 0.24 * tilt;
    draft.free = 1 - 0.85 * near;
    draft.lids += 0.22 * near * (1 - 0.4 * blow);
    draft.jaw += 0.18 * blow;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, time, seed, voice, shake, room } = moment;
    const [thing] = figure.things;
    const { near, tilt, blow } = sipAt(moment);
    // Arms that weigh little stay where they are, away from the body.
    const home = outOf(trunk.moved, add(thing!.at, [0, 0.055 * temper.light, 0.03 * temper.light]));
    const { lean } = leaningAt(moment);
    // Both hands hold on to the cup of whoever does not talk.
    const free = either(moment.aloof ? 0 : letGo(moment, 0x2b1), moment.seat.push);
    // Elbows on the thighs carry the mug out between the knees.
    const { limb, thigh } = figure.sizes;
    const between: V3 = [-0.035, figure.pelvis[1] + 0.045 * limb, figure.pelvis[2] + thigh * 0.93];
    const low =
      room.tableMeters === undefined
        ? mix3(support(moment, trunk, 0.05), between, lean)
        : support(moment, trunk, 0.05);
    const idle: V3 = [
      0.008 * wander(time * 0.31, seed ^ 21) + 0.03 * voice * wander(time * 1.1, seed ^ 22),
      0.006 * wander(time * 0.23, seed ^ 23) + 0.03 * voice * (0.4 + wander(time * 1.3, seed ^ 24)),
      0.012 * voice * wander(time * 0.9, seed ^ 25),
    ];
    const wanted = add(
      mix3(home, low, Math.max(lowness(moment), lean)),
      scale(idle, temper.size + 0.2),
    );
    const resting = overTable(moment, trunk, wanted, 0.05);
    const angle = 0.1 * near + 0.62 * tilt;
    const turn = turnOf(-angle, 0.12 * wander(time * 0.19, seed ^ 26) * (1 - near), 0);
    // The near edge of the rim meets the lower lip.
    const lip = outOf(trunk.head, scale(figure.mouth, figure.sizes.head));
    const rim = add(rotate(turn, [0, 0.045, -0.04]), [0, 0.004, -0.004]);
    const lips = add(sub(lip, rim), [0, -0.02 * blow, 0.035 * blow]);
    // A tremor grows as the goal comes near.
    const held = add(mix3(resting, lips, near), scale(shake, 0.6 + near));
    const { down, off } = putDownAt(moment);
    const { aloof } = moment;
    const place: V3 = [
      thing!.at[0] + 0.55 * TURNED * thing!.at[2] * aloof,
      (room.tableMeters ?? 0) + MUG_HALF,
      thing!.at[2] + (aloof ? 0.02 : 0.07),
    ];
    const at = mix3(held, place, down);
    turnPoles(moment, trunk, pose);
    elbowsOut(moment, pose);
    const sculpted = { p: thing!.at, q: thing!.turn };
    const around: Turning = aloof ? cupTurn(moment) : { cup: 0, hands: 0, open: 0 };
    const turnedBy = (angle: number): Frame =>
      motion(sculpted, { p: at, q: angle ? after(turn, turnOf(0, angle * down, 0)) : turn });
    const moved = turnedBy(around.cup);
    // The hands stand askew to whoever they belong to, as the shoulders do.
    const grip = turnedBy(around.hands + 0.45 * aloof * down);
    carry(moment, pose, 'L', grip);
    carry(moment, pose, 'R', grip);
    pose.fingers = { L: -0.22 * around.open, R: -0.22 * around.open };
    const clear = clearOfChest(moment, trunk, [pose.hands.L, pose.hands.R], 0.035);
    if (off > 0 || aloof) pose.thing = { p: add(moved.p, scale(clear, 1 - near)), q: moved.q };
    else pose.carrier = 'R';
    for (const side of SIDES)
      pose.hands[side] = {
        ...pose.hands[side],
        p: add(pose.hands[side].p, scale(clear, 1 - near)),
      };
    // Unsteady hands come back to help on the way up.
    const helps = near * clamp(1.6 * temper.old + temper.load, 0, 1);
    // One hand is enough for a rare sip, and the other one stays on the table.
    const spare = aloof ? ease(1.6 * (1 - down)) : free;
    parted(moment, trunk, pose, 'L', either(spare * (1 - helps), off));
    parted(moment, trunk, pose, 'R', off);
    // The mouth is turned away from the table, so the elbow would fly up on the way there.
    if (aloof) pose.poles.R = mix3(pose.poles.R, [-0.35, -0.9, 0.25], ease(near * 2.5));
    slosh(moment, pose, turn, near);
  },
};

/**
 * Tea stays level when a mug tilts, and rocks after every stop. Its beat comes from the width of the
 * mug and from the weight: 3.6 times in a second on Earth, and 2.2 times on Mars.
 */
function slosh(moment: Moment, pose: LifePose, turn: Quaternion, near: number): void {
  const { temper, time, seed, gust } = moment;
  const beat = 0.276 * temper.fall;
  // Walls that tremble in the wind pass it on to the cup.
  const rocks =
    0.05 * temper.fall * (0.3 + Math.sin(Math.PI * clamp(near, 0, 1))) + 0.1 * gust.rattle;
  const wave = Math.sin((time / beat) * Math.PI * 2);
  const [x, z] = [wander(time * 0.9, seed ^ 0x2d1), wander(time * 0.9, seed ^ 0x2d2)];
  const level = back(turn);
  const calm = 1 / Math.max(1, Math.hypot(level[0], level[2]) / 0.11);
  pose.partTurn = after(
    [
      level[0] * calm,
      0,
      level[2] * calm,
      Math.sqrt(1 - (level[0] * calm) ** 2 - (level[2] * calm) ** 2),
    ],
    turnOf(rocks * x * wave, 0, rocks * z * wave),
  );
}

interface Leafing {
  /** 1 while both hands are needed at the book. */
  both: number;
  /** The hand on its way to the page, and with it. */
  reach: number;
  sweep: number;
  /** Turn of the page, from 0 to 1. */
  page: number;
  /** Size of the page: once it lies unseen in the pages on the left, it shrinks and comes back. */
  size: number;
}

function leafing(moment: Moment): Leafing {
  const { temper } = moment;
  const { slow, fall } = temper;
  const slot = actSlot(moment, (figureIsChild(moment) ? 21 : 15) * (0.5 + 0.5 * slow), 12);
  // Both hands first have to be at the book.
  const way = 1.3 * slow;
  const t = slot.into - way - 0.2;
  const go = 0.6 * slow;
  // The hand lifts the page, and then the page falls by itself.
  const lift = 0.45 * slow;
  const drop = 0.5 * fall;
  const back = 0.75 * slow;
  const landed = go + lift + drop + 0.1;
  const gone = ease((t - landed) / 0.3);
  const again = ease((t - landed - 0.45) / 0.35);
  const page = 0.45 * ease((t - go) / lift) + 0.55 * ease((t - go - lift * 0.7) / drop);
  return {
    both: during(t, -way - 0.1, go + lift + back + way, way, way),
    reach: during(t, 0, go + lift + back, go, back),
    sweep: ease((t - go) / lift) * (1 - ease((t - go - lift) / back)),
    page: page * (1 - ease((t - landed - 0.3) / 0.15)),
    size: 1 - 0.96 * (gone - again),
  };
}

const PAGE_WAY = Math.PI - 2 * PAGE_LEAN;

export const book: Act = {
  waits: true,
  move: (moment, draft) => {
    const { reach: r, sweep } = leafing(moment);
    draft.headTurn[1] += 0.06 * (sweep - r * 0.6);
    draft.chestTurn[0] += 0.02 * r;
  },
  hold: (moment, trunk, pose) => {
    const { figure, time, seed, away, voice, shake } = moment;
    const [thing] = figure.things;
    const home: Frame = { p: thing!.at, q: thing!.turn };
    const low = lowness(moment);
    // A book sinks into the lap when its reader looks up, or can no longer hold it.
    const rests = support(moment, trunk, 0.03);
    const sink = clamp(0.75 * low + 0.3 * away, 0, 1);
    const at = mix3(outOf(partly(trunk.moved, 0.6), thing!.at), rests, 0.55 * sink);
    const drift: V3 = [
      0.006 * wander(time * 0.21, seed ^ 31),
      0.005 * wander(time * 0.27, seed ^ 32) + 0.012 * voice * wander(time * 0.9, seed ^ 33),
      0,
    ];
    const flat = 0.18 * sink + 0.03 * wander(time * 0.17, seed ^ 34);
    const now: Frame = {
      p: overTable(moment, trunk, add(add(at, drift), shake), 0.05),
      q: turnOf(-0.62 + flat, 0.05 * wander(time * 0.13, seed ^ 35), 0),
    };
    const moved = motion(home, now);
    turnPoles(moment, trunk, pose);
    elbowsOut(moment, pose);
    carry(moment, pose, 'L', moved);
    carry(moment, pose, 'R', moved);
    pose.carrier = 'L';

    const { both, reach: r, sweep, page, size } = leafing(moment);
    if (r > 0 || sweep > 0) {
      const angle = PAGE_LEAN + PAGE_WAY * 0.46 * sweep;
      const edge: V3 = [-0.105 * Math.cos(angle), 0.105 * Math.sin(angle) + 0.012, 0.045];
      const start: V3 = [-0.105 * Math.cos(PAGE_LEAN), 0.105 * Math.sin(PAGE_LEAN), -0.035];
      const way = scale(sub(edge, start), thing!.size * r);
      const hand = pose.hands.R;
      pose.hands.R = { p: add(hand.p, rotate(now.q, way)), q: hand.q };
      pose.fingers.R = -0.25 * r + 0.3 * sweep;
    }
    pose.partTurn = turnOf(0, 0, -PAGE_WAY * page);
    pose.partSize = size;
    const free = either(letGo(moment, 0x2b2) * (1 - both), moment.seat.push);
    const clear = clearOfChest(moment, trunk, [pose.hands.L, pose.hands.R], 0.035);
    for (const side of SIDES)
      pose.hands[side] = { ...pose.hands[side], p: add(pose.hands[side].p, clear) };
    parted(moment, trunk, pose, 'R', free);
  },
};
