/**
 * Somebody in bed, asleep or ill.
 *
 * The pose is made upright and laid down as a whole: x goes across the bed, y toward the pillow, and
 * z up from the mattress. So a turn from the back onto a side is a plain turn around y, and nothing
 * stands on its head. `ROOT` brings it all down onto the bed.
 */

import type { AbedAct, Bed } from './acts.ts';
import { CLOTHED } from './cover.ts';
import {
  type LifePose,
  napeOf,
  restPose,
  type Rig,
  type Side,
  SIDES,
  signOf,
  trunkOf,
} from './figure.ts';
import { palmOn, type Rest } from './hands.ts';
import {
  add,
  clamp,
  dot,
  type Frame,
  mix,
  mix3,
  mixTurnBy,
  outOf,
  rotate,
  scale,
  sub,
  turnFrom,
  turnOf,
  unit,
  type V3,
} from './math.ts';
import type { Temper } from './temper.ts';
import { chance, detour, during, ease, slotAt, wander } from './time.ts';

export interface Lying {
  rig: Rig;
  temper: Temper;
  seed: number;
  act: AbedAct;
  /** The bed in the units of the figure, which may be scaled. */
  bed: Bed;
  /** Courage, from 0 to 1. Those who have lost it sleep badly. */
  morale: number;
  /** Side of the bed on which somebody sits, or 0. */
  watched: -1 | 0 | 1;
}

/** What the one beside the bed does for the one who lies in it, from 0 to 1. */
export interface Care {
  arm: number;
  brow: number;
}
export const NO_CARE: Care = { arm: 0, brow: 0 };

/** Lays an upright pose on its back, with the head at the far end. */
const LAID = turnOf(-Math.PI / 2, 0, 0);

/** Thickness of the mattress that gives way, and how far a trunk sinks into it on Earth. */
const FOAM_METERS = 0.09;
/**
 * Depth of a trunk in the mattress. Foam gives way in step with the weight, until it is packed. It is
 * 3 centimeters on Earth, 1 on Mars, and nearly 5 where everything weighs almost twice as much.
 */
export const sunkBy = (gravity: number): number =>
  FOAM_METERS * (1 - Math.exp((-0.42 * gravity) / 9.81));

/** Thickness of a blanket that hands lie on. */
export const BLANKET_METERS = 0.02;

/** A way to lie. Angles in the plane of the bed are measured from straight down, toward +x. */
interface Lay {
  /** Turn of the hips around the long axis: 0 on the back, above 0 on the left side. */
  hips: number;
  chest: number;
  head: number;
  /** Bend of the back forward, and of the neck. */
  curl: number;
  nod: number;
  /** Shift of the hips across the bed. */
  x: number;
  legs: Record<Side, LegLay>;
}
interface LegLay {
  thigh: number;
  /** Heights of knee and ankle over the mattress. */
  knee: number;
  shin: number;
  ankle: number;
  /** How far the toes fall outward. */
  out: number;
}

type Way = -1 | 0 | 1;

/** How often somebody turns over. What presses hurts sooner, so the heavy turn more often. */
const turnBeat = ({ gravity, old }: Temper, unrest: number): number =>
  (150 * (1 + 0.3 * old)) / (0.45 + 0.55 * Math.min(2, gravity / 9.81)) / (1 + 0.8 * unrest);
const STIR_SECONDS = 29;

/** What keeps somebody from lying still: a low mood, or fever. */
function unrestOf({ act, morale }: Lying): number {
  const sad = clamp((0.55 - morale) / 0.45, 0, 1);
  return act.kind === 'ill' ? Math.max(sad, 0.5 + 0.5 * act.sickness) : sad;
}

/** The side somebody lies on in a stretch of the night. The ill stay on their back. */
function wayIn(lying: Lying, index: number): Way {
  const { act, seed } = lying;
  if (act.kind === 'ill') return 0;
  const own = seed ^ 0x511;
  if ((index + (seed & 1)) % 2 === 0) return 0;
  return chance(own, index) < 0.5 ? 1 : -1;
}

