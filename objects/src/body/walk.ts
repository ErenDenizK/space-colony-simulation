/**
 * The walk outside: where somebody is on their way, and how their body looks, at any second.
 *
 * `plan.ts` decides each footfall and the path of the center of mass. This file hangs a body on it:
 * legs reach from the hips to the feet, the pelvis drops, turns, and shifts, the chest answers it,
 * arms swing late, and the head stays calm. Everything is a pure function of time.
 */
import { type Habits, habitsOf, legBent, swingSeconds } from './gait.ts';
import { leanAgainst, type Wind, windOn } from './gusts.ts';
import { type Beat, bodyAt, hipsBehind, type Mark } from './beats.ts';
import { EVEN_STEPS, type Stop } from './draft.ts';
import {
  type Contact,
  type Flight,
  flightAt,
  heelNeeded,
  rolled,
  soleTilt,
  TRAILING,
} from './feet.ts';
import { groundUnder, type Plan, planWalk } from './plan.ts';
import { shoulderOf } from './bones.ts';
import { type Air, flutterSeconds, RIBBON_LATE, RIBBON_PIECES, ribbonAt } from './ribbon.ts';
import {
  type ArmPose,
  chance,
  clamp,
  ease,
  glide,
  type LegPose,
  lerp,
  lot,
  moved,
  type Pose,
  type Matrix,
  type Side,
  SIZE,
  type Triple,
  turnMatrix,
  DEEPEST,
  POINTED,
  hermite,
  kneeOf,
} from './skeleton.ts';
import type { BodySelf, BodyWorld } from './traits.ts';
import { layWay } from './way.ts';

export interface Moment {
  /** Place of the body on the ground plane, in meters, and height of the ground below it. */
  x: number;
  y: number;
  z: number;
  /** Where the body faces: angle around y, 0 toward +z. */
  heading: number;
  /** Meters along the way since the beginning, there and back. */
  distance: number;
  /** Speed of the center of mass, in meters per second. */
  speed: number;
  /** In the lengths of the figure of 1.75 m, around its own origin. `solveBones` fits it to a child. */
  pose: Pose;
}

export interface Journey {
  /**
   * Meters for each unit of a pose: the size of this person's bones next to those of the figure of
   * 1.75 m. The copy of a figure gets `outlineOf(self).size`, which is the same for grown people.
   */
  scale: number;
  /** Until the walker is back where they began. After that, everything repeats. */
  seconds: number;
  at: (seconds: number) => Moment;
}

export interface JourneyOptions {
  /** Turn around at the end and come home, again and again. Otherwise stop at the end. */
  back?: boolean;
  /** Meters that the walker keeps to the right of the line, so that people pass each other. */
  aside?: number;
  /** Seconds to stand at the beginning and at the far end. */
  waitHere?: number;
  waitThere?: number;
  /** Height of the ground in meters. Feet stand on it. */
  height?: (x: number, z: number) => number;
}

/** A way as its length in meters along +z, or as x and z of each corner. */
export type Line = number | ArrayLike<number>;

const TURN = Math.PI * 2;

export function journeyOf(
  self: BodySelf,
  world: BodyWorld,
  line: Line,
  options: JourneyOptions = {},
): Journey {
  const { back = true, aside = 0, waitHere = 2, waitThere = 3, height } = options;
  const habits = habitsOf(self, world);
  const { scale, key, tired, heavy } = habits;
  const corners = typeof line === 'number' ? [0, 0, 0, Math.max(line, 0.5)] : Array.from(line);
  const way = layWay(
    corners.map((value) => value / scale),
    aside / scale,
    back,
  );
  const wind = windOn(world, scale, habits.kilograms, key);

  // Between the ends people stop now and then: to look at something, or because they have to.
  const stops: Stop[] = [];
  const pauses = (from: number, to: number, place: number): void => {
    // Seconds from one stop to the next. Every step costs work, and more with more weight.
    const worn = tired > 0.45;
    const spent = Math.max(worn ? tired : 0, 0.75 * heavy);
    const every = habits.speed * Math.min(worn ? lerp(75, 24, tired) : 95, lerp(95, 38, heavy));
    let at = from + every * (0.35 + 0.8 * lot(key, place));
    for (let i = 1; to - at > 4 && i < 60; i += 1) {
      const rest = spent > 0.45 && lot(key, place + i) < 0.4 + spent * 0.5;
      const bend = way.bends.some((one) => at > one.from - 1 && at < one.to + 1);
      if (!bend) stops.push({ at, seconds: rest ? 5 + 4 * tired : 3 + 2 * lot(key, i), rest });
      at += every * (0.6 + 0.8 * lot(key, place + 100 + i));
    }
  };
  stops.push({ at: 0, seconds: waitHere, rest: false });
  if (back) {
    pauses(0, way.far, 1000);
    stops.push({ at: way.far, seconds: waitThere, rest: tired > 0.6 });
    pauses(way.far, way.length, 2000);
  } else pauses(0, way.length, 1000);
  stops.push({ at: way.length, seconds: back ? 0.8 : waitThere, rest: false });

  const plan = planWalk(habits, {
    way,
    stops,
    wind,
    height: height ? (x, z) => height(x * scale, z * scale) / scale : () => 0,
    even: false,
    loops: back,
  });
  const draw = bodyOf(habits, plan, wind);
  return {
    scale,
    seconds: plan.seconds,
    at: (seconds) => {
      const time = back
        ? seconds - Math.floor(seconds / plan.seconds) * plan.seconds
        : clamp(seconds, 0, plan.seconds - 1e-6);
      return draw(time, seconds);
    },
  };
}

