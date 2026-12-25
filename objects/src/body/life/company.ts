/** What people do with each other, for fun, or against the cold. */

import { type Side, SIDES, signOf } from './figure.ts';
import {
  add,
  clamp,
  type Frame,
  length,
  mix,
  mix3,
  mixFrame,
  mixTurnBy,
  outOf,
  rotate,
  scale,
  sub,
  turnOf,
  type V3,
  within,
} from './math.ts';
import {
  about,
  type Act,
  actSlot,
  carry,
  type Draft,
  handNear,
  hanging,
  HANGING_POLE,
  type Moment,
  partly,
  type Trunk,
  turnPoles,
} from './moment.ts';
import { type Hop, hopAt, hopSeconds } from './temper.ts';
import { chance, during, ease, slotAt, swing, wander } from './time.ts';

/** How far the weight is on the leg that the figure stands on: 1 as sculpted, -1 on the other one. */
export function stanceAt({ temper, time, seed }: Moment): {
  side: number;
  since: number;
  step: number;
} {
  // The heavier the body, the sooner a leg wants to be relieved.
  const slot = slotAt(time, 11 / (1 + 0.8 * temper.load + 0.5 * temper.tired), seed ^ 0x61);
  const at = (index: number): number =>
    chance(seed ^ 0x62, index) < 0.55 ? 1 : chance(seed ^ 0x63, index) * 1.4 - 1;
  const [from, to] = [at(slot.index - 1), at(slot.index)];
  const go = Math.min(1.4 * temper.slow * Math.sqrt(temper.fall), 0.8 * slot.seconds);
  return {
    side: mix(from, to, ease(slot.into / go)),
    since: slot.into - go * 0.4,
    step: (to - from) * (1 - ease((slot.into - slot.seconds) / 0.7 + 1)),
  };
}

/** An arm that hangs swings after every shift of the body, in the beat of a pendulum. */
function dangling(moment: Moment, side: Side): { forward: number; out: number } {
  const { temper, time, seed, figure } = moment;
  const { since, step } = stanceAt(moment);
  const k = (figure.sizes.upperArm + figure.sizes.foreArm) / 0.5;
  // An arm of 50 cm that is a little bent swings about once in 1.25 seconds on Earth.
  const beat = 1.25 * temper.fall * Math.sqrt(k);
  const push = swing(since, beat, 0.075) * step * k;
  return {
    forward:
      0.05 * push * (side === 'L' ? 1 : -0.8) +
      0.008 * wander(time / beat, seed ^ (side === 'L' ? 71 : 72)),
    out: 0.018 * Math.abs(push) * signOf(side) * Math.sign(push),
  };
}

/** Brings a hand up from the side, with the palm turned inward on its way. */
function byWay(
  moment: Moment,
  trunk: Pick<Trunk, 'chest'>,
  side: Side,
  from: Frame,
  to: Frame,
  share: number,
): Frame {
  const s = signOf(side);
  const { q } = handNear(moment, trunk, [0, 0, 0], [-s * 0.2, -0.15, 1], [s, 0, 0.1]);
  return { p: mix3(from.p, to.p, share), q: mixTurnBy(from.q, q, to.q, share) };
}

/** Places a hand that hangs, or that has found a place on the body. */
function restingHand(
  moment: Moment,
  trunk: Trunk,
  side: Side,
  plays = false,
): { hand: Frame; pole: V3; fingers: number } {
  const { temper, figure } = moment;
  const s = signOf(side);
  const { forward, out } = dangling(moment, side);
  // Without much weight an arm does not hang straight, but floats a little bent before the body.
  const { light } = temper;
  const hand = hanging(moment, trunk, side, forward + 0.05 * light, out + 0.018 * light);
  const slot = actSlot(moment, 10 * temper.slow, side === 'L' ? 17 : 18);
  const kind = slot.roll(1);
  const pole = rotate(trunk.moved.q, HANGING_POLE(side));
  if (plays || kind < 0.22) return { hand, pole, fingers: 0 };
  const up = 1.2 * temper.slow;
  const down = 0.95 * temper.slow * mix(1, temper.fall, 0.6);
  const share = during(slot.into, 0.6, slot.seconds, up, down);
  let place: Frame;
  let elbow: V3 = [s, 0, -0.55];
  if (kind < 0.72 + 0.1 * temper.tired) {
    // On the hip.
    place = handNear(
      moment,
      trunk,
      [s * 0.215, 0.015, 0.035],
      [-s * 0.75, -0.55, 0.42],
      [s * 0.5, 0.25, 0.75],
    );
    elbow = [s, -0.1, -0.7];
  } else {
    // At the cheek or the neck, with the elbow close to the body.
    const cheek = outOf(trunk.head, scale([s * 0.062, 0.018, 0.052], figure.sizes.head));
    const near = handNear(moment, trunk, [0, 0, 0], [-s * 0.3, 0.86, -0.35], [s * 0.75, -0.1, 0.6]);
    place = {
      p: add(cheek, scale(rotate(near.q, [0, 0.105, 0.012]), figure.sizes.hand)),
      q: near.q,
    };
    elbow = [s * 0.5, -1, 0.25];
  }
  const way = byWay(moment, trunk, side, hand, place, share);
  const arc = 0.09 * Math.sin(Math.PI * share);
  return {
    hand: { p: add(way.p, rotate(trunk.chest.q, [s * arc * 0.4, 0, arc])), q: way.q },
    pole: mix3(pole, elbow, share),
    fingers: 0.1 * share,
  };
}

