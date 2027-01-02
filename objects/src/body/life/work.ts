/** Work at home: plants, dough, and a radio with its lid off. */

import {
  add,
  after,
  back,
  clamp,
  type Frame,
  mix,
  mix3,
  mixTurn,
  motion,
  outOf,
  rotate,
  scale,
  sub,
  turnFrom,
  turnOf,
  type V3,
  within,
} from './math.ts';
import { shoulderOf } from './figure.ts';
import { byWay, restingHand } from './hands.ts';
import { about, type Act, actSlot, carry, type Moment, partly, turnPoles } from './moment.ts';
import { arrive, doing } from './temper.ts';
import { during, ease, swing, wander, detour } from './time.ts';

/** A place that is chosen anew in every stretch, and the way from the last one. */
const spot = (chosen: (question: number) => number, size: V3, question = 40): V3 => [
  (chosen(question) * 2 - 1) * size[0],
  (chosen(question + 1) * 2 - 1) * size[1],
  (chosen(question + 2) * 2 - 1) * size[2],
];

interface Pour {
  /** Where the can is, next to its sculpted place. */
  at: V3;
  /** Where the other hand holds a leaf. */
  leaf: V3;
  lifted: number;
  pour: number;
  /** 1 while the can hangs down and the plants are only looked at. */
  rests: number;
  since: number;
}

function pourAt(moment: Moment): Pour {
  const { temper } = moment;
  const { slow, load } = temper;
  const slot = actSlot(moment, 7.5 * slow, 13);
  const { into, seconds, roll, before } = slot;
  const go = 1.5 * slow;
  const way = arrive(into / go, temper);
  const size: V3 = [0.11, 0.025, 0.055];
  const resting = roll(1) < 0.1 + 0.6 * temper.rest;
  return {
    at: mix3(spot(before, size), spot(roll, size), way),
    leaf: mix3(spot(before, [0.07, 0.035, 0.04], 50), spot(roll, [0.07, 0.035, 0.04], 50), way),
    lifted: during(into, 0, go * 1.1, go * 0.5, go * 0.5),
    pour: resting ? 0 : during(into, go * 0.85, seconds, 0.7 * slow, 0.6 * slow),
    // The can is lowered against its weight, not dropped, for it is full.
    rests: resting ? during(into, 0.4, seconds, 1.1 * slow, 1.2 * slow * (1 + 0.4 * load)) : 0,
    since: into - go,
  };
}

export const watering: Act = {
  waits: true,
  move: (moment, draft) => {
    const { at, pour, rests } = pourAt(moment);
    const { load } = moment.temper;
    draft.chestTurn[0] += 0.05 * pour - 0.07 * rests * (1 - load);
    draft.chestTurn[1] += at[0] * 1.1;
    draft.pelvisTurn[1] += at[0] * 0.5;
    draft.pelvis[0] += at[0] * 0.16;
    draft.headTurn[1] += at[0] * 1.2;
    draft.headTurn[0] += 0.05 * pour - 0.1 * rests;
    draft.free = 0.55 + 0.45 * rests;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, shake } = moment;
    const [thing] = figure.things;
    const { at, leaf, lifted, pour, rests, since } = pourAt(moment);
    turnPoles(moment, trunk, pose);
    // The plants stand still, so the hands follow the body only a little.
    const sway = partly(trunk.moved, 0.25);
    const grip = thing!.at;
    // What hangs from a hand swings out when the hand stops.
    const loose = swing(since, 0.95 * temper.fall, 0.2) * 0.1 * (1 - pour);
    const level = -0.36 * (1 - pour) + 0.2 * pour + loose;
    const close = 0.05 * Math.min(1, temper.load) * (1 - pour);
    // Above the leaves, so that the water falls on them. A tired arm gets less high.
    const high = 0.15 * figure.sizes.limb * pour * (1 - 0.6 * Math.min(1, temper.load));
    // Hanging from the shoulder, also when the back is bent.
    const k = figure.sizes.upperArm / 0.262;
    const down = add(shoulderOf(figure, trunk.chest, 'R', pose), scale([-0.035, -0.375, 0.16], k));
    const place = mix3(
      add(outOf(sway, grip), [at[0], at[1] + 0.02 * lifted + high, at[2] - 0.02 * lifted - close]),
      down,
      rests * 0.85,
    );
    carry(
      moment,
      pose,
      'R',
      about(grip, turnOf(level + 0.1 * rests, -at[0] * 0.8, 0), add(sub(place, grip), shake)),
    );
    pose.carrier = 'R';
    // Water falls straight down, however the can is held. It starts small at the rose.
    const can = after(turnOf(level + 0.1 * rests, -at[0] * 0.8, 0), thing!.turn);
    const falls = after(turnOf(0, -at[0] * 0.8, 0), thing!.turn);
    pose.partTurn = after(back(can), falls);
    const flicker = 1 + 0.03 * Math.sin(temper.slow * moment.time * 23);
    pose.partSize = Math.max(0.001, ease((pour - 0.35) / 0.5) * flicker);
    const hand = pose.hands.L;
    const pull = 0.02 * pour;
    const home = within(sway, hand);
    pose.hands.L = {
      p: add(home.p, [
        leaf[0] + at[0] * 0.7,
        leaf[1] + 0.05 * lifted + pull - 0.05 * rests,
        leaf[2] + at[2] * 0.6 - 0.05 * lifted - 0.02 * rests,
      ]),
      q: home.q,
    };
    pose.fingers.L = -0.3 * lifted;
  },
};

