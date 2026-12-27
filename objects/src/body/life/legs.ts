/**
 * What people do below the belt while they are busy with something else: they rest one leg and then
 * the other, take a small step, tap a foot, cross their ankles, and find another way to sit.
 */

import {
  ballOf,
  dangles,
  heelOf,
  type LifePose,
  type Rig,
  type Side,
  SIDES,
  signOf,
  type Sizes,
} from './figure.ts';
import { add, clamp, mix, mix3, ORIGIN, rotate, scale, sub, turnOf, type V3 } from './math.ts';
import { type Draft, type Moment, PLANTED, type Step } from './moment.ts';
import { standingPlace } from './seat.ts';
import { chance, during, ease, slotAt, swing } from './time.ts';

const mixStep = (a: Step, b: Step, t: number): Step => ({
  at: mix3(a.at, b.at, t),
  yaw: mix(a.yaw, b.yaw, t),
  pitch: mix(a.pitch, b.pitch, t),
  heel: mix(a.heel, b.heel, t),
  toe: mix(a.toe, b.toe, t),
});
const addStep = (a: Step, b: Step): Step => ({
  at: add(a.at, b.at),
  yaw: a.yaw + b.yaw,
  pitch: a.pitch + b.pitch,
  heel: a.heel + b.heel,
  toe: a.toe + b.toe,
});
/**
 * The way of a foot from one place to another. It is off the floor before it leaves, and there
 * before it is set down, so that no sole is dragged.
 */
const stride = (time: number): { share: number; up: number } => {
  const whole = ease(time);
  return { share: ease((time - 0.13) / 0.74), up: 4 * whole * (1 - whole) };
};
const stepOf = (values: Partial<Step>): Step => ({ ...PLANTED, ...values });

/** 1 if the figure is sculpted with its weight on that leg, -1 if on the other one. */
const bears = ({ figure }: Moment, side: Side): number =>
  signOf(side) * (figure.pelvis[0] < 0 ? -1 : 1);

/** Every so many stretches a leg is surely free, so that no search for its last step goes on long. */
const ROUND = 5;

interface Stance {
  /** How far the weight is on the leg that the figure stands on: 1 as sculpted, -1 the other one. */
  side: number;
  /** Seconds since the last shift, and how far it went. */
  since: number;
  step: number;
  index: number;
  into: number;
  seconds: number;
  /** Time of a shift. */
  go: number;
}

const sideIn = (seed: number, index: number): number => {
  const turn = ((index % ROUND) + ROUND) % ROUND;
  if (turn === 0) return -1;
  if (turn === 2) return 1;
  return chance(seed ^ 0x62, index) < 0.5 ? 1 : chance(seed ^ 0x63, index) * 1.6 - 1;
};

export function stanceAt({ temper, time, seed }: Moment): Stance {
  // The heavier the body, the sooner a leg wants to be relieved.
  const beat = 10 / (1 + 0.8 * temper.load + 0.4 * temper.tired);
  const { index, into, seconds } = slotAt(time, beat, seed ^ 0x61);
  const [from, to] = [sideIn(seed, index - 1), sideIn(seed, index)];
  // The body falls from one leg onto the other, and a fall takes longer where the weight is small.
  const go = Math.min(1.3 * temper.slow * Math.sqrt(temper.fall), 0.45 * seconds);
  return {
    side: mix(from, to, ease(into / go)),
    since: into - go * 0.4,
    step: (to - from) * (1 - ease((into - seconds) / 0.7 + 1)),
    index,
    into,
    seconds,
    go,
  };
}

/** Where a foot has been put in a stretch of time: it only moves while the other leg bears. */
function spotIn(moment: Moment, side: Side, index: number): { at: V3; yaw: number; set: boolean } {
  const { seed, figure, temper } = moment;
  const own = seed ^ (side === 'L' ? 0x6c : 0x6d);
  for (let i = index; i > index - 2 * ROUND; i -= 1) {
    const free = sideIn(seed, i) * bears(moment, side) < -0.4;
    const sure = ((i % ROUND) + ROUND) % ROUND;
    if (!free || (sure !== 0 && sure !== 2 && chance(own, i) < 0.35)) continue;
    const { limb } = figure.sizes;
    const roll = (question: number): number => chance(own + question * 53, i);
    const size = (0.55 + 0.45 * temper.size) * limb;
    return {
      at: [
        signOf(side) * (roll(1) * 0.045 - 0.008) * size,
        0,
        (roll(2) - 0.5) * (figure.doing === 'working' ? 0.05 : 0.13) * size,
      ],
      yaw: signOf(side) * (roll(3) - 0.4) * 0.3,
      set: i === index,
    };
  }
  return { at: ORIGIN, yaw: 0, set: false };
}