/** A walk in place that repeats exactly, for figures that are moved from outside. */
export interface Tread {
  /** As in `Journey`. */
  scale: number;
  /** Seconds and meters until both feet have done the same again. */
  seconds: number;
  meters: number;
  speed: number;
  at: (seconds: number) => Pose;
}

/**
 * The same two steps again and again, straight ahead along +z, in the mean wind. Move the figure by
 * `meters` in `seconds`, evenly, and its feet stand still.
 */
export function treadOf(self: BodySelf, world: BodyWorld): Tread {
  const habits = habitsOf(self, world);
  const { scale } = habits;
  const calm = windOn(world, scale, habits.kilograms, habits.key);
  const wind: Wind = {
    ...calm,
    push: () => calm.steady,
    answer: () => calm.steady,
    blow: () => calm.speed,
  };
  const plan = planWalk(habits, {
    way: { ...layWay([0, 0, 0, 1000], 0, false) },
    stops: [],
    wind,
    height: () => 0,
    even: true,
    loops: false,
  });
  const from = plan.beats[EVEN_STEPS]!;
  const to = plan.beats[EVEN_STEPS + 2]!;
  const seconds = to.start - from.start;
  const draw = bodyOf(habits, plan, wind, seconds);
  const meters = (to.distance - from.distance) * scale;
  return {
    scale,
    seconds,
    meters,
    speed: meters / seconds,
    at: (time) => {
      const share = time / seconds;
      const inside = share - Math.floor(share);
      const { x, z, pose } = draw(from.start + inside * seconds, inside * seconds);
      // The body runs a little ahead of the even motion and falls back behind it, twice in a cycle.
      return shifted(pose, x / scale, z / scale - from.distance - (inside * meters) / scale);
    },
  };
}

/** Seconds until somebody has settled after stopping, and of the soft way back to the beginning. */
const SETTLED = 3;
const RETURNS = 1.5;

/**
 * Somebody who waits in place, or who is bent over to catch breath, as a loop: the weight goes from
 * one leg to the other, the head looks around, and the feet stand still.
 */
export function waitOf(self: BodySelf, world: BodyWorld, rests = false, seconds = 24): Tread {
  const habits = habitsOf(self, world);
  const { scale, kilograms, key } = habits;
  const wind = windOn(world, scale, kilograms, key);
  const plan = planWalk(habits, {
    way: { ...layWay([0, 0, 0, 1], 0, false) },
    stops: [{ at: 0, seconds: SETTLED + seconds + RETURNS, rest: rests }],
    wind,
    height: () => 0,
    even: false,
    loops: false,
  });
  const draw = bodyOf(habits, plan, wind);
  const poseAt = (time: number): Pose => {
    // The origin stays between the feet, and the body sways over it.
    const { x, z, pose } = draw(time, time);
    return shifted(pose, x / scale, z / scale);
  };
  return {
    scale,
    seconds,
    meters: 0,
    speed: 0,
    at: (time) => {
      const inside = time - Math.floor(time / seconds) * seconds;
      const pose = poseAt(SETTLED + inside);
      const back = glide(clamp((inside - seconds + RETURNS) / RETURNS, 0, 1));
      return back > 0 ? mingled(pose, poseAt(SETTLED + inside - seconds), back) : pose;
    },
  };
}

/** Everything but the legs, between two poses. */
export function trunkBetween(a: Pose, b: Pose, t: number): Omit<Pose, 'legs'> {
  return {
    pelvis: mixed(a.pelvis, b.pelvis, t),
    pelvisTurn: mixed(a.pelvisTurn, b.pelvisTurn, t),
    chestTurn: mixed(a.chestTurn, b.chestTurn, t),
    headTurn: mixed(a.headTurn, b.headTurn, t),
    breath: lerp(a.breath, b.breath, t),
    sag: lerp(a.sag ?? 0, b.sag ?? 0, t),
    packSag: lerp(a.packSag ?? 0, b.packSag ?? 0, t),
    shrug: lerp(a.shrug ?? 0, b.shrug ?? 0, t),
    curl: {
      L: lerp(a.curl?.L ?? 0, b.curl?.L ?? 0, t),
      R: lerp(a.curl?.R ?? 0, b.curl?.R ?? 0, t),
    },
    ...(a.ribbon && b.ribbon && { ribbon: a.ribbon.map((one, i) => mixed(one, b.ribbon![i]!, t)) }),
    arms: { L: between(a.arms.L, t, b.arms.L), R: between(a.arms.R, t, b.arms.R) },
  };
}