export const talking: Act = {
  move: (moment, draft) => {
    const { voice, temper, time, seed } = moment;
    draft.chestTurn[1] += 0.1 * voice * wander(time * 0.55, seed ^ 81) * temper.size;
    draft.chestTurn[0] += 0.03 * voice;
  },
  hold: (moment, trunk, pose) => {
    const { turn, who, temper, time, seed, shake, figure, rest } = moment;
    const k = figure.sizes.upperArm / 0.262;
    const speaks = turn.speaker === who;
    // The hand comes up as the voice begins, and is let go when all is said.
    const up = speaks
      ? during(
          time,
          turn.start,
          turn.to + 0.2,
          0.7 * temper.slow,
          0.65 * temper.slow * mix(1, temper.fall, 0.7),
        )
      : 0;
    const low = restingHand(moment, trunk, 'L');
    // Strokes: quick to their place, and then a short hold.
    const beat = 0.85 * (0.4 + 0.6 * temper.slow) * Math.sqrt(temper.fall);
    const stroke = slotAt(time, beat, seed ^ 0x71);
    const at = (index: number): V3 => [
      (chance(seed ^ 0x72, index) - 0.4) * 0.15,
      (chance(seed ^ 0x73, index) - 0.42) * 0.15,
      (chance(seed ^ 0x74, index) - 0.5) * 0.13,
    ];
    const way = mix3(
      at(stroke.index - 1),
      at(stroke.index),
      ease(stroke.into / (stroke.seconds * 0.62)),
    );
    // Against a great weight the hand stays low and close.
    const heavy = clamp(temper.load + 0.3 * temper.tired, 0, 1);
    const talkingHand = within(trunk.moved, rest.handL);
    const gesture: Frame = within(
      about(
        talkingHand.p,
        turnOf(-way[1] * 2.6, way[0] * 2.4, way[0] * 1.6 - way[2] * 2),
        scale(
          add(way, [-0.03 * heavy, -0.1 * heavy, -0.06 * heavy]),
          k * (0.35 + 0.65 * temper.size),
        ),
      ),
      talkingHand,
    );
    const lifted = byWay(moment, trunk, 'L', low.hand, gesture, up);
    const arc = 0.05 * k * Math.sin(Math.PI * up);
    pose.hands.L = {
      p: add(
        add(lifted.p, rotate(trunk.chest.q, [arc * 0.5, 0, arc])),
        scale(shake, 0.3 + 0.7 * up),
      ),
      q: lifted.q,
    };
    pose.poles.L = mix3(low.pole, rotate(trunk.moved.q, figure.arms.L.pole), up);
    pose.fingers.L = mix(0.28 + low.fingers, 0.3 * way[1] * 6, up);
    const right = restingHand(moment, trunk, 'R');
    pose.hands.R = { p: add(right.hand.p, scale(shake, 0.4)), q: right.hand.q };
    pose.poles.R = right.pole;
    pose.fingers.R = -0.1 + right.fingers;
  },
};

interface Play {
  /** Hops in a row, and the seconds since the first one began. */
  hops: number;
  since: number;
  /** Value of `since` at which the next stretch begins. */
  left: number;
  hop: Hop;
  /** 1 while the glider flies or the rabbit dances. */
  fly: number;
  hug: number;
  /** 1 while the thing is held out to somebody. */
  show: number;
}