/** Feet of somebody who stands. */
export function standingFeet(moment: Moment, draft: Draft): void {
  const { temper, figure, time, seed } = moment;
  const { index, into, seconds, go, side: bearing } = stanceAt(moment);
  const { limb } = figure.sizes;
  const { light, load, old, sink } = temper;
  // Now and then a shift of the weight is still one for Earth, and throws a light body up.
  const slip = chance(seed ^ 0x6b, index) < 1.4 * temper.reflex ? temper.reflex : 0;
  // Whoever is unsure or heavy stands wide.
  const wide = (0.03 * old + 0.08 * Math.min(1, load) + 0.012 * sink) * limb;
  const lasts = 0.62 * Math.sqrt(temper.slow) * mix(1, temper.fall, 0.6);
  const starts = go * 0.92;
  const tiptoe = tiptoeAt(moment);
  const bob = 0.75 * light * slip * during(into, go * 0.1, go * 1.5, go * 0.5, go * 0.9);
  const perch = perchAt(moment);
  for (const side of SIDES) {
    const [last, next] = [spotIn(moment, side, index - 1), spotIn(moment, side, index)];
    const { share, up } = stride(next.set ? (into - starts) / lasts : 1);
    const free = clamp(-bearing * bears(moment, side), 0, 1);
    const own = seed ^ (side === 'L' ? 0x6e : 0x6f);
    // A leg that carries nothing bends, and its heel barely rests. Later the foot may tap.
    const kind = chance(own, index);
    const later = starts + lasts + 0.4;
    const resting = during(into, later, seconds, 0.8 * temper.slow, 0.8 * temper.slow) * free;
    const heel = kind < 0.45 ? (0.14 + 0.4 * chance(own + 1, index)) * (1 - 0.6 * load) : 0;
    const taps = kind > 0.8 + 0.15 * sink + 0.1 * old ? 1 : 0;
    const beat = 0.34 + 0.24 * temper.fall;
    const wave = Math.max(0, Math.sin((time / beat) * Math.PI * 2));
    const tapping =
      taps * during(into, later, Math.min(seconds, later + 4.5), 0.6, 0.6) * free * wave * wave;
    draft.feet[side] = {
      at: add(mix3(last.at, next.at, share), [
        signOf(side) * wide,
        0.024 * limb * (1 + 0.9 * light) * up,
        0,
      ]),
      yaw: mix(last.yaw, next.yaw, share),
      pitch: -0.14 * up,
      heel: heel * resting * (1 - perch) + tiptoe + bob + 0.05 * light * free,
      toe: 0.26 * tapping * (1 - perch),
    };
    if (perch > 0 && bears(moment, side) * bearing < 0) {
      // One foot leaves the floor and is hooked behind the other calf.
      const { at: spot, yaw } = draft.feet[side];
      draft.feet[side] = {
        ...draft.feet[side],
        at: add(spot, scale([-0.075 * signOf(side), 0.15, -0.15], perch * limb)),
        yaw: yaw * (1 - perch),
        pitch: -0.75 * perch,
        hang: 1,
      };
      draft.pelvis[0] -= 0.055 * limb * signOf(side) * perch;
      draft.chestTurn[2] -= 0.05 * signOf(side) * perch;
    }
  }
  draft.pelvis[1] += Math.sin(tiptoe + bob) * ballOf(figure.sizes)[2] * 0.95;
}

/**
 * Standing on one leg like a bird. Under a small weight one leg is plenty, and a body falls so slowly
 * that nobody is afraid to. Those who were born to it do it without a thought, and settlers learn it
 * from their children over the years.
 */
function perchAt(moment: Moment): number {
  const { temper, seed, figure } = moment;
  if (figure.doing !== 'talking') return 0;
  const { index, into, seconds, side } = stanceAt(moment);
  const wish = Math.min(1, 1.5 * temper.light) * (1.15 * temper.native - 0.12);
  const can = (1 - temper.old) * (1 - temper.sink) * (1 - moment.gust.share);
  if (chance(seed ^ 0x7e, index) > wish || Math.abs(side) < 0.4) return 0;
  return can * during(into, 2.2, seconds, 1.1, 0.9);
}

/**
 * Up on the toes for a moment, to stretch. The work is the weight times the way, so the same effort
 * goes much higher on a light world, and nobody does it on a heavy one.
 */