/** A pose between two others whose feet stand in the same place. */
function mingled(a: Pose, b: Pose, t: number): Pose {
  const leg = (side: Side): LegPose => {
    const [from, to] = [a.legs[side], b.legs[side]];
    return {
      ankle: mixed(from.ankle, to.ankle, t),
      pole: mixed(from.pole, to.pole, t),
      yaw: lerp(from.yaw, to.yaw, t),
      pitch: lerp(from.pitch, to.pitch, t),
      toe: lerp(from.toe ?? 0, to.toe ?? 0, t),
    };
  };
  return { ...trunkBetween(a, b, t), legs: { L: leg('L'), R: leg('R') } };
}

function shifted(pose: Pose, dx: number, dz: number): Pose {
  const move = ([x, y, z]: Triple): Triple => [x + dx, y, z + dz];
  const arm = (one: ArmPose): ArmPose => ({ ...one, wrist: move(one.wrist) });
  const leg = (one: LegPose): LegPose => ({ ...one, ankle: move(one.ankle) });
  return {
    ...pose,
    pelvis: move(pose.pelvis),
    arms: { L: arm(pose.arms.L), R: arm(pose.arms.R) },
    legs: { L: leg(pose.legs.L), R: leg(pose.legs.R) },
  };
}

/** The trunk falls forward onto a step and is caught again: soft at both ends, quick at first. */
const caught = (t: number): number => (t > 0 && t < 1 ? 28.9 * t * t * (1 - t) ** 3 : 0);
/** The part of a swing that goes forward, without a corner at zero. */
const forwardOf = (swing: number): number => (swing + Math.sqrt(swing * swing + 0.006)) / 2;

/** Seconds until a jolt that one joint feels has come through to the next one. */
const PASSES_ON = 0.045;
/** A value that comes to rest at a limit below or above zero, without a corner. */
const softly = (value: number, below: number, above: number): number => {
  const most = value < 0 ? below : above;
  return most * Math.tanh(value / most);
};

/** Moment of a hanging arm with its sleeve and glove, for a weight of 1 m/s2 and a radian: 3.5 kg, 0.15 m. */
const ARM_WEIGHT = 0.53;

/** Pressures in pascals between which a forearm comes up before the visor. */
const LOWERS_AT = 110;
const RAISES_AT = 300;
/** Meters that a raised hand gives way for each pascal: 0.05 m2 on an arm that holds with 150 N/m. */
const SHAKES = 0.00033;
/** The pressure of the wind at this moment, in pascals. */
const pressureOf = ({ density, blow }: Wind, time: number): number =>
  0.5 * density * blow(time) ** 2;

/** Legs give way before they are stretched out, in the air and while a foot is left behind. */
const REACHES = legBent(5);
const HANGS = legBent(26);
const FOLDS = legBent(48);

