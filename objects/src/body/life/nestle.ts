/**
 * Small children at home: asleep against somebody, or on the floor with their rabbit. Both forget the
 * room around them, the one by sleeping and the other by playing.
 */

import { dangles, type LifePose, SIDES, signOf } from './figure.ts';
import { onThigh } from './hands.ts';
import { add, clamp, mix, mix3, ORIGIN, sub, turnOf, type V3 } from './math.ts';
import { about, type Act, carry, type Moment, PLANTED } from './moment.ts';
import { chance, during, ease, slotAt, swing, wander } from './time.ts';

/** Sleeps against somebody whose hips are at a place, in the own space of the child. */
export const nestling = (other: V3): Act => ({
  move: ({ time, seed, temper, figure }, draft) => {
    const side = other[0] > 0 ? 1 : -1;
    const { limb } = figure.sizes;
    // Deeper into the sleeve, once in a while.
    const settles = 0.05 * wander(time / 23, seed ^ 0x801);
    const breath = Math.sin(((time * 17) / 60 + chance(seed, 3)) * Math.PI * 2);
    draft.pelvis[0] += 0.02 * limb * side;
    draft.pelvisTurn[2] -= 0.08 * side;
    draft.chestTurn[2] -= (0.4 + settles) * side;
    draft.chestTurn[1] += 0.22 * side;
    draft.chestTurn[0] += 0.05 + 0.016 * breath;
    draft.spine += 0.16 + 0.05 * Math.min(1, temper.load);
    draft.headTurn[2] -= 0.3 * side;
    draft.headTurn[1] += 0.2 * side;
    draft.headTurn[0] += 0.12 + 0.02 * breath;
    draft.lids = 1;
    draft.free = 0;
    // Nobody swings their legs in their sleep.
    const foot = { ...PLANTED, pitch: 0.25, ...(dangles(figure) && { hang: 1 }) };
    draft.feet = { L: foot, R: foot };
  },
  hold: (moment, _trunk, pose) => {
    for (const side of SIDES) {
      const rest = onThigh(moment, pose, side, 0.45);
      pose.hands[side] = rest.hand;
      pose.poles[side] = rest.pole;
      pose.fingers[side] = 0.35;
    }
    pose.thingSize = 0.001;
    pose.partSize = 0.001;
  },
});

/** Where the rabbit is on the floor, and what it does there. */
interface Hopping {
  at: V3;
  yaw: number;
  pitch: number;
  /** Swing of its ears. */
  ears: number;
  /** Goes to 1 while it sits still, and the child looks up. */
  rests: number;
}

/** Middle of the rabbit over the floor when it sits there. */
const RABBIT_METERS = 0.132;

type Playing = Pick<Moment, 'temper' | 'seed' | 'time' | 'figure'>;

function hoppingAt({ temper, seed, time, figure }: Playing): Hopping {
  const { limb } = figure.sizes;
  const { index, into, seconds } = slotAt(time, 5.2 * (0.7 + 0.3 * temper.slow), seed ^ 0x811);
  const spot = (i: number): V3 => [
    0.3 * (chance(seed ^ 0x812, i) - 0.5) * (limb / 0.72),
    0,
    (0.23 + 0.09 * chance(seed ^ 0x813, i)) * (limb / 0.72),
  ];
  const [from, to] = [spot(index - 1), spot(index)];
  const hops = 2 + Math.floor(2.99 * chance(seed ^ 0x814, index));
  // A hand that lets a rabbit hop does it as things fall where the child has grown up.
  const one = 0.24 + 0.3 * temper.fall;
  const done = clamp((into - 0.3) / one, 0, hops);
  const part = done - Math.floor(done);
  const air = done < hops ? Math.sin(Math.PI * ease(part)) : 0;
  const high = (0.035 + 0.05 * chance(seed ^ 0x815, index)) * (1 + 0.7 * temper.light);
  const landed = into - 0.3 - Math.min(hops, Math.floor(done)) * one;
  const way = sub(to, from);
  const share = (Math.floor(done) + ease(part)) / hops;
  return {
    at: add(mix3(from, to, Math.min(1, share)), [0, RABBIT_METERS + high * air, 0]),
    yaw: 0.5 * Math.atan2(way[0], Math.abs(way[2]) + 0.1) * during(into, 0, seconds, 0.4, 0.6),
    pitch: air * (0.5 - part) * 0.7,
    ears: 0.5 * swing(Math.max(0, landed), 0.4 * temper.fall, 0.14) - 0.3 * air,
    rests: ease((into - 0.3 - hops * one) / 0.6) * ease((seconds - into) / 0.5),
  };
}