function tiptoeAt({ temper, time, seed }: Moment): number {
  const slot = slotAt(time, 21, seed ^ 0x7a);
  const { light, load, old, sink } = temper;
  const wish = (0.09 + 0.42 * light) * (1 - Math.min(1, 1.6 * load)) * (1 - old) * (1 - sink);
  if (chance(seed ^ 0x7b, slot.index) > 0.45 + 0.5 * light) return 0;
  const size = wish * (0.6 + 0.4 * chance(seed ^ 0x7c, slot.index));
  const down = 0.45 * temper.fall;
  const holds = 0.4 + 0.9 * chance(seed ^ 0x7d, slot.index);
  return size * during(slot.into, 1, 1 + 0.55 + holds + down, 0.55, down);
}

type Seating = Record<Side, Step>;

/** One way to put the feet while sitting. `k` is the length of the legs next to a woman's. */
function seatingIn(moment: Moment, index: number): Seating {
  const { temper, seed, figure } = moment;
  const k = (figure.sizes.thigh + figure.sizes.shin) / 0.8;
  const roll = (question: number): number => chance(seed ^ (0x5a0 + question), index);
  const wide = 0.02 * temper.old + 0.02 * Math.min(1, temper.load) + 0.03 * temper.sink;
  const stiff = temper.old + 0.4 * Math.min(1, temper.load);
  // Those who avoid each other keep their feet to themselves.
  const kind = roll(1) * (moment.aloof ? 0.44 : 1);
  const [near, far]: [Side, Side] = roll(2) < 0.5 ? ['L', 'R'] : ['R', 'L'];
  const put = (side: Side, x: number, z: number, more: Partial<Step> = {}): Step =>
    stepOf({ at: [signOf(side) * (x + wide) * k, 0, z * k], ...more });
  const vary = roll(3) - 0.5;
  // Both feet flat, one before the other.
  if (kind < 0.2 + 0.3 * stiff)
    return { L: put('L', 0, 0.05 * vary), R: put('R', 0, -0.05 * vary) } satisfies Seating;
  if (kind < 0.45 + 0.1 * stiff)
    // Drawn in under the seat, on the balls of the feet.
    return {
      L: put('L', -0.01, -0.17 + 0.04 * vary, { heel: 0.55, yaw: 0 }),
      R: put('R', -0.01, -0.13 - 0.04 * vary, { heel: 0.45, yaw: 0 }),
    };
  if (kind < 0.72 || stiff > 0.7)
    // One leg stretched out on its heel, and the other one drawn in.
    return {
      [near]: put(near, 0.015, 0.17 + 0.05 * vary, { toe: 0.32 }),
      [far]: put(far, 0, -0.1, { heel: 0.22 }),
    } as Seating;
  // Ankles crossed.
  const across = figure.legs[near].ankle[0] + signOf(near) * 0.03 * k;
  const other = figure.legs[far].ankle[0] + signOf(far) * 0.03 * k;
  return {
    [near]: stepOf({ at: [-across, 0, 0.13 * k], yaw: -0.1 * signOf(near), toe: 0.12 }),
    [far]: stepOf({ at: [-other, 0, -0.0 * k], yaw: 0.05 * signOf(far), heel: 0.1 }),
  } as Seating;
}

/** Time of a change of seat, and when it began: legs and hips move in the same moment. */
export function reseat(moment: Moment): {
  index: number;
  into: number;
  seconds: number;
  lasts: number;
} {
  const { temper, time, seed } = moment;
  const restless = figureIsChild(moment) ? 0.6 : 1;
  // Pressure on the seat grows with the weight, and moves people sooner.
  const beat = (23 * restless * (0.6 + 0.4 * temper.slow)) / (1 + 0.7 * temper.load);
  const { index, into, seconds } = slotAt(time, beat, seed ^ 0x65);
  return { index, into, seconds, lasts: 0.85 * temper.slow * mix(1, temper.fall, 0.35) };
}

export const figureIsChild = ({ figure }: Moment): boolean => figure.build.includes('child');

/**
 * Feet that do not reach the floor. A shin that hangs is a pendulum, so it swings slowly on a light
 * world and quickly on a heavy one. A child keeps it going with little pushes, one leg against the
 * other, forgets about it, and begins again.
 */