function bodyOf(
  habits: Habits,
  plan: Plan,
  wind: Wind,
  /** Seconds after which everything has to be as it was, or 0. */
  round = 0,
): (time: number, clock: number) => Moment {
  const { key, scale, helmet, gravity, lightness, old, tired, habit, heavy, child, tone } = habits;
  const { beats } = plan;
  const last = beats.length - 1;
  const inAir: Flight = { share: 0, x: 0, y: 0, z: 0, pitch: 0, toe: 0 };
  const roll: [number, number] = [0, 0];
  const passes = new Float64Array(2 * RIBBON_PIECES);
  const breathSeconds = lerp(4.6, 2.1, clamp(0.6 * tired + 0.3 * heavy + 0.2 * old, 0, 1));
  const breathDepth = 0.012 * (1 + 1.1 * tired + 0.5 * heavy);
  const phase = lot(key, 50);
  /**
   * How far an arm rises out of its hanging place, from 0 to 1, by the weight that it feels. Muscles at
   * rest hold it bent and away from the body, as one sees on space stations, and its weight pulls it
   * straight. So it hangs like a plumb line on a heavy world, and floats on the Moon and in free fall.
   */
  const rises = (borne: number): number => tone / (tone + ARM_WEIGHT * gravity * borne);
  // Seconds by which each joint follows the one above it: a share of the swing of a pendulum, which
  // is slow where little pulls. Tired arms are not helped along.
  const swing = swingSeconds(gravity) * (1 + 0.5 * tired);
  const [lateArm, lateFore, lateHand] = [0.09 * swing, 0.2 * swing, 0.29 * swing];
  /** Half the seconds that arms need to answer a change of their weight. */
  const takes = Math.max(0.075, lateArm);
  /** Radians per second of something that comes back after some seconds. A round has whole ones. */
  const paceOf = (seconds: number): number =>
    round > 0 ? (TURN * Math.round(round / seconds)) / round : TURN / seconds;
  const flutter = flutterSeconds(Math.hypot(wind.speed, habits.speed));
  const air: Air = {
    gravity,
    density: wind.density,
    paces: [paceOf(flutter), paceOf(1.37 * flutter)],
  };
  const shield = lot(key, 51) > 0.5 ? 1 : -1;

  let cursor = 0;
  const beatAt = (time: number): number => {
    // People are drawn moment after moment, so the last place is almost always right. Where the
    // search begins cannot change its result.
    if (beats[cursor]!.start > time) cursor = 0;
    if (time - beats[cursor]!.start > 8) {
      let high = last;
      while (cursor < high) {
        const middle = (cursor + high + 1) >> 1;
        if (beats[middle]!.start <= time) cursor = middle;
        else high = middle - 1;
      }
    }
    while (cursor < last && beats[cursor + 1]!.start <= time) cursor += 1;
    return cursor;
  };
  /** Height of the body, some moments ago or now. */
  const heightAt = (time: number): number => {
    let i = cursor;
    while (i > 0 && beats[i]!.start > time) i -= 1;
    const beat = beats[i]!;
    return bodyAt(beat, gravity, Math.max(0, time - beat.start)).height;
  };
  /** A mark some seconds ago. */
  const late = (
    name: 'swing' | 'twist' | 'tips' | 'topples',
    time: number,
    delay: number,
  ): number => {
    let i = cursor;
    while (i > 0 && beats[i]!.start > time - delay) i -= 1;
    const from = beats[i]!;
    const to = beats[Math.min(last, i + 1)]!;
    const share = clamp((time - delay - from.start) / from.seconds, 0, 1);
    return lerp(from[name], to[name], glide(share));
  };
  /** How far the last steps have made the trunk fall forward, some seconds up the spine. */
  const fallen = (time: number, delay: number): number => {
    let sum = 0;
    for (let i = cursor; i >= 0 && i > cursor - 3; i -= 1) {
      const { start, seconds, fall } = beats[i]!;
      sum += fall * caught((time - delay - start) / Math.min(1.2 * seconds, 0.85));
    }
    return sum;
  };
  /** Turning goes on evenly through the steps of a bend. */
  const headingAt = (time: number): number => {
    let i = cursor;
    while (i < last && beats[i + 1]!.start <= time) i += 1;
    const [before, from] = [beats[Math.max(0, i - 1)]!, beats[i]!];
    const [to, beyond] = [beats[Math.min(last, i + 1)]!, beats[Math.min(last, i + 2)]!];
    const rate = (a: Beat, b: Beat): number =>
      b.start > a.start ? ((b.heading - a.heading) / (b.start - a.start)) * from.seconds : 0;
    const share = clamp((time - from.start) / from.seconds, 0, 1);
    return hermite(from.heading, rate(before, to), to.heading, rate(from, beyond), share);
  };

  return (time, clock) => {
    const beat: Beat = beats[beatAt(time)]!;
    const next = beats[Math.min(last, cursor + 1)]!;
    const since = time - beat.start;
    const share = clamp(since / beat.seconds, 0, 1);
    const soft = glide(share);
    const mark = (name: Exclude<keyof Mark, 'heading' | 'distance'> | 'leeX' | 'leeZ'): number =>
      lerp(beat[name], next[name], soft);
    const body = bodyAt(beat, gravity, since);
    const heading = headingAt(time);
    const distance = hermite(
      beat.distance,
      beat.speed * beat.seconds,
      next.distance,
      next.speed * beat.seconds,
      share,
    );
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];

    // Wind: the body follows it late, so a gust first pushes the chest and is then leaned against.
    const push = wind.push(clock);
    const answer = wind.answer(clock);
    const lean = leanAgainst(answer);
    const brace = mark('brace');
    const shove = (0.45 + 0.25 * brace) * (Math.atan(push) - Math.atan(answer));
    const [wx, wz] = wind.toward;
    const blowAside = wx * cos - wz * sin;
    const blowAhead = wx * sin + wz * cos;
    const pitchWind = -(lean - shove) * blowAhead;
    const rollWind = (lean - shove) * blowAside;
    /** 0 to 1: a gust from ahead. It drags at the helmet, so people turn it away and tuck it in. */
    const facesGust = ease(40, 150, wind.felt(clock)) * ease(0.1, 0.8, -blowAhead);
    const guard = mark('guard');

    // What is soft gives way when the body is stopped, and floats when nothing holds it. Spine, pack,
    // and head do so one after another. The way is a push divided by a stiffness of our own guess.
    const heights = [0, 1, 2, 3, 4].map((ago) => heightAt(time - ago * PASSES_ON));
    const pushed = (joint: 0 | 1 | 2): number =>
      (heights[joint]! - 2 * heights[joint + 1]! + heights[joint + 2]!) / PASSES_ON ** 2;
    const [inSpine, inPack, inHead] = [pushed(0), pushed(1), pushed(2)];
    // Weight that arms and straps feel, as a share of the usual one: 0 in free fall, and more than 1
    // while the legs catch a landing. They need a moment to answer, as long as they need to swing.
    const thrown = heights[0]! - 2 * heightAt(time - takes) + heightAt(time - 2 * takes);
    const borne = 1 + softly(thrown / (takes ** 2 * gravity), 1, 1.4);
    // A back that has to carry more is held more firmly.
    const jolt = inSpine * Math.min(1, 9.81 / gravity);
    const sag = softly(0.0018 * jolt, 0.004, 0.018);
    // Straps stretch under the pack, too.
    const packSag =
      softly(0.0024 * inPack, 0.006, 0.032) + 0.0011 * (gravity - 9.81) * Number(gravity > 9.81);
    // A knee gives way with every shove that is not yet answered, unless it is bent far already.
    const gives =
      brace * 0.5 * forwardOf(1.3 * (push - answer) + 0.08) * ease(0.64, 0.8, body.height);

    // Trunk. Every landing tips it forward, the hips first, then the chest, and last the head.
    const rest = mark('rest');
    const spread = mark('spread');
    const loose = mark('loose');
    const dip = 0.5 - 0.5 * Math.cos(TURN * share);
    const drop = beat.carrier * beat.drop * dip;
    const lurch = beat.carrier * beat.lurch * dip;
    const slow = (seconds: number, place: number): number =>
      Math.sin(paceOf(seconds) * clock + TURN * lot(key, place));
    const wave = paceOf(breathSeconds) * clock + TURN * phase;
    const breathing = Math.sin(wave) + 0.25 * Math.sin(2 * wave);
    const unsteady = (0.006 + 0.024 * tired + 0.012 * habit) * (1 + slow(7.3, 60)) * 0.5;
    const sway = unsteady * slow(2.9, 61);
    const stoop = mark('pitch') + unsteady * 0.7 * slow(3.7, 62);
    const upright =
      stoop + fallen(time, 0.05) - 0.02 * tired * breathing + 0.004 * softly(jolt, 3, 9);
    const twist = mark('twist');
    // Whoever turns looks there first. The shoulders follow, and the hips come with the feet.
    const turning = 1.1 * Math.tanh(headingAt(time + 0.5) - heading);
    const shoulders = 0.5 * Math.tanh(headingAt(time + 0.22) - heading);
    const aside = mark('lookAside');
    const pelvisTurn: Triple = [
      0.35 * (stoop + pitchWind - 0.05) + 0.4 * fallen(time, 0) + 0.12 * rest,
      -twist,
      drop + 0.085 * loose + 0.6 * rollWind + sway * 0.5,
    ];
    const chestTurn: Triple = [
      lerp(upright, 1.14 + 0.02 * breathing, rest) + pitchWind,
      late('twist', time, 0.08 * swing) + 0.22 * aside + shoulders,
      -0.55 * drop - lurch - 0.6 * child * drop - 0.055 * loose + rollWind + sway + mark('topples'),
    ];
    // There is more to see for a child, and it does not keep its eyes on the way.
    const looksAround =
      (1 - tired) * (0.05 * slow(11, 64) + 0.2 * child * Math.tanh(1.8 * slow(5.7, 90)));
    const headTurn: Triple = [
      0.04 +
        0.16 * old +
        0.42 * tired +
        mark('lookDown') +
        0.3 * rest +
        0.35 * pitchWind +
        0.22 * facesGust +
        (0.25 + 0.6 * tired) * fallen(time, 0.13) +
        0.007 * softly(inHead, 3, 9) +
        0.34 * guard +
        0.02 * slow(5.3, 63) -
        0.05 * child,
      clamp(
        aside + turning + looksAround + 0.4 * facesGust * shield,
        chestTurn[1] - 1.2,
        chestTurn[1] + 1.2,
      ),
      0.25 * rollWind + 0.05 * tired * slow(6.1, 65),
    ];

    const [leeX, leeZ] = [mark('leeX'), mark('leeZ')];
    const back = hipsBehind(stoop, habits.packLean, rest);
    const ground = groundUnder(beat, next, time);
    const pelvis: Triple = [
      0.16 * Math.sin(chestTurn[2] - rollWind) + leeX * cos - leeZ * sin,
      body.height - 0.055 * rest - Math.min(0.055, gives),
      leeX * sin + leeZ * cos - back,
    ];
    const mass: Triple = [body.x, body.height + ground, body.z];

    const hips = turnMatrix(pelvisTurn);
    const chest = turnMatrix(chestTurn);
    const waist = moved(pelvis, hips, 0, SIZE.waistUp - sag, 0);

    const legOf = (contact: Contact, sign: 1 | -1): LegPose => {
      let [x, y, z, tilt, toe, yaw] = [0, 0, 0, 0, 0, contact.yaw];
      const hip = moved(pelvis, hips, sign * SIZE.hipHalf, 0, 0);
      const { next: to } = contact;
      const flying = time > contact.end && to !== null;
      const pole: Triple = [0, 0.15, 1];
      const seen = (): Triple => [
        (x - body.x) * cos - (z - body.z) * sin,
        y - ground,
        (x - body.x) * sin + (z - body.z) * cos,
      ];
      let ankle: Triple;
      if (!flying) {
        const stand = (): Triple => {
          rolled(tilt, roll);
          x = contact.x + Math.sin(contact.yaw) * roll[0];
          y = contact.ground + roll[1];
          z = contact.z + Math.cos(contact.yaw) * roll[0];
          return seen();
        };
        tilt = soleTilt(contact, time);
        const flat = Math.min(
          clamp((time - contact.start - contact.landing) / 0.08, 0, 1),
          clamp((contact.end - time) / 0.05, 0, 1),
        );
        if (flat > 0) {
          // The leg that is left behind pulls its heel up, so the body need not sink down to it.
          const [s, c] = [Math.sin(contact.yaw - heading), Math.cos(contact.yaw - heading)];
          const dx = hip[0] - (contact.x - body.x) * cos + (contact.z - body.z) * sin;
          const dz = hip[2] - (contact.x - body.x) * sin - (contact.z - body.z) * cos;
          const up = hip[1] - contact.ground + ground;
          const over = heelNeeded(dx * s + dz * c, up, dx * c - dz * s, TRAILING) + tilt;
          if (over > 0) tilt -= (glide(flat) * over * over) / (over + 0.04);
        }
        ankle = stand();
        const knee = kneeOf(hip, ankle, pole);
        // An ankle bends only so far. In a deep crouch the heel comes off the ground.
        const over = Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]) + tilt - DEEPEST;
        if (over > 0) {
          const begun = clamp((time - contact.start) / 0.05, 0, 1);
          const left = clamp((contact.end - time) / 0.12, 0, 1);
          tilt -= (1.75 * over * over * glide(begun) * glide(left)) / (over + 0.06);
          ankle = stand();
        }
        // The plan lets a leg be short by a few millimeters at most. Then the boot gives way.
        ankle = within(hip, ankle);
        toe = tilt < 0 ? -tilt : 0;
      } else {
        flightAt(contact, to, time, mass, inAir);
        ({ x, y, z, pitch: tilt, toe } = inAir);
        const way = inAir.share;
        const middle = 16 * (way * (1 - way)) ** 2;
        yaw = lerp(contact.yaw, to.yaw, ease(0, 1, way));
        // It swings through a little closer to the other one.
        x -= cos * sign * 0.012 * middle;
        z += sin * sign * 0.012 * middle;
        ankle = seen();
        // Before the leg is stretched out, the foot gives way.
        const inside =
          ease(0, Math.min(0.15, 0.14 / (to.start - contact.end)), way) * (1 - ease(0.84, 1, way));
        const [ax, ay, az] = [ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]];
        const size = Math.hypot(ax, ay, az);
        // A leg that has time folds loosely behind the body, and reaches out in front of it. Its
        // foot comes up for that, and does not come closer.
        const waits = ease(0.5, 1, to.start - contact.end);
        const most = lerp(REACHES, lerp(FOLDS, HANGS, ease(0.35, 0.7, way)), waits);
        const short = shortOf(size, 0.95 * most, most);
        const flat = Math.hypot(ax, az);
        const up = Math.sqrt(Math.max(0.09, short * short - Math.min(flat, 0.9 * short) ** 2));
        ankle = within(hip, [ankle[0], hip[1] + lerp(ay, Math.max(ay, -up), inside), ankle[2]]);
        // The boot hangs from the shin, so it cannot be level while the shin is far from upright.
        const knee = kneeOf(hip, ankle, pole);
        const over = Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]) + tilt - DEEPEST;
        if (over > 0) {
          const turn =
            (1.45 * over * over * glide(clamp(8 * Math.min(way, 1 - way), 0, 1))) / (over + 0.06);
          tilt -= turn;
          ankle = [ankle[0], ankle[1] + 0.16 * turn, ankle[2]];
        }
        // Nor do the toes hang down from it like a flipper.
        const bent = kneeOf(hip, ankle, pole);
        const under = POINTED - tilt - Math.atan2(bent[2] - ankle[2], bent[1] - ankle[1]);
        if (under > 0) tilt += (under * under * glide(clamp(8 * way, 0, 1))) / (under + 0.05);
      }
      const facing = yaw - heading;
      const outward = 0.03 + 0.1 * old + 0.06 * rest + 0.12 * Math.max(0, -sign * loose);
      return {
        ankle,
        pole: [Math.sin(facing * 0.7) + sign * outward, 0.15, 1],
        yaw: facing,
        pitch: tilt,
        toe,
      };
    };
    const legs = { L: legOf(beat.left, 1), R: legOf(beat.right, -1) };

    // Arms hang from the shoulders and swing late. In free fall they rise, and sink after landing.
    // They weigh little for their size, so a gust takes them before the body has answered it.
    // Shoulders sink when somebody tires, come up with every deep breath, and are drawn up in a storm.
    const shrug =
      -0.024 * tired -
      0.008 * old -
      0.014 * heavy +
      (0.004 + 0.011 * tired + 0.008 * rest) * breathing +
      0.022 * Math.max(guard, brace) -
      0.0016 * softly(inPack, 4, 9);
    // An arm needs a moment to float up, and a landing flings it down again.
    const raised = rises(0.35 + 0.65 * borne);
    // Small children carry bent arms well away from the body, for balance. That goes with the years.
    const elbow = 1.25 * raised + 0.42 * child;
    const apart = 0.1 + 0.36 * raised + 0.04 * old + 0.17 * child;
    // Arms are thrown against a fall: back when the trunk tips forward, and out on the other side.
    const [tips, topples] = [late('tips', time, 0.14), late('topples', time, 0.14)];
    /** 0 to 1: the forearm is up. People take it down when a gust lets go of them. */
    const shields = guard * ease(LOWERS_AT, RAISES_AT, wind.felt(clock));
    // Wind takes hold of that arm before the shoulder has answered, and shakes it.
    const pressed = pressureOf(wind, clock) - wind.felt(clock);
    const shaken = softly(SHAKES * pressed, 0.05, 0.07);
    const facing = chestTurn[1] * 0.6;
    const blown = Math.atan(2.4 * push);
    const strap = mark('strap');
    const armOf = (sign: 1 | -1): ArmPose => {
      // In a gust the arm on the side of the turned helmet stays close, and forgets to swing.
      // Arms that are held out for balance hardly swing.
      const swings = (sign === shield ? 1 - 0.75 * facesGust : 1) * (1 - 0.5 * spread);
      const upper =
        -sign * swings * late('swing', time, lateArm) + 0.16 * facesGust * Number(sign === shield);
      const behind = -sign * swings * late('swing', time, lateFore);
      const lower = forwardOf(behind) + 0.4 * facesGust * Number(sign === shield);
      const hand = forwardOf(-sign * late('swing', time, lateHand));
      const own = 0.05 * chance(key, 70 + sign);
      // Like the pole of somebody on a rope: out to the sides, where a hand has the most hold on the
      // body, with one arm up while the other one is down.
      const balance = spread * (0.75 + 0.35 * sign * slow(1.9, 66) + 0.15 * slow(1.3, 67 + sign));
      // Both arms answer a fall, but one is always ahead of the other.
      const throws = tips * (sign === shield ? 1.35 : 0.65);
      const flex =
        upper -
        0.3 * upper * upper -
        0.05 +
        0.5 * own +
        blown * blowAhead -
        2.6 * throws -
        0.12 * spread;
      const bend =
        elbow * (1 - 0.35 * spread) +
        0.5 * lower +
        0.3 * (behind - upper) +
        1.2 * Math.abs(throws) +
        0.02 * slow(3.1, 68 + sign);
      const wide =
        apart +
        own +
        0.7 * balance +
        3.4 * forwardOf(sign * topples) +
        0.35 * Math.max(0, sign * rollWind);
      const out = wide + Math.max(-0.7 * wide, sign * blown * blowAside);
      const shoulder = shoulderOf({ shrug }, waist, chest, sign);
      const first = limb(facing, sign * out, flex);
      const second = limb(
        facing - sign * (0.2 + 0.35 * lower - 1.1 * spread),
        // The elbows of a child stand out, and its hands come back in.
        sign * (out * (0.8 - 0.45 * child) + 0.25 * balance),
        flex + bend,
      );
      const fingers = limb(
        facing - sign * 0.25,
        sign * out * 0.7,
        flex + bend - 0.12 + 0.35 * (hand - lower) + 0.2 * lightness,
      );
      let arm: ArmPose = {
        wrist: [
          shoulder[0] + first[0] * SIZE.upperArm + second[0] * SIZE.foreArm,
          shoulder[1] + first[1] * SIZE.upperArm + second[1] * SIZE.foreArm,
          shoulder[2] + first[2] * SIZE.upperArm + second[2] * SIZE.foreArm,
        ],
        pole: [first[0] - second[0] + sign * 0.1, first[1] - second[1], first[2] - second[2]],
        fingers,
        back: [sign * Math.cos(facing), 0, 0.3 - sign * Math.sin(facing)],
      };
      if (strap > 1e-4 && sign === -shield) {
        // The thumb under the strap of the pack, in front of the shoulder.
        const over = moved(waist, chest, sign * 0.13, 0.155, 0.165);
        arm = between(arm, strap, {
          wrist: over,
          pole: [sign * 0.75, -0.7, -0.15],
          fingers: [-sign * 0.45, 0.85, 0.12],
          back: [sign * 0.25, 0.1, 0.95],
        });
      }
      if (shields > 1e-4 && sign === shield) {
        // The forearm across the visor, against dust and small stones, and the hand on its far edge.
        const before = moved(
          waist,
          chest,
          sign * (0.07 + 0.3 * shaken),
          SIZE.neckUp + 0.14 * helmet - 0.8 * shaken - 0.09 * (1 - shields),
          0.22 * helmet - 0.5 * shaken,
        );
        arm = between(arm, shields, {
          wrist: before,
          pole: along(chest, sign * 0.95, -0.25, 0.1),
          fingers: along(chest, -sign * 0.93, 0.3 - 5 * shaken, 0.05 - 3 * shaken),
          back: along(chest, sign * 0.05, 0.25, 0.95),
        });
      }
      if (rest > 1e-4) {
        // Hands on the thighs, just above the knees.
        const leg = legs[sign === 1 ? 'L' : 'R'];
        const hip = moved(pelvis, hips, sign * SIZE.hipHalf, 0, 0);
        const knee = kneeOf(hip, leg.ankle, leg.pole);
        arm = between(arm, rest, {
          wrist: [
            lerp(hip[0], knee[0], 0.74) + sign * 0.045,
            lerp(hip[1], knee[1], 0.74) + 0.13,
            lerp(hip[2], knee[2], 0.74) + 0.06,
          ],
          pole: [sign * 0.8, 0.1, -0.6],
          fingers: [-sign * 0.25, -0.85, 0.45],
          back: [sign * 0.25, 0.45, 0.85],
        });
      }
      return arm;
    };

    /** Hands clench in a storm and around a strap, open for balance, and else hang as they like. */
    const curlOf = (sign: 1 | -1): number => {
      const own = 0.16 + 0.1 * chance(key, 80 + sign) + 0.05 * slow(4.1, 82 + sign);
      const loosely = own + 0.12 * heavy + 0.1 * tired + 0.12 * old - 0.2 * lightness;
      const open = lerp(
        loosely,
        -0.85,
        clamp(1.4 * spread + 0.25 * habit + 4 * Math.abs(tips), 0, 1),
      );
      const holds = sign === shield ? 0 : strap;
      const against = sign === shield ? -0.15 * guard : 0.8 * Math.max(guard, brace);
      return lerp(lerp(open + against * (1 - spread), 0.95, holds), 0.1, rest);
    };

    // The air that passes each piece of the strap. Webbing has some mass, so it answers the mean of a
    // short while, and the lower pieces answer later.
    const blows = [0, 1, 2, 3, 4, 5].map((ago) => wind.blow(clock - ago * RIBBON_LATE));
    for (let i = 0; i < RIBBON_PIECES; i += 1) {
      const blow = (blows[i]! + blows[i + 1]! + blows[i + 2]!) / 3;
      const [x, z] = [blow * wx - body.speedX * scale, blow * wz - body.speedZ * scale];
      passes[2 * i] = x * cos - z * sin;
      passes[2 * i + 1] = x * sin + z * cos;
    }
    return {
      x: body.x * scale,
      y: ground * scale,
      z: body.z * scale,
      heading,
      distance: distance * scale,
      speed: Math.hypot(body.speedX, body.speedZ) * scale,
      pose: {
        pelvis,
        pelvisTurn,
        chestTurn,
        headTurn,
        breath: Math.min(0.04, breathDepth * (1 + rest) * breathing),
        sag,
        packSag,
        shrug,
        curl: { L: curlOf(1), R: curlOf(-1) },
        ribbon: ribbonAt(air, passes, borne, body.climb, chestTurn[1], clock, phase),
        arms: { L: armOf(1), R: armOf(-1) },
        legs,
      },
    };
  };
}