/**
 * A number that changes with every other stir. Between two stirs it holds still, for a sleeper does
 * not fidget all the time but lies like a log and then moves at once.
 */
function stirred(lying: Lying, time: number, question: number, lasts = 1.7): number {
  const { seed, temper } = lying;
  const beat = STIR_SECONDS / (1 + 1.6 * unrestOf(lying));
  const { index, into } = slotAt(time, beat, seed ^ 0x512);
  const at = (i: number): number =>
    chance(seed ^ (0x520 + question), Math.floor((i + (question % 2)) / 2));
  const from = 0.25 * (question % 5);
  return mix(at(index - 1), at(index), ease((into - from) / (lasts * Math.sqrt(temper.slow))));
}

/** The last time that a sleeper stirred, for a deeper breath with it. */
const sinceStir = (lying: Lying, time: number): number =>
  slotAt(time, STIR_SECONDS / (1 + 1.6 * unrestOf(lying)), lying.seed ^ 0x512).into;

/** One way to lie, with all that stirs change about it. */
function layOf(lying: Lying, way: Way, time: number): Lay {
  const { rig, temper, act, watched } = lying;
  const { limb } = rig.figure.sizes;
  const roll = (question: number, lasts?: number): number =>
    stirred(lying, time, question, lasts) - 0.5;
  const cold = temper.chill;
  if (way === 0) {
    const ill = act.kind === 'ill';
    // One knee falls aside now and then, with the foot drawn up beside the other shin.
    const drawn: Side = lying.seed & 2 ? 'L' : 'R';
    const bent = ill ? 0 : ease((roll(1, 2.4) + 0.12) / 0.3);
    const leg = (side: Side): LegLay => {
      const s = signOf(side);
      const up = side === drawn ? bent : 0;
      return {
        thigh: s * (0.1 + 0.08 * roll(2) + 0.28 * up),
        knee: (0.06 + 0.03 * (roll(3) + 0.5)) * limb,
        shin: s * (0.08 + 0.1 * roll(4) - 0.34 * up),
        ankle: 0.048 * limb,
        out: 0.45 + 0.3 * roll(5) + 0.5 * up,
      };
    };
    const toward = watched === 0 ? 0 : 0.34 * watched;
    return {
      hips: 0.1 * roll(6),
      chest: 0.12 * roll(6),
      head: toward + (ill ? 0.7 : 1.5) * roll(7),
      curl: 0.03,
      nod: 0.16,
      x: 0.05 * roll(8),
      legs: { L: leg('L'), R: leg('R') },
    };
  }
  // Whoever is cold makes themselves small.
  const small = 0.35 * cold + 0.5 * roll(1, 2.4);
  const under: Side = way > 0 ? 'L' : 'R';
  const leg = (side: Side): LegLay =>
    side === under
      ? {
          thigh: way * (0.62 + 0.5 * small),
          knee: 0.055 * limb,
          shin: way * (-0.5 - 0.5 * small + 0.3 * roll(3)),
          ankle: 0.04 * limb,
          out: 0,
        }
      : {
          thigh: way * (0.95 + 0.5 * small + 0.3 * roll(4)),
          knee: (0.12 + 0.04 * roll(5)) * limb,
          shin: way * (-0.42 - 0.6 * small),
          ankle: 0.085 * limb,
          out: 0,
        };
  const legs = { L: leg('L'), R: leg('R') };
  const { L: left, R: right } = legs;
  // Back and knees are equally far from the edges, for whoever lies on their side in a narrow bed.
  const reach = rig.figure.sizes.thigh * Math.sin(Math.max(way * left.thigh, way * right.thigh));
  return {
    hips: way * (1.42 + 0.16 * roll(6)),
    chest: way * (1.36 + 0.24 * roll(6)),
    head: way * (1.4 + 0.2 * roll(7)),
    curl: 0.2 + 0.25 * small,
    nod: 0.1 + 0.3 * small,
    x: -way * 0.5 * (reach - 0.075),
    legs,
  };
}