function playAt(moment: Moment, salt: number): Play {
  const { temper, turn, who, time, hop } = moment;
  const whole = hopSeconds(hop);
  const slot = actSlot(moment, (4.6 + 1.6 * whole) * Math.sqrt(temper.slow), salt);
  const { into, seconds, roll } = slot;
  const kind = roll(1);
  const weary = temper.rest + 0.5 * temper.chill;
  const quiet = kind < weary * 0.8;
  const hops = quiet ? 0 : kind > 0.52 ? 1 + Math.floor(roll(2) * 3) : 0;
  const fits = Math.min(hops, Math.floor((seconds - 0.7) / whole));
  const busy = fits > 0 ? 0.35 + fits * whole : 0;
  const show =
    turn.speaker === who
      ? during(time, turn.start, turn.to + 0.2, 0.75 * temper.slow, 0.7 * temper.slow)
      : 0;
  return {
    hops: fits,
    since: into - 0.35,
    left: seconds - 0.35,
    hop,
    fly: quiet || seconds - busy < 1.6 ? 0 : during(into, busy, seconds, 0.8, 0.8),
    hug: quiet ? during(into, 0.2, seconds, 1 * temper.slow, 1 * temper.slow) : 0,
    show,
  };
}

/** Height over the floor of a row of hops. */
function bounce(
  { hops, since, hop }: Play,
  gravity: number,
): ReturnType<typeof hopAt> & { u: number } {
  const whole = hopSeconds(hop);
  const index = Math.floor(since / whole);
  if (since <= 0 || index >= hops) return { lift: 0, feet: 0, air: 0, u: 0 };
  const into = since - index * whole;
  return { ...hopAt(hop, into, gravity), u: into / whole };
}

function hopping(moment: Moment, draft: Draft, play: Play): void {
  const { lift, feet } = bounce(play, moment.temper.gravity);
  draft.hop += lift;
  const crouch = ease(-lift / play.hop.push);
  draft.chestTurn[0] += 0.2 * crouch;
  draft.headTurn[0] += 0.05 * crouch;
  draft.pelvis[2] -= 0.02 * crouch;
  const droop = Math.min(1, feet / 0.07);
  const toes = -0.5 * droop * droop * (3 - 2 * droop);
  draft.feet.L = [feet, toes];
  draft.feet.R = [feet, toes];
}

/** Way to the face of whoever is spoken to, no longer than an arm. */
const heldOut = ({ toward, figure }: Moment, from: V3, share: number): V3 => {
  const way = sub(toward, from);
  const size = length(way) || 1;
  const arm = figure.sizes.upperArm + figure.sizes.foreArm;
  return scale(way, (arm * share) / size);
};