/** A leg cannot be longer than thigh and shin together. */
const LONGEST = SIZE.thigh + SIZE.shin;
/** Holds a length below `most`, and begins softly at `from`. */
const shortOf = (size: number, from: number, most: number): number =>
  size > from ? from + (most - from) * Math.tanh((size - from) / (most - from)) : size;

/** An ankle in the same direction from the hip, but not farther than the leg is long. */
function within(hip: Triple, ankle: Triple, wanted?: number): Triple {
  const [x, y, z] = [ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]];
  const size = Math.hypot(x, y, z);
  const cut = shortOf(wanted ?? size, LONGEST * 0.9975, LONGEST * 0.9992) / size;
  return cut < 1 ? [hip[0] + x * cut, hip[1] + y * cut, hip[2] + z * cut] : ankle;
}

const between = (a: ArmPose, t: number, b: ArmPose): ArmPose => ({
  wrist: mixed(a.wrist, b.wrist, t),
  pole: mixed(a.pole, b.pole, t),
  fingers: mixed(a.fingers, b.fingers, t),
  back: mixed(a.back, b.back, t),
});
const mixed = (a: Triple, b: Triple, t: number): Triple => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** A direction given in the space of a bone. */
const along = (m: Matrix, x: number, y: number, z: number): Triple => moved([0, 0, 0], m, x, y, z);

/** Direction of a limb that hangs down, is swung forward, and is held away from the body. */
function limb(turn: number, out: number, forward: number): Triple {
  const x = Math.sin(out);
  const y = -Math.cos(out) * Math.cos(forward);
  const z = Math.cos(out) * Math.sin(forward);
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return [x * c + z * s, y, z * c - x * s];
}