interface Rolling {
  from: Way;
  to: Way;
  /** Share of a turn that is done, for a part that begins `late` seconds after the first one. */
  share: (late: number, part?: number) => number;
}

function rollingAt(lying: Lying, time: number): Rolling {
  const { temper, seed } = lying;
  const { index, into } = slotAt(time, turnBeat(temper, unrestOf(lying)), seed ^ 0x513);
  // A turn costs work against the weight. Where there is little of it, a push of the knee is enough.
  const lasts = 2.6 * temper.slow * (0.6 + 0.4 * temper.lift) * (1 - 0.15 * temper.light);
  return {
    from: wayIn(lying, index - 1),
    to: wayIn(lying, index),
    share: (late, part = 0.7) => ease((into - late * lasts) / (part * lasts)),
  };
}

const mixLeg = (a: LegLay, b: LegLay, t: number, lift: number): LegLay => ({
  thigh: mix(a.thigh, b.thigh, t),
  knee: mix(a.knee, b.knee, t) + lift * detour(t),
  shin: mix(a.shin, b.shin, t),
  ankle: mix(a.ankle, b.ankle, t) + 0.12 * lift * detour(t),
  out: mix(a.out, b.out, t),
});

function layAt(lying: Lying, rolling: Rolling, time: number): Lay {
  const { from, to, share } = rolling;
  const next = layOf(lying, to, time);
  if (from === to || share(0.4) === 1) return next;
  const last = layOf(lying, from, time);
  const { thigh } = lying.rig.figure.sizes;
  // The leg that ends on top pulls the body over, or lets it fall back: its knee goes over in an arc.
  const over: Side = (to || from) > 0 ? 'R' : 'L';
  const leg = (side: Side): LegLay =>
    mixLeg(
      last.legs[side],
      next.legs[side],
      share(side === over ? 0 : 0.35, 0.72),
      side === over ? 0.62 * thigh : 0.06,
    );
  const by = (key: 'hips' | 'chest' | 'head' | 'curl' | 'nod' | 'x', late: number): number =>
    mix(last[key], next[key], share(late));
  return {
    hips: by('hips', 0.26),
    chest: by('chest', 0.12),
    head: by('head', 0.05),
    curl: by('curl', 0.2),
    nod: by('nod', 0.2),
    x: by('x', 0.3),
    legs: { L: leg('L'), R: leg('R') },
  };
}

/**
 * Turn of a part of the trunk: rolled by `yaw`, with its upper end raised off the bed by `up`, and bent
 * toward its own front by `curl`.
 */
const leaning = (yaw: number, up: number, curl: number): V3 => [
  up * Math.cos(yaw) + curl,
  yaw,
  up * Math.sin(yaw),
];

/** Height of the middle of a trunk that lies turned by `yaw`, for half its width and depth. */
const heightOf = (yaw: number, wide: number, deep: number): number =>
  Math.hypot(deep * Math.cos(yaw), wide * Math.sin(yaw));

interface Breath {
  /** 0 empty, 1 full. */
  air: number;
  /** Share by which the chest deepens. */
  chest: number;
  /** Rise of the belly in meters. */
  belly: number;
}

/**
 * Sleep breathes slowly, with a rest after each breath. A body with fever breathes twice as fast, high
 * up in the chest, and never quite in or out. Each breath has to lift ribs and blanket.
 */