/** A stream from the rose of the can: places of its drops at a moment, in the space of a figure. */
export function dropsOf(
  moment: Moment,
  hand: { rest: Frame; now: Frame },
  count: number,
  fallMeters: number,
  out: number[],
): number[] {
  out.length = 0;
  const [thing] = moment.figure.things;
  if (thing?.name !== 'can') return out;
  const { pour } = pourAt(moment);
  if (pour < 0.35) return out;
  const { gravity } = moment.temper;
  const can = within(motion(hand.rest, hand.now), { p: thing.at, q: thing.turn });
  const rose = outOf(can, [0, -0.045, 0.27]);
  const dive = rotate(can.q, [0, 0.35, 0.94]);
  // The head of water in the can drives it out: it is the weight again that sets the speed.
  const speed = Math.sqrt(2 * gravity * 0.05 * pour);
  const vy = speed * dive[1];
  const life = (vy + Math.sqrt(vy * vy + 2 * gravity * fallMeters)) / gravity;
  for (let i = 0; i < count; i += 1) {
    const age = ((moment.time / life + i / count) % 1) * life;
    const spread = ((i * 0.618) % 1) - 0.5;
    out.push(
      rose[0] + (dive[0] * speed + spread * 0.1) * age,
      rose[1] + vy * age - (gravity * age * age) / 2,
      rose[2] + dive[2] * speed * age,
    );
  }
  return out;
}

interface Tending {
  /** Turn of the pot. */
  turn: number;
  /** 1 while the other hand is away from the leaves. */
  off: number;
  leaf: V3;
  look: number;
  /** 1 while the arm hangs, for nobody holds a hand up at a plant for long. */
  rests: number;
}

function tendingAt(moment: Moment): Tending {
  const { temper } = moment;
  const { slow } = temper;
  const slot = actSlot(moment, 7 * slow, 14);
  const { into, seconds, roll, before } = slot;
  const go = 1.7 * slow;
  const way = arrive((into - 0.25 * go) / (0.6 * go), temper);
  const size: V3 = [0.03, 0.03, 0.03];
  const looks = roll(1) < 0.3;
  // The heavier the arm, the sooner it is let down.
  const heavy = Math.min(1, temper.load + temper.sink);
  const wish = looks ? 0 : 0.62 + 0.3 * heavy - 0.25 * temper.light;
  const works = Math.max(go, seconds * (0.46 - 0.14 * heavy));
  const [falls, lifts] = [0.95 * slow * mix(1, temper.fall, 0.8), 1.1 * slow * temper.lift];
  return {
    turn: mix(before(2) - 0.5, roll(2) - 0.5, way) * 0.9,
    off: during(into, 0, go, 0.4 * go, 0.4 * go),
    leaf: mix3(spot(before, size), spot(roll, size), way),
    look: looks ? doing(temper, into, go * 0.6, seconds, 0.9 * slow, 1.1 * slow) : 0,
    rests: roll(4) < wish ? during(into, works, seconds, falls, lifts) : 0,
  };
}