/** Where the toy of a child on the floor is, in the space of the child. */
export const toyAt = (moment: Playing): V3 => hoppingAt(moment).at;

/** A child on the floor with a toy in both hands. */
export const playing: Act = {
  move: (moment, draft) => {
    const { at, rests } = hoppingAt(moment);
    const { temper, time, seed } = moment;
    // Over the toy, and up again when it has arrived.
    draft.chestTurn[0] += 0.42 + 0.5 * (at[2] - 0.25) - 0.14 * rests;
    draft.chestTurn[2] -= 0.45 * at[0];
    draft.chestTurn[1] += 0.7 * at[0];
    draft.spine += 0.26 - 0.08 * rests + 0.08 * Math.min(1, temper.load);
    draft.headTurn[0] += 0.12 - 0.1 * rests;
    draft.headTurn[1] += 1.6 * at[0];
    draft.headTurn[2] += 0.09 * wander(time / 2.7, seed ^ 0x821);
    // The eyes follow the toy, and now and then somebody else.
    draft.free = 0.9;
    draft.feet = { L: PLANTED, R: PLANTED };
  },
  hold: (moment, _trunk, pose) => {
    const [thing] = moment.figure.things;
    if (thing?.name !== 'rabbit') return;
    const { at, yaw, pitch, ears } = hoppingAt(moment);
    const moved = about(thing.at, turnOf(pitch, yaw, 0), sub(at, thing.at));
    for (const side of SIDES) {
      carry(moment, pose, side, moved);
      pose.poles[side] = [signOf(side), -0.35, -0.5];
      pose.fingers[side] = 0;
    }
    pose.carrier = 'L';
    pose.partTurn = turnOf(ears, 0, 0);
  },
};

/** Puts somebody down on the floor, with the legs open and the knees out. */
export function onFloor({ figure, seed, time, temper }: Moment, pose: LifePose): void {
  const { sizes } = figure;
  const { thigh, shin, limb, chestDeep, ankle } = sizes;
  const [knees, soles] = [{ ...pose.poles }, { L: turnOf(0, 0, 0), R: turnOf(0, 0, 0) }];
  const shifts = 0.05 * wander(time / 6, seed ^ 0x831);
  pose.pelvis = [0.2 * shifts * limb, 1.12 * chestDeep, 0];
  pose.pelvisTurn = [-0.12, 0.3 * shifts, 0.2 * shifts];
  pose.ankles = { ...pose.ankles };
  for (const side of SIDES) {
    const s = signOf(side);
    // One leg is drawn in further than the other one.
    const drawn = side === (seed & 4 ? 'L' : 'R') ? 1 : 0;
    const out = mix(0.5, 0.78, drawn) + shifts * s;
    const long = (thigh + shin) * mix(0.9, 0.66, drawn);
    const toe = turnOf(
      -1.15 + 0.12 * wander(time / 1.9, seed ^ (0x832 + drawn)),
      s * (out + 0.25),
      0,
    );
    soles[side] = toe;
    pose.ankles[side] = [
      s * sizes.hipHalf + s * long * Math.sin(out),
      1.25 * ankle + 0.01 * temper.light,
      long * Math.cos(out),
    ];
    knees[side] = [s * 0.75, 0.75, -0.1];
  }
  pose.free = { root: { p: ORIGIN, q: turnOf(0, 0, 0) }, knees, soles };
}