export function breathAt({ rig, act, temper, seed }: Lying, time: number): Breath {
  const { limb } = rig.figure.sizes;
  const sick = act.kind === 'ill' ? act.sickness : 0;
  const small = limb < 0.76 ? 1.45 : limb < 0.9 ? 1.2 : 1;
  const rate = mix(12.5, 31, sick) * small * (1 + 0.25 * temper.load);
  const phase = (time * rate) / 60 + 0.35 * wander(time / 9, seed ^ 0x541) + chance(seed, 9);
  const share = phase - Math.floor(phase);
  // In, out, and a rest that the ill do not have.
  const rest = mix(0.24, 0.04, sick);
  const [rise, fall] = [0.4 * (1 - rest), 0.6 * (1 - rest)];
  const air = share < rise ? ease(share / rise) : 1 - ease((share - rise) / fall);
  const deep = 0.85 + 0.15 * wander(time / 7, seed ^ 0x542);
  return {
    air,
    chest: mix(0.11, 0.075, sick) * air * deep * (1 + 0.1 * temper.load),
    belly: mix(0.017, 0.006, sick) * air * deep * limb,
  };
}

/** Everything about a sleeper that the blanket has to know. */
export interface Laid {
  pose: LifePose;
  breath: Breath;
  /** Way of the blanket's hem up from the waist, in meters, and whether the arms are below it. */
  hem: number;
  wrapped: number;
}

export function lieAt(lying: Lying, time: number, care: Care = NO_CARE): Laid {
  const { rig, temper, bed, act } = lying;
  const { figure } = rig;
  const { sizes } = figure;
  const ill = act.kind === 'ill';
  const rolling = rollingAt(lying, time);
  const lay = layAt(lying, rolling, time);
  const breath = breathAt(lying, time);
  const sunk = sunkBy(temper.gravity);
  const { limb, chestDeep, hipHalf, shoulderHalf, waistUp, shoulderUp, neckUp } = sizes;

  const hipHigh = heightOf(lay.hips, 1.8 * hipHalf + 0.01, 1.08 * chestDeep + 0.01) - sunk;
  const shoulderHigh =
    heightOf(lay.chest, shoulderHalf + 0.042 * limb, chestDeep + 0.006) - 0.8 * sunk;
  const skull = 0.1 * sizes.head;
  const long = waistUp + neckUp + 0.052 * sizes.head + skull;
  // On a slope the head end leans back over the pillow, and they lie a little lower down.
  const headUp = bed.longMeters / 2 - 0.2 - 0.16 * Math.sin(bed.raised);
  const pelvis: V3 = [lay.x, headUp - long * (1 - 0.12 * lay.curl) * Math.cos(bed.raised), hipHigh];
  const { raised } = bed;
  const up = Math.asin(clamp((shoulderHigh - hipHigh) / (0.8 * shoulderUp), -0.4, 0.4)) + raised;

  const pose: LifePose = {
    ...restPose(figure),
    pelvis,
    pelvisTurn: leaning(lay.hips, 0.35 * raised, -0.5 * lay.curl),
    chestTurn: leaning(lay.chest, up, 0.35 * lay.curl - 0.25 * breath.chest),
    spine: 0.9 * lay.curl,
    shrug: 0.05 * breath.chest * limb,
    round: 0.03 * Math.abs(Math.sin(lay.chest)) * limb,
    breath: breath.chest,
    hands: { ...restPose(figure).hands },
    poles: { ...restPose(figure).poles },
    fingers: { L: 0, R: 0 },
    // Whatever they had in their hands has been put away.
    thingSize: 0.001,
    partSize: 0.001,
  };
  // The pillow gives way under the head, and carries it at the height that the neck ends at.
  const { chest, upper } = trunkOf(figure, pose);
  const nape = napeOf(figure, upper);
  const pressed = bed.pillowMeters * (1 - 0.5 * Math.min(1, (2.2 * sunk) / FOAM_METERS));
  const slope = Math.max(0, nape[1] + skull - pelvis[1] - waistUp) * Math.sin(raised);
  const skullHigh = pressed + slope + heightOf(lay.head, 0.072 * sizes.head, 0.088 * sizes.head);
  const lift = Math.asin(clamp((skullHigh - nape[2]) / skull, -0.6, 0.75));
  const alert = Math.max(care.arm, care.brow);
  const tossing = ill ? 0.05 * wander(time / 2.3, lying.seed ^ 0x551) * (1 - alert) : 0;
  pose.headTurn = leaning(lay.head + tossing, lift, lay.nod + 0.6 * lay.curl + 0.3 * breath.chest);

  legsInto(lying, lay, pose);
  const trunk = { chest: upper, waist: chest, pelvis };
  const arms = armsAt(lying, rolling, trunk, pose, time, care);
  for (const side of SIDES) {
    pose.hands[side] = arms[side].hand;
    pose.poles[side] = arms[side].pole;
    pose.fingers[side] = arms[side].fingers;
  }
  faceInto(lying, pose, time, alert);
  return {
    pose,
    breath,
    hem: mix(0.6 * shoulderUp, neckUp, ease((temper.chill - 0.3) / 0.3)),
    wrapped: temper.chill > 0.45 ? 1 : 0,
  };
}