export const tending: Act = {
  waits: true,
  move: (moment, draft) => {
    const { look, turn } = tendingAt(moment);
    draft.headTurn[0] += -0.14 * look;
    draft.headTurn[2] += 0.1 * look * Math.sign(turn);
    draft.chestTurn[0] -= 0.05 * look;
    draft.free = 0.8;
  },
  hold: (moment, trunk, pose) => {
    const { figure, temper, time, seed, shake } = moment;
    const [thing] = figure.things;
    const { turn, off, leaf, look, rests } = tendingAt(moment);
    turnPoles(moment, trunk, pose);
    const held = Math.min(1, temper.load + 0.4 * temper.tired);
    const raise: V3 = [0, 0.085 * look - 0.09 * held * (1 - look), 0.02 * look - 0.045 * held];
    const pot = about(
      thing!.at,
      turnOf(-0.12 * look, turn, 0.04 * wander(time * 0.4, seed ^ 41)),
      add(rotate(trunk.moved.q, raise), shake),
    );
    const moved = within(trunk.moved, pot);
    carry(moment, pose, 'L', moved);
    pose.carrier = 'L';
    // The other hand works at the leaves, wherever the pot is, but does not turn with it.
    const place = outOf(moved, thing!.at);
    const other = moment.rest.handR;
    const pluck = 0.006 * Math.sin(time * 5.2) * (1 - off) * Math.max(0, wander(time * 0.7, seed));
    pose.hands.R = {
      p: add(add(place, rotate(partly(trunk.moved, 0.7).q, sub(other.p, thing!.at))), [
        leaf[0] - 0.05 * off - 0.03 * look,
        leaf[1] + 0.045 * off + pluck,
        leaf[2] - 0.05 * off,
      ]),
      q: within(partly(trunk.moved, 0.7), other).q,
    };
    pose.fingers.R = -0.3 * off;
    if (rests > 0) {
      const low = restingHand(moment, trunk, 'R', pose, true);
      const way = byWay(moment, trunk, 'R', pose.hands.R, low.hand, rests);
      const aside = rotate(trunk.chest.q, [-0.06 * detour(rests), 0, 0.05 * detour(rests)]);
      pose.hands.R = { p: add(way.p, aside), q: way.q };
      pose.poles.R = mix3(pose.poles.R, low.pole, rests);
      pose.fingers.R = mix(pose.fingers.R, low.fingers, rests);
    }
    // Leaves nod after every turn of the pot.
    const slot = actSlot(moment, 7 * temper.slow, 14);
    const nod = swing(slot.into - 0.9 * temper.slow, 0.55 * Math.sqrt(temper.fall), 0.09);
    pose.partTurn = turnOf(0.1 * nod + 0.03 * pluck * 60, 0, 0.12 * nod);
  },
};

interface Kneading {
  push: number;
  /** Half turns of the dough so far, and how far this one is. */
  turn: number;
  /** Half turn that it began with. */
  half: number;
  /** Way of the hand up to the forehead, and across it. */
  wipe: number;
  stroke: number;
  /** Straight arms and a hanging head: a pause. */
  lean: number;
}