function hangingFeet(moment: Moment, draft: Draft): void {
  const { temper, time, seed, figure } = moment;
  const { shin } = figure.sizes;
  // Shin, foot, and shoe weigh as much as a point at about this share of the way to the ankle.
  const pace = Math.sqrt(temper.gravity / (0.72 * shin));
  const { index, into, seconds } = slotAt(time, 9, seed ^ 0x5e);
  const kind = chance(seed ^ 0x5f, index);
  const lively = (1 - 0.8 * temper.sink) * (1 - 0.6 * temper.chill) * (1 - 0.8 * moment.gust.share);
  const swings = kind < 0.75 ? during(into, 0.3, seconds, 1.4, 2.2) : 0;
  const wide = (0.05 + swings * (0.2 + 0.22 * chance(seed ^ 0x60, index))) * lively;
  // Both legs together now and then, and otherwise by turns.
  const apart = Math.PI * mix(chance(seed ^ 0x59, 0), 1, 0.7);
  for (const side of SIDES) {
    const { ankle, pole } = figure.legs[side];
    const hip = figure.pelvis[2];
    // How far ahead the shin hangs in the pose that the figure is made in.
    const still = Math.asin(clamp((ankle[2] - hip - figure.sizes.thigh * 0.985) / shin, -0.9, 0.9));
    const wave = Math.sin(pace * time + (side === 'L' ? 0 : apart));
    // The edge of the seat stops a calf that swings back.
    const angle = mix(still, 0.16, 0.5) - still + wide * (wave > 0 ? wave : 0.45 * wave);
    draft.feet[side] = stepOf({
      at: [
        0.012 * Math.sign(pole[0]) * wide * wave,
        shin * (Math.cos(still) - Math.cos(still + angle)),
        shin * (Math.sin(still + angle) - Math.sin(still)),
      ],
      // The foot follows a little later than the shin.
      pitch: 0.8 * angle + 0.25 * wide * Math.sin(pace * time - 0.9 + (side === 'L' ? 0 : apart)),
      hang: 1,
    });
  }
}

/** Feet of somebody who sits. */
export function seatedFeet(moment: Moment, draft: Draft): void {
  if (dangles(moment.figure)) {
    hangingFeet(moment, draft);
    return;
  }
  const { temper, time, seed, figure, seat } = moment;
  const { index, into, lasts, seconds } = reseat(moment);
  const { ankle: below } = standingPlace(figure);
  const [last, next] = [seatingIn(moment, index - 1), seatingIn(moment, index)];
  const first: Side = chance(seed ^ 0x5b, index) < 0.5 ? 'L' : 'R';
  // Later a heel bounces or a toe taps, if there is strength left for it.
  const kind = chance(seed ^ 0x5c, index);
  const lively = (1 - temper.sink) * (1 - 0.7 * temper.old) * (1 - Math.min(1, temper.load));
  const from = 2.2 * lasts + 2 + 3 * chance(seed ^ 0x5d, index);
  const still = (1 - seat.busy) * (1 - seat.up);
  const on =
    kind < 0.7 ? during(into, from, Math.min(seconds, from + 6), 0.7, 0.7) * lively * still : 0;
  // The knee is thrown up by the calf and falls back by its weight.
  const beat = 0.12 + 0.17 * temper.fall;
  const wave = 0.5 - 0.5 * Math.cos((time / beat) * Math.PI * 2);
  for (const side of SIDES) {
    const { share, up } = stride((into - (side === first ? 0 : 0.45 * lasts)) / lasts);
    const taps = side === first ? on * wave : 0;
    // Before somebody gets up, one foot after the other goes back to where it can carry them.
    const drawn = stride(seat.feet[side === 'L' ? 0 : 1]);
    const { ankle, yaw } = figure.legs[side];
    const wide = 1 + 0.35 * Math.min(1, temper.load) + 0.15 * temper.old;
    const ready = stepOf({
      at: [signOf(side) * below[0] * wide - ankle[0], 0, below[2] - ankle[2]],
      yaw: -0.3 * yaw,
      heel: seat.toes,
    });
    const now = mixStep(mixStep(last[side], next[side], share), ready, drawn.share);
    draft.feet[side] = addStep(now, {
      at: [0, 0.03 * figure.sizes.limb * drawn.up, 0],
      yaw: 0,
      pitch: -0.1 * drawn.up,
      heel: 0,
      toe: 0,
    });
    draft.feet[side] = addStep(draft.feet[side], {
      at: [0, 0.035 * figure.sizes.limb * (1 + 0.8 * temper.light) * up * (1 - drawn.share), 0],
      yaw: 0,
      pitch: 0,
      heel: kind < 0.35 ? 0.16 * taps : 0,
      toe: kind < 0.35 ? 0 : 0.24 * taps,
    });
  }
}

/**
 * How somebody sits: from time to time they lift themselves off the seat a little and come down
 * another way. They rise by their arms and legs, and they fall back by their weight alone.
 */