/** Lids, eyes, and mouth. The ill drift between sleep and waking, and look up when they are touched. */
function faceInto(lying: Lying, pose: LifePose, time: number, alert: number): void {
  const { act, seed, temper } = lying;
  const stir = during(sinceStir(lying, time), 0, 2.2, 0.7, 1.2);
  if (act.kind === 'asleep') {
    pose.lids = 1;
    pose.jaw = 0.02 + 0.05 * temper.old;
    pose.brows = -0.0012 * stir;
    return;
  }
  const slot = slotAt(time, 13, seed ^ 0x561);
  const wakes = chance(seed ^ 0x562, slot.index) < 0.5 ? 1 : 0;
  const drifts = wakes * during(slot.into, 0.5, slot.seconds, 1.6, 2.4);
  const awake = Math.max(drifts * (1 - 0.5 * act.sickness), 0.8 * ease(alert * 1.6 - 0.5));
  const blink = slotAt(time, 2.9, seed ^ 0x563);
  const shut = during(blink.into, 0, 0.42, 0.14, 0.26);
  // Heavy lids never open all the way.
  pose.lids = mix(mix(1, 0.32, awake), 1, shut);
  const side = lying.watched;
  const eye: readonly [number, number] = [0.3 * side * awake, 0.1 * awake];
  pose.eyes = { L: eye, R: eye };
  // Breath goes through the mouth.
  pose.jaw = 0.06 + 0.05 * act.sickness * breathAt(lying, time).air;
  pose.brows = -0.0016 * (1 - awake);
}

/** Legs that lie on the mattress: a knee and an ankle at a height, and an angle for each bone. */
function legsInto({ rig, temper, bed }: Lying, lay: Lay, pose: LifePose): void {
  const { sizes } = rig.figure;
  const { thigh, shin, limb } = sizes;
  const hips: Frame = { p: pose.pelvis, q: turnOf(...pose.pelvisTurn) };
  const give = 0.45 * sunkBy(temper.gravity);
  const free = {
    root: { p: [0, bed.topMeters, 0] as V3, q: LAID },
    knees: { ...pose.poles },
    soles: { L: LAID, R: LAID },
  };
  pose.ankles = { ...pose.ankles };
  for (const side of SIDES) {
    const s = signOf(side);
    const leg = lay.legs[side];
    const hip = outOf(hips, [s * sizes.hipHalf, 0, 0]);
    const along = (from: V3, angle: number, height: number, size: number): V3 => {
      const v = clamp((height - from[2]) / size, -0.94, 0.94);
      const flat = Math.sqrt(1 - v * v) * size;
      return add(from, [flat * Math.sin(angle), -flat * Math.cos(angle), v * size]);
    };
    const knee = along(hip, leg.thigh, leg.knee - give, thigh);
    const ankle = along(knee, leg.shin, leg.ankle - give, shin * 0.998);
    const front = rotate(hips.q, [s * Math.sin(leg.out), 0, Math.cos(leg.out)]);
    // Where the knee is bent it says itself where it points, and a straight one follows the hip.
    const middle = mix3(hip, ankle, thigh / (thigh + shin));
    const pole = add(sub(knee, middle), scale(front, 0.05 * limb));
    pose.ankles[side] = ankle;
    free.knees[side] = pole;
    const back = unit(sub(knee, ankle));
    const ahead = unit(sub(pole, scale(back, dot(pole, back))));
    // Nothing holds the toes up, so the foot falls forward.
    const drop = 0.62;
    free.soles[side] = turnFrom(
      add(scale(back, Math.cos(drop)), scale(ahead, Math.sin(drop))),
      add(scale(ahead, Math.cos(drop)), scale(back, -Math.sin(drop))),
    );
  }
  pose.free = free;
}