function kneadingAt(moment: Moment): Kneading {
  const { temper } = moment;
  const { slow, load } = temper;
  const slot = actSlot(moment, 12 * slow, 15);
  const { into, seconds, roll } = slot;
  const pauses = roll(1) < 0.7 * temper.rest;
  const wipes = !pauses && roll(2) < 0.3 + 0.4 * load;
  const spare = pauses ? 0.42 : wipes ? 0.34 : 0;
  const work = seconds * (1 - spare);
  const [up, down] = [1.25 * slow * temper.lift, 1.35 * slow * mix(1, temper.fall, 0.5)];
  const turnFor = 1.3 * slow;
  const beat = 1.15 * (0.55 + 0.45 * slow);
  const phase = into / beat;
  // The push is short, and the way back is long.
  const wave = phase - Math.floor(phase);
  const push = wave < 0.42 ? ease(wave / 0.42) : 1 - ease((wave - 0.42) / 0.58);
  return {
    push: push * during(into, 0, work - turnFor, 0.8, 0.8),
    turn: ease((into - work + turnFor) / turnFor),
    half: Math.abs(slot.index % 2),
    wipe: wipes ? doing(temper, into, work, seconds, up, down) : 0,
    stroke: ease((into - work - 0.85 * up) / (seconds - work - 0.85 * up - 0.75 * down)),
    lean: pauses ? during(into, work, seconds, 1.1 * slow, 1.2 * slow) : 0,
  };
}

export const kneading: Act = {
  waits: true,
  move: (moment, draft) => {
    const { push, turn, wipe, lean } = kneadingAt(moment);
    const { load } = moment.temper;
    const lift = turn * (1 - turn) * 4;
    draft.chestTurn[0] += 0.15 * push + 0.12 * lean + 0.05 * wipe;
    draft.pelvis[2] += 0.035 * push - 0.018;
    draft.pelvis[1] -= 0.006 * push;
    draft.chestTurn[1] += 0.05 * lift;
    draft.headTurn[0] += 0.03 * push + 0.2 * lean - 0.24 * wipe;
    draft.headTurn[1] -= 0.12 * wipe;
    draft.shrug += 0.014 * lean + 0.006 * load;
    draft.free = 1 - 0.5 * wipe;
    draft.lids += 0.5 * wipe;
  },
  hold: (moment, trunk, pose) => {
    const { shake, rest, figure } = moment;
    const [thing] = figure.things;
    const { push, turn, half, wipe, stroke } = kneadingAt(moment);
    turnPoles(moment, trunk, pose);
    const lift = Math.sin(Math.PI * turn);
    // As far as one sees it from the street: back to the body, and away over the heels of the hands.
    const dig: V3 = [0, -0.018 * push + 0.07 * lift, 0.085 * push - 0.03];
    for (const [side, sign] of [
      ['L', 1],
      ['R', -1],
    ] as const) {
      // Both hands go around the dough, one behind it and one in front.
      const around: V3 = [sign * 0.028 * lift, 0, sign * 0.045 * Math.sin(2 * Math.PI * turn)];
      carry(
        moment,
        pose,
        side,
        about(
          rest[`hand${side}`].p,
          turnOf(0.1 * push, sign * -0.25 * lift, 0),
          add(add(dig, around), shake),
        ),
      );
    }
    if (wipe > 0) {
      const brow = outOf(
        trunk.head,
        scale([0.012 - 0.066 * stroke, 0.112, 0.128 - 0.02 * stroke], figure.sizes.head),
      );
      const over: Frame = {
        p: brow,
        q: turnFrom(rotate(trunk.head.q, [-1, -0.35, 0.1]), rotate(trunk.head.q, [0.1, 0.1, -1])),
      };
      const { p, q } = pose.hands.R;
      const go = clamp(wipe, 0, 1.05);
      // Up in front of the chest, not through it.
      const arc = 0.07 * detour(go);
      pose.hands.R = {
        p: add(mix3(p, over.p, go), [-arc, 0, arc * 0.6]),
        q: mixTurn(q, over.q, go),
      };
      pose.poles.R = mix3(pose.poles.R, [-1, 0.1, 0.2], go);
    }
    // It gives way below the hands, spreads, and is lifted at one end to be turned.
    pose.thing = about(add(thing!.at, [0, 0.04, 0]), turnOf(0, Math.PI * (half + turn), 0), [
      0,
      0.012 * lift - 0.011 * push,
      0.03 * push,
    ]);
    // Half of the push goes down into the board, and dough that was lifted draws together.
    pose.thingSize = 1 - 0.05 * lift;
  },
};