export const flying: Act = {
  move: (moment, draft) => {
    const play = playAt(moment, 19);
    const { fly, show, hug } = play;
    const { time, temper } = moment;
    hopping(moment, draft, play);
    const phase = flight(moment);
    draft.chestTurn[1] += 0.14 * fly * Math.sin(phase) * temper.size + 0.06 * show;
    draft.chestTurn[2] -= 0.05 * fly * Math.sin(phase);
    draft.pelvis[0] += 0.012 * fly * Math.sin(phase);
    // The eyes go with the glider.
    draft.headTurn[0] += -0.2 * fly * (0.6 + 0.4 * Math.sin(2 * phase + 1)) + 0.12 * hug;
    draft.headTurn[1] += 0.3 * fly + 0.24 * fly * Math.sin(phase);
    draft.headTurn[2] += 0.05 * wander(time * 0.6, moment.seed ^ 91);
    draft.free = 1 - 0.75 * fly;
    draft.jaw += 0.12 * fly;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, shake } = moment;
    const [thing] = figure.things;
    const play = playAt(moment, 19);
    const { fly, show, hug } = play;
    const { lift, feet } = bounce(play, temper.gravity);
    const phase = flight(moment);
    const k = figure.sizes.upperArm / 0.262;
    turnPoles(moment, trunk, pose);
    const size = k * (0.45 + 0.55 * temper.size);
    const loop: V3 = [
      0.17 * Math.sin(phase) * fly,
      (0.055 * Math.sin(2 * phase + 1) + 0.02) * fly,
      0.05 * Math.cos(phase) * fly,
    ];
    // In the air the arm goes up, and it sinks with the knees.
    const high: V3 = [0, clamp(lift * 0.35, -0.03, 0.05) + 0.05 * ease(feet / 0.12), 0];
    const lower: V3 = [
      -0.1 * hug,
      -0.2 * hug - 0.16 * Math.min(1, temper.load) * (1 - fly),
      0.05 * hug,
    ];
    const from = outOf(trunk.moved, thing!.at);
    const out = scale(heldOut(moment, from, 0.32), show * (1 - fly));
    const drop: V3 = [0, -0.1 * show * (1 - fly), 0];
    const shift = add(add(scale(add(loop, add(high, lower)), size), add(out, drop)), shake);
    const bank = turnOf(
      -0.3 * Math.cos(2 * phase + 1) * fly + 0.2 * hug,
      -0.35 * Math.cos(phase) * fly + 0.3 * show,
      0.4 * Math.cos(phase) * fly - 0.4 * hug - 0.3 * show,
    );
    carry(moment, pose, 'L', within(trunk.moved, about(thing!.at, bank, shift)));
    pose.carrier = 'L';
    // An arm that is held out keeps its elbow down.
    pose.poles.L = mix3(pose.poles.L, [0.35, -1, -0.45], Math.max(show, 0.7 * fly));
    const right = restingHand(moment, trunk, 'R', true);
    // The free arm goes out for balance, the farther the longer the flight.
    const spread = ease(feet / 0.16);
    const wide = handNear(
      moment,
      trunk,
      [-0.265, 0.0, 0.15],
      [-0.35, -0.75, 0.5],
      [-0.9, 0.3, 0.3],
    );
    const open = 0.75 * spread + 0.3 * fly * (0.5 + 0.5 * Math.sin(phase));
    pose.hands.R = mixFrame(right.hand, wide, Math.min(1, open));
    pose.poles.R = mix3(right.pole, [-0.6, -0.4, -0.8], open);
  },
};

function flight({ time, seed, temper }: Moment): number {
  return (
    (time * Math.PI * 2) / (2.3 * Math.sqrt(temper.slow)) + 1.6 * wander(time * 0.21, seed ^ 92)
  );
}

export const cuddling: Act = {
  move: (moment, draft) => {
    const play = playAt(moment, 20);
    const { fly, hug, show } = play;
    hopping(moment, draft, play);
    const sway = Math.sin(flight(moment));
    draft.chestTurn[2] += 0.07 * fly * sway;
    draft.pelvis[0] += 0.014 * fly * sway;
    draft.headTurn[2] += 0.09 * fly * sway + 0.22 * hug;
    draft.headTurn[0] += 0.1 * fly + 0.16 * hug - 0.05 * show;
    draft.headTurn[1] += 0.12 * hug;
    draft.lids += 0.55 * hug;
    draft.free = 1 - 0.8 * hug;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, shake } = moment;
    const [thing] = figure.things;
    const play = playAt(moment, 20);
    const { fly, hug, show, since, left, hop, hops } = play;
    const { lift, feet } = bounce(play, temper.gravity);
    const phase = flight(moment);
    turnPoles(moment, trunk, pose);
    const at = outOf(trunk.moved, thing!.at);
    const cheek = outOf(trunk.head, scale([0.02, -0.075, 0.12], figure.sizes.head));
    const close = scale(sub(cheek, at), 0.8 * hug);
    const out = scale(heldOut(moment, at, 0.26), show * (1 - hug));
    const dance: V3 = [
      0.035 * fly * Math.sin(phase),
      0.03 * fly * Math.abs(Math.sin(phase * 1.5)) +
        clamp(lift * 0.3, -0.03, 0.05) +
        0.03 * ease(feet / 0.12),
      0.02 * fly,
    ];
    const heavy: V3 = [0, -0.045 * Math.min(1, temper.load) * (1 - hug), 0];
    const turn = turnOf(
      -0.1 * show,
      0.25 * fly * Math.sin(phase * 0.5),
      0.3 * fly * Math.sin(phase) - 0.2 * hug,
    );
    const moved = within(
      trunk.moved,
      about(
        thing!.at,
        turn,
        add(add(rotate(trunk.moved.q, add(dance, heavy)), add(close, out)), shake),
      ),
    );
    carry(moment, pose, 'L', moved);
    carry(moment, pose, 'R', moved);
    pose.carrier = 'L';
    // Ears of cloth hang back on the way up, fly at the top, and flop when the feet are down again.
    const whole = hopSeconds(hop);
    let flop = 0;
    for (let i = 1; i <= hops; i += 1)
      flop += swing(since - i * whole + 0.38 + hop.pushSeconds, 0.42 * temper.fall, 0.12);
    flop *= 1 - ease((since - left + 0.5) / 0.5);
    const float = Math.min(1, feet / 0.05) * 0.35;
    pose.partTurn = turnOf(
      0.55 * flop - float + 0.12 * fly * Math.sin(phase * 1.5 - 1),
      0,
      0.16 * fly * Math.cos(phase),
    );
  },
};