interface Torso {
  chest: Frame;
  waist: Frame;
  pelvis: V3;
}
type ArmLay = 'belly' | 'beside' | 'pillow' | 'cheek' | 'ahead' | 'hip';

/** Both arms, and how they get from one place to the next. */
function armsAt(
  lying: Lying,
  { from, to, share }: Rolling,
  trunk: Torso,
  pose: LifePose,
  time: number,
  care: Care,
): Record<Side, Rest> {
  const { seed, temper } = lying;
  const beat = (2 * STIR_SECONDS) / (1 + 1.6 * unrestOf(lying));
  const at = (side: Side): Rest => {
    const own = seed ^ (side === 'L' ? 0x571 : 0x572);
    const { index, into } = slotAt(time, beat, own);
    const place = (what: ArmLay): Rest => armLaid(lying, what, side, trunk, pose, care);
    const lay = (way: Way): Rest => {
      const [last, next] = [index - 1, index].map((i) => armWay(lying, way, side, chance(own, i)));
      const goes = ease(into / (1.9 * Math.sqrt(temper.slow)));
      if (last === next || goes === 1) return place(next!);
      return mixRest(place(last!), place(next!), goes, trunk.chest, side);
    };
    const over: Side = (to || from) > 0 ? 'R' : 'L';
    const turned = from === to ? 1 : share(side === over ? 0.02 : 0.25, 0.68);
    if (turned === 1) return lay(to);
    return mixRest(lay(from), lay(to), turned, trunk.chest, side);
  };
  return { L: at('L'), R: at('R') };
}

/** Where an arm goes. It belongs to the side that somebody lies on, and to a throw of the dice. */
function armWay(lying: Lying, way: Way, side: Side, roll: number): ArmLay {
  const { act, watched, temper } = lying;
  if (way !== 0) {
    const isUnder = way > 0 === (side === 'L');
    if (isUnder) return 'cheek';
    return roll < 0.62 || temper.chill > 0.45 ? 'ahead' : 'hip';
  }
  if (temper.chill > 0.45) return 'belly';
  // The hand on the side of whoever sits there lies where it can be found.
  if (watched !== 0 && signOf(side) === watched) return 'beside';
  if (act.kind === 'ill') return roll < 0.6 ? 'belly' : 'beside';
  return roll < 0.45 ? 'belly' : roll < 0.75 ? 'beside' : 'pillow';
}

function mixRest(a: Rest, b: Rest, t: number, chest: Frame, side: Side): Rest {
  const s = signOf(side);
  // Over the body and not through it.
  const arc = 0.13 * detour(t);
  const by = turnFrom(rotate(chest.q, [s * 0.3, 0.4, -1]), rotate(chest.q, [s, 0, 0.3]));
  return {
    hand: {
      p: add(mix3(a.hand.p, b.hand.p, t), rotate(chest.q, [s * 0.3 * arc, 0, arc])),
      q: mixTurnBy(a.hand.q, by, b.hand.q, t),
    },
    pole: mix3(a.pole, b.pole, t),
    fingers: mix(a.fingers, b.fingers, t),
  };
}