interface Repair {
  at: V3;
  twist: number;
  lifted: number;
  /** 1 with an ear at the radio. */
  listen: number;
  pause: number;
}

function repairAt(moment: Moment): Repair {
  const { time, temper } = moment;
  const { slow } = temper;
  const slot = actSlot(moment, 9.5 * slow, 16);
  const { into, seconds, roll, before } = slot;
  const kind = roll(1);
  const pauses = kind > 1 - 0.8 * temper.rest;
  const listens = !pauses && kind < 0.32;
  const size: V3 = [0.035, 0, 0.022];
  const go = 1.1 * slow;
  const works = during(into, go, listens || pauses ? go + 1.6 * slow : seconds, 0.3, 0.3);
  const beat = 0.95 * (0.5 + 0.5 * slow);
  const wave = time / beat - Math.floor(time / beat);
  // A quick twist, and back with loose fingers.
  const twist = wave < 0.6 ? ease(wave / 0.6) : 1 - ease((wave - 0.6) / 0.4);
  const from = go + 1.6 * slow;
  return {
    at: mix3(spot(before, size), spot(roll, size), arrive(into / go, temper)),
    twist: (twist - 0.5) * works,
    lifted: during(into, 0, go * 1.05, go * 0.5, go * 0.45),
    listen: listens ? doing(temper, into, from, seconds, 1 * slow, 0.9 * slow) : 0,
    pause: pauses ? during(into, from, seconds, 1 * slow, 1.1 * slow) : 0,
  };
}

export const repairing: Act = {
  waits: true,
  move: (moment, draft) => {
    const { listen, pause, at } = repairAt(moment);
    const { load } = moment.temper;
    draft.chestTurn[0] += 0.22 * listen + (0.05 + 0.1 * load) * pause;
    draft.chestTurn[1] += 0.12 * listen;
    draft.chestTurn[2] -= 0.1 * listen;
    draft.pelvis[2] -= 0.02 * listen;
    draft.headTurn[0] += -0.14 * listen + 0.08 * pause;
    draft.headTurn[1] += at[0] * 0.8 - 0.55 * listen;
    draft.headTurn[2] -= 0.34 * listen;
    draft.free = 1 - 0.9 * listen;
    draft.lids += 0.45 * listen * Math.max(0, wander(moment.time * 0.5, moment.seed ^ 43));
  },
  hold: (moment, trunk, pose) => {
    const { figure, shake, temper } = moment;
    const [radio, driver] = figure.things;
    const { at, twist, lifted, listen, pause } = repairAt(moment);
    turnPoles(moment, trunk, pose);
    // One edge of the radio comes up toward the ear; the other one stays on the table.
    const edge = add(radio!.at, rotate(radio!.turn, [-0.1, 0.002, 0.06]));
    const tip = about(edge, turnOf(-0.34 * listen, 0, 0.5 * listen));
    pose.thing = tip;
    carry(moment, pose, 'L', tip);
    pose.fingers.L = 0.12 * twist;
    // The driver turns around its own blade, and the hand with it.
    const blade = rotate(driver!.turn, [0, 0, 1]);
    const half = 0.42 * twist;
    const roll: Frame['q'] = [
      blade[0] * Math.sin(half),
      blade[1] * Math.sin(half),
      blade[2] * Math.sin(half),
      Math.cos(half),
    ];
    const idle = clamp(listen + pause, 0, 1);
    const shift: V3 = add(
      [at[0], 0.045 * lifted + at[1], at[2]],
      [-0.1 * idle, -0.065 * idle, -0.03 * idle - 0.02 * temper.load],
    );
    const screw = about(driver!.at, roll, add(shift, shake));
    carry(moment, pose, 'R', screw);
    pose.partCarrier = 'R';
  },
};