interface Shivers {
  rub: number;
  stamp: number;
  hunch: number;
  into: number;
}

function shiversAt(moment: Moment, seated: boolean): Shivers {
  const { temper } = moment;
  const slot = actSlot(moment, 6.5 * Math.sqrt(temper.slow), 23);
  const { into, seconds, roll } = slot;
  const kind = roll(1);
  // Who is weary no longer stamps, but only shrinks.
  const rubs = kind < 0.45 - 0.2 * temper.rest;
  const stamps = !rubs && !seated && kind < 0.8 - 0.4 * temper.rest;
  const on = during(into, 0.3, seconds, 0.7, 0.7);
  return {
    rub: rubs ? on : 0,
    stamp: stamps ? on : 0,
    hunch: rubs || stamps ? 0 : on,
    into,
  };
}

export const freezing: Act = {
  move: (moment, draft) => {
    const { figure, temper, time } = moment;
    const { rub, stamp, hunch } = shiversAt(moment, figure.seated);
    draft.chestTurn[0] += 0.09 * hunch + 0.03 * rub;
    draft.headTurn[0] += 0.12 * hunch;
    draft.shrug += (0.012 * hunch + 0.006 * rub) * figure.sizes.limb;
    draft.chestTurn[1] += 0.035 * rub * Math.sin(time * rubBeat(moment));
    draft.free = 1 - 0.5 * hunch;
    draft.lids += 0.3 * hunch;
    if (stamp <= 0) return;
    // A foot is lifted by force, and comes down no faster than it falls.
    const beat = 0.34 + 0.2 * temper.fall + 0.12 * (temper.slow - 1);
    const phase = time / beat;
    const foot = phase - Math.floor(phase);
    const side: Side = Math.floor(phase) % 2 === 0 ? 'L' : 'R';
    const rise = Math.sin(Math.PI * ease(foot * 1.08));
    const height = 0.075 * figure.sizes.limb * stamp * rise * (1 - 0.35 * temper.load);
    draft.feet[side] = [height, -0.16 * stamp * rise];
    const wave = Math.sin(Math.PI * phase);
    const lean = 0.02 * figure.sizes.limb * stamp;
    // Left up means the weight on the right.
    draft.pelvis[0] -= lean * wave;
    draft.pelvis[1] -= 0.006 * stamp * rise;
    draft.chestTurn[2] += 0.03 * stamp * wave;
  },
  hold: (moment, trunk, pose) => {
    const { figure, shake, time, rest } = moment;
    const { rub, hunch } = shiversAt(moment, figure.seated);
    turnPoles(moment, trunk, pose);
    const wave = Math.sin(time * rubBeat(moment));
    const k = figure.sizes.upperArm / 0.262;
    for (const side of SIDES) {
      const s = signOf(side);
      // Each hand runs up and down the other arm.
      const other = side === 'L' ? 'R' : 'L';
      const arm = sub(rest[`arm${other}`].p, rest[`fore${other}`].p);
      const run = scale(arm, (0.034 * k * rub * wave * s) / length(arm));
      const pull: V3 = [-s * 0.006 * hunch, 0.008 * hunch, -0.004 * hunch];
      carry(
        moment,
        pose,
        side,
        within(partly(trunk.moved, 1), {
          p: add(add(run, scale(pull, k)), scale(shake, 0.5)),
          q: [0, 0, 0, 1],
        }),
      );
      pose.fingers[side] = 0.1 * hunch;
    }
  },
};

const rubBeat = ({ temper }: Moment): number => (Math.PI * 2 * 1.9) / Math.sqrt(temper.slow);