export function seatedHips(moment: Moment, draft: Draft): void {
  const { temper, seed, figure, seat } = moment;
  const sits = (1 - seat.busy) * (1 - seat.up);
  const { load, old, sink } = temper;
  const { index, into, lasts } = reseat(moment);
  const { limb } = figure.sizes;
  const at = (salt: number): number =>
    mix(
      chance(seed ^ salt, index - 1) - 0.5,
      chance(seed ^ salt, index) - 0.5,
      ease((into - 0.25 * lasts) / (0.8 * lasts)),
    );
  // The canvas of the seat gives way in step with the weight: 1.2 centimeters on Earth.
  const sag = 0.012 * clamp(temper.gravity / 9.81 - 1, -1, 1);
  const lift =
    0.011 * limb * Math.min(2.6, 9.81 / temper.gravity) * (1 - 0.6 * old) * (1 - 0.7 * sink);
  const falls = Math.sqrt((2 * lift) / temper.gravity);
  const landed = into - (lasts + falls * 1.6);
  const off = during(into, 0.05 * lasts, lasts + falls * 1.6, 0.55 * lasts, falls * 1.6);
  // The trunk comes back later than the seat, by its own strength.
  const tips = during(into, 0.05 * lasts, 2 * lasts + 0.4, 0.55 * lasts, lasts + 0.3);
  const dip = swing(landed + 0.05, 0.34, 0.22) * 0.007 * (1 + 0.5 * load);
  draft.pelvis[1] += (lift * off - dip) * sits - sag * (1 - seat.up);
  draft.pelvis[0] += 0.026 * limb * at(0x66) * sits;
  draft.pelvisTurn[2] += 0.1 * at(0x66) * sits;
  draft.pelvisTurn[0] += 0.12 * tips * (1 - old) * sits;
  draft.chestTurn[0] += (0.1 * tips + 0.1 * at(0x68)) * sits;
  draft.chestTurn[1] += 0.16 * at(0x69) * sits;
  draft.chestTurn[2] += 0.12 * at(0x67) * sits;
}

/** Puts an ankle where a step says, with the ball or the heel of the foot kept on the floor. */
function ankleAt(sizes: Sizes, base: V3, { at, yaw, pitch, heel, toe }: Step, turned: number): V3 {
  let ankle = add(base, at);
  if (heel === 0 && toe === 0) return ankle;
  const flat = turnOf(-pitch, turned + yaw, 0);
  const raised = turnOf(-pitch + heel - toe, turned + yaw, 0);
  // A raised heel rolls over the ball of the foot, and raised toes roll over the heel.
  const pivot = heel > toe ? ballOf(sizes) : heelOf(sizes);
  ankle = add(ankle, sub(rotate(flat, pivot), rotate(raised, pivot)));
  return ankle;
}

/** Keeps the soles on the floor, and lowers the hips of those who stand as far as legs need it. */
export function placeLegs({ figure }: Rig, draft: Draft, pose: LifePose): void {
  const { sizes, legs } = figure;
  const both = <T>(make: (side: Side) => T): Record<Side, T> => ({ L: make('L'), R: make('R') });
  pose.ankles = both((side) => ankleAt(sizes, legs[side].ankle, draft.feet[side], legs[side].yaw));
  pose.feet = both((side) => {
    const { yaw, pitch, heel, toe, hang = 0 } = draft.feet[side];
    return [
      legs[side].yaw + yaw,
      legs[side].pitch + pitch - heel + toe,
      Math.max(0, heel - toe) * (1 - hang),
    ];
  });
  const tilt = turnOf(...pose.pelvisTurn);
  const reach = (sizes.thigh + sizes.shin) * 0.9988;
  const [x, , z] = pose.pelvis;
  let y = pose.pelvis[1];
  for (const side of SIDES) {
    const hip = rotate(tilt, [signOf(side) * sizes.hipHalf, 0, 0]);
    const [ax, , az] = pose.ankles[side];
    // In a hop, hips and feet leave the ground together.
    const ay = pose.ankles[side][1] - Math.max(0, draft.hop);
    const [dx, dz] = [x + hip[0] - ax, z + hip[2] - az];
    const highest = ay - hip[1] + Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz));
    // Close to the end of a leg the hips slow down, for a knee that is flung straight would snap.
    const room = highest - y;
    y -= room > SOFT ? 0 : room > -SOFT ? (SOFT - room) ** 2 / (4 * SOFT) : -room;
  }
  pose.pelvis = [x, y + draft.hop, z];
}
const SOFT = 0.004;