function armLaid(
  { rig, bed, temper }: Lying,
  what: ArmLay,
  side: Side,
  { chest, pelvis }: Torso,
  pose: LifePose,
  care: Care,
): Rest {
  const { sizes } = rig.figure;
  const { limb, hand, chestDeep, shoulderHalf, shoulderUp } = sizes;
  const k = sizes.upperArm / 0.262;
  const s = signOf(side);
  const shoulder = outOf(chest, [s * shoulderHalf, shoulderUp, 0]);
  /** The own front and the way out of the shoulder, both level with the bed. */
  const yaw = pose.chestTurn[1];
  const front: V3 = [Math.sin(yaw), 0, 0];
  const cover = temper.chill > 0.45 ? 0 : BLANKET_METERS;
  const open = -0.3;
  const from = (x: number, y: number, z: number): V3 => [
    shoulder[0] + x * k,
    shoulder[1] + y * k,
    z,
  ];
  switch (what) {
    case 'belly': {
      const deep = (CLOTHED + 0.6 * pose.breath) * chestDeep + cover + 0.014;
      const at = outOf(chest, [s * 0.02 * k, (side === 'L' ? -0.02 : 0.05) * k, deep]);
      return {
        hand: palmOn(
          hand,
          at,
          rotate(chest.q, [-s * 0.86, -0.5, -0.05]),
          rotate(chest.q, [s * 0.12, 0, 1]),
        ),
        pole: [s, -0.35, -0.55],
        fingers: open,
      };
    }
    case 'beside': {
      // Out of the way of the blanket's slope, and closer to the edge for a hand that is held.
      const out = 0.12 + 0.02 * care.arm;
      return {
        hand: palmOn(
          hand,
          from(s * out, -0.42, 0.042 * limb + cover),
          [-s * 0.12, -1, -0.04],
          [s * 0.25, 0, 1],
        ),
        pole: [s, 0.1, -0.1],
        fingers: open + 0.1,
      };
    }
    case 'pillow': {
      const high = 0.9 * bed.pillowMeters + Math.sin(bed.raised) * (shoulder[1] - pelvis[1]);
      return {
        hand: palmOn(hand, from(s * 0.12, 0.17, high + 0.02), [-s * 0.35, 0.95, 0.1], [0, 0.1, -1]),
        pole: [s, -0.35, -0.25],
        fingers: 0,
      };
    }
    case 'cheek': {
      const at = from(0.24 * front[0], 0.15, bed.pillowMeters + 0.01);
      return {
        hand: palmOn(hand, at, [0.1 * front[0], 1, 0.12], [0.3 * front[0], 0, -1]),
        pole: [front[0], -0.8, -0.2],
        fingers: 0,
      };
    }
    case 'ahead': {
      const at = from(0.3 * front[0], 0.03, 0.075 * limb);
      return {
        hand: palmOn(hand, at, [0.75 * front[0], 0.62, -0.1], [-0.1 * front[0], 0, 1]),
        pole: [0.2 * front[0], -1, 0.35],
        fingers: open,
      };
    }
    case 'hip': {
      const at: V3 = [
        pelvis[0] + 0.1 * front[0],
        shoulder[1] - 0.45 * k,
        pelvis[2] + 1.8 * sizes.hipHalf + 0.045 + cover,
      ];
      return {
        hand: palmOn(hand, at, [0.55 * front[0], -0.85, -0.25], [0.2 * front[0], 0, 1]),
        pole: [-front[0], -0.2, 0.25],
        fingers: open,
      };
    }
  }
}

/** The bed in the units of a figure that is drawn larger or smaller. */
export const bedFor = (bed: Bed, size: number): Bed => ({
  ...bed,
  topMeters: bed.topMeters / size,
  longMeters: bed.longMeters / size,
  wideMeters: bed.wideMeters / size,
  pillowMeters: bed.pillowMeters / size,
});
