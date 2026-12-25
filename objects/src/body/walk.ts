/**
 * The walk outside: where somebody is on their way, and how their body looks, at any second.
 *
 * `plan.ts` decides each footfall and the path of the center of mass. This file hangs a body on it:
 * legs reach from the hips to the feet, the pelvis drops, turns, and shifts, the chest answers it,
 * arms swing late, and the head stays calm. Everything is a pure function of time.
 */
import { gaitAt, type Habits, habitsOf, swingSeconds } from './gait.ts';
import { leanAgainst, type Wind, windOn } from './gusts.ts';
import { type Beat, bodyAt, hipsBehind, type Mark } from './beats.ts';
import { EVEN_STEPS, type Stop } from './draft.ts';
import { type Contact, type Flight, flightAt, rolled, soleTilt } from './feet.ts';
import { type Plan, planWalk } from './plan.ts';
import {
  type ArmPose,
  chance,
  clamp,
  ease,
  type LegPose,
  lerp,
  lot,
  type Pose,
  SIZE,
  type Triple,
  DEEPEST,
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
  /** For the figure of 1.75 m, around its own origin. Scale the figure by `Journey.scale`. */
  pose: Pose;
}

export interface Journey {
  /** Size of this person compared with the figure of 1.75 m. */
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
  const { scale, key, tired } = habits;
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
    const every = habits.speed * (tired > 0.45 ? lerp(75, 24, tired) : 95);
    let at = from + every * (0.35 + 0.8 * lot(key, place));
    for (let i = 1; to - at > 4 && i < 60; i += 1) {
      const rest = tired > 0.45 && lot(key, place + i) < 0.4 + tired * 0.5;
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
  const wind: Wind = { ...calm, push: () => calm.steady, answer: () => calm.steady };
  const plan = planWalk(habits, {
    way: { ...layWay([0, 0, 0, 1000], 0, false) },
    stops: [],
    wind,
    height: () => 0,
    even: true,
    loops: false,
  });
  const draw = bodyOf(habits, plan, wind);
  const from = plan.beats[EVEN_STEPS]!;
  const to = plan.beats[EVEN_STEPS + 2]!;
  const seconds = to.start - from.start;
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

/** From one mark to the next without a corner. */
const glide = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2;

function bodyOf(habits: Habits, plan: Plan, wind: Wind): (time: number, clock: number) => Moment {
  const { key, scale, gravity, lightness, old, tired, habit, load, child } = habits;
  const { beats } = plan;
  const last = beats.length - 1;
  const { reach } = gaitAt(habits, habits.speed);
  const inAir: Flight = { ahead: 0, x: 0, y: 0, z: 0, pitch: 0, toe: 0 };
  const roll: [number, number] = [0, 0];
  const heavy = clamp(load - 1.2, 0, 1.6);
  const breathSeconds = lerp(4.6, 2.3, clamp(0.55 * tired + 0.35 * heavy + 0.2 * old, 0, 1));
  const breathDepth = 0.012 * (1 + 1.2 * tired + 0.5 * heavy);
  const phase = lot(key, 50);
  // Where nothing pulls the arms down they float: elbows bent and away from the body, as in films
  // from space stations. The angles are an estimate.
  const elbow =
    0.3 + 0.4 * lightness ** 1.5 + 0.5 * old * (1 - tired) + 0.18 * child - 0.24 * tired;
  const apart = 0.17 + 0.16 * lightness ** 1.5 + 0.05 * old + 0.04 * heavy;
  // Seconds by which each joint follows the one above it.
  const swing = swingSeconds(gravity);
  const [lateArm, lateFore, lateHand] = [0.06 * swing, 0.14 * swing, 0.22 * swing];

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
  /** A mark some seconds ago. */
  const late = (
    name: 'swing' | 'twist' | 'spread' | 'rest',
    time: number,
    delay: number,
  ): number => {
    let i = cursor;
    while (i > 0 && beats[i]!.start > time - delay) i -= 1;
    const from = beats[i]!;
    const to = beats[Math.min(last, i + 1)]!;
    return lerp(
      from[name],
      to[name],
      glide(clamp((time - delay - from.start) / from.seconds, 0, 1)),
    );
  };

  return (time, clock) => {
    const index = beatAt(time);
    const beat: Beat = beats[index]!;
    const next = beats[Math.min(last, index + 1)]!;
    const since = time - beat.start;
    const share = clamp(since / beat.seconds, 0, 1);
    const soft = glide(share);
    const mark = (name: Exclude<keyof Mark, 'heading' | 'distance'> | 'leeX' | 'leeZ'): number =>
      lerp(beat[name], next[name], soft);
    const body = bodyAt(beat, gravity, since);

    // Turning goes on evenly through the steps of a bend.
    const before = beats[Math.max(0, index - 1)]!;
    const beyond = beats[Math.min(last, index + 2)]!;
    const rateAt = (a: Mark & { start: number }, b: Mark & { start: number }): number =>
      b.start > a.start ? (b.heading - a.heading) / (b.start - a.start) : 0;
    const heading = hermite(
      beat.heading,
      rateAt(before, next) * beat.seconds,
      next.heading,
      rateAt(beat, beyond) * beat.seconds,
      share,
    );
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
    const lean = leanAgainst(wind.answer(clock));
    const shove = 0.35 * (leanAgainst(push) - lean);
    const [wx, wz] = wind.toward;
    const blowAside = wx * cos - wz * sin;
    const blowAhead = wx * sin + wz * cos;
    const pitchWind = -(lean - shove) * blowAhead;
    const rollWind = (lean - shove) * blowAside;

    // Trunk.
    const moving = clamp(lerp(beat.speed, next.speed, soft) / habits.speed, 0, 1.2);
    const rest = mark('rest');
    const spread = mark('spread');
    const dip = 0.5 - 0.5 * Math.cos(TURN * share);
    const nod =
      beat.carrier === 0 ? 0 : dip * (0.012 + 0.05 * tired + 0.03 * heavy + 0.02 * old) * moving;
    const drop = beat.carrier * beat.drop * dip;
    const slow = (seconds: number, place: number): number =>
      Math.sin(TURN * (clock / seconds + lot(key, place)));
    const unsteady = (0.006 + 0.022 * tired + 0.012 * habit) * (1 + slow(7.3, 60)) * 0.5;
    const sway = unsteady * slow(2.9, 61);
    const upright = mark('pitch') + nod + unsteady * 0.7 * slow(3.7, 62);
    const pitch = upright + pitchWind;
    const twist = mark('twist');
    const chestTwist = 0.85 * late('twist', time, 0.05 * swing);
    const pelvisPitch = 0.35 * (pitch - 0.05) + 0.12 * rest;
    const pelvisTurn: Triple = [pelvisPitch, -twist, drop + 0.6 * rollWind + sway * 0.5];
    const chestTurn: Triple = [
      lerp(upright, 1.14, rest) + pitchWind,
      chestTwist + 0.22 * mark('lookAside'),
      -0.55 * drop + rollWind + sway,
    ];
    const headTurn: Triple = [
      0.05 +
        0.1 * old +
        0.55 * tired +
        mark('lookDown') +
        0.3 * rest +
        0.35 * pitchWind +
        0.02 * slow(5.3, 63) -
        0.05 * child,
      mark('lookAside') + 0.05 * slow(11, 64) * (1 - tired),
      0.25 * rollWind + 0.05 * tired * slow(6.1, 65),
    ];
    const wave = clock / breathSeconds + phase;
    const breath =
      breathDepth * (1 + rest) * (Math.sin(TURN * wave) + 0.25 * Math.sin(2 * TURN * wave));

    const [leeX, leeZ] = [mark('leeX'), mark('leeZ')];
    const back = hipsBehind(upright, habits.packLean, rest);
    const ground = lerp(beat.ground, next.ground, soft);
    const pelvis: Triple = [
      0.16 * Math.sin(chestTurn[2] - rollWind) + leeX * cos - leeZ * sin,
      body.height - ground - 0.055 * rest,
      leeX * sin + leeZ * cos - back,
    ];

    const hips = turnMatrix(pelvisTurn);
    const chest = turnMatrix(chestTurn);
    const waist = moved(pelvis, hips, 0, SIZE.waistUp, 0);

    const legOf = (contact: Contact, sign: 1 | -1): LegPose => {
      let [x, y, z, tilt, toe, yaw] = [0, 0, 0, 0, 0, contact.yaw];
      const hip = moved(pelvis, hips, sign * SIZE.hipHalf, 0, 0);
      const { next: to } = contact;
      const flying = time > contact.end && to !== null;
      const pole: Triple = [0, 0.15, 1];
      if (!flying) {
        const stand = (): Triple => {
          rolled(tilt, roll);
          x = contact.x + Math.sin(contact.yaw) * roll[0];
          y = contact.ground + roll[1];
          z = contact.z + Math.cos(contact.yaw) * roll[0];
          return [
            (x - body.x) * cos - (z - body.z) * sin,
            y - ground,
            (x - body.x) * sin + (z - body.z) * cos,
          ];
        };
        tilt = soleTilt(contact, time);
        const ankle = stand();
        const knee = kneeOf(hip, ankle, pole);
        // An ankle bends only so far. In a deep crouch the heel comes off the ground.
        const over = Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]) + tilt - DEEPEST;
        if (over > 0) {
          const since = clamp((time - contact.start) / 0.05, 0, 1);
          const left = clamp((contact.end - time) / 0.12, 0, 1);
          tilt -= (1.5 * over * over * glide(since) * glide(left)) / (over + 0.06);
          stand();
        }
        toe = tilt < 0 ? -tilt : 0;
      } else {
        const way = clamp((time - contact.end) / (to.start - contact.end), 0, 1);
        flightAt(contact, to, way, inAir);
        ({ x, y, z, pitch: tilt, toe } = inAir);
        const middle = 16 * (way * (1 - way)) ** 2;
        // The leg hangs from the hips, so it rises with them.
        y += middle * Math.max(0, body.height - plan.hips) * 0.5;
        yaw = lerp(contact.yaw, to.yaw, ease(0, 1, way));
        // It swings through a little closer to the other one.
        x -= cos * sign * 0.012 * middle;
        z += sin * sign * 0.012 * middle;
      }
      const dx = x - body.x;
      const dz = z - body.z;
      let ankle: Triple = [dx * cos - dz * sin, y - ground, dx * sin + dz * cos];
      if (flying) {
        // Before the leg is stretched out, the foot gives way.
        const way = inAir.ahead;
        const soft = ease(0, 0.15, way) * (1 - ease(0.84, 1, way));
        const [ax, ay, az] = [ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]];
        const size = Math.hypot(ax, ay, az);
        const eased = lerp(size, shortOf(size, reach * 0.93, reach * 0.995), soft);
        const short = shortOf(eased, LONGEST * 0.988, LONGEST * 0.9985);
        if (short < size) {
          const cut = short / size;
          ankle = [hip[0] + ax * cut, hip[1] + ay * cut, hip[2] + az * cut];
        }
      }
      if (flying) {
        // The boot hangs from the shin, so it cannot be level while the shin is far from upright.
        const knee = kneeOf(hip, ankle, pole);
        const over = Math.atan2(knee[2] - ankle[2], knee[1] - ankle[1]) + tilt - DEEPEST;
        if (over > 0) {
          const way = inAir.ahead;
          const turn =
            (1.1 * over * over * glide(clamp(8 * Math.min(way, 1 - way), 0, 1))) / (over + 0.06);
          tilt -= turn;
          ankle = [ankle[0], ankle[1] + 0.16 * turn, ankle[2]];
        }
      }
      const facing = yaw - heading;
      return {
        ankle,
        pole: [Math.sin(facing * 0.7) + sign * (0.03 + 0.1 * old + 0.06 * rest), 0.15, 1],
        yaw: facing,
        pitch: tilt,
        toe,
      };
    };
    const legs = { L: legOf(beat.left, 1), R: legOf(beat.right, -1) };

    // Arms hang from the chest and swing late. In free fall they rise, and they sink after landing.
    const float = 0.12 * body.climb;
    const facing = chestTurn[1] * 0.6;
    const armOf = (sign: 1 | -1): ArmPose => {
      const upper = -sign * late('swing', time, lateArm);
      const lower = -sign * late('swing', time, lateFore);
      const hand = -sign * late('swing', time, lateHand);
      const own = 0.05 * chance(key, 70 + sign);
      const balance = spread * (0.75 + 0.25 * slow(1.7, 66 + sign));
      const flex = upper * (upper > 0 ? 0.85 : 1.05) + 0.12 * pitch - 0.2 + 0.16 * tired + own;
      const bend =
        elbow +
        0.42 * Math.max(0, lower + 0.12) * (1 - 0.6 * tired) +
        0.3 * balance +
        0.02 * slow(3.1, 68 + sign);
      const out = apart + own + float + 0.75 * balance + 0.35 * Math.max(0, sign * rollWind);
      const shoulder = moved(waist, chest, sign * SIZE.shoulderHalf, SIZE.shoulderUp, -0.008);
      const first = limb(facing, sign * out, flex);
      const second = limb(
        facing - sign * (0.2 + 0.35 * Math.max(0, lower)),
        sign * (out * 0.8 + 0.1 * balance),
        flex + bend,
      );
      const free: Triple = [
        shoulder[0] + first[0] * SIZE.upperArm + second[0] * SIZE.foreArm,
        shoulder[1] + first[1] * SIZE.upperArm + second[1] * SIZE.foreArm,
        shoulder[2] + first[2] * SIZE.upperArm + second[2] * SIZE.foreArm,
      ];
      const fingers = limb(
        facing - sign * 0.25,
        sign * out * 0.7,
        flex + bend - 0.3 + 0.35 * (hand - lower) + 0.22 * lightness,
      );
      const pole: Triple = [
        first[0] - second[0] + sign * 0.1,
        first[1] - second[1],
        first[2] - second[2],
      ];
      const outward: Triple = [sign * Math.cos(facing), 0, 0.3 - sign * Math.sin(facing)];
      if (rest < 1e-4) return { wrist: free, pole, fingers, back: outward };
      // Hands on the thighs, just above the knees.
      const leg = legs[sign === 1 ? 'L' : 'R'];
      const hip = moved(pelvis, hips, sign * SIZE.hipHalf, 0, 0);
      const knee = kneeOf(hip, leg.ankle, leg.pole);
      const on: Triple = [
        lerp(hip[0], knee[0], 0.74) + sign * 0.045,
        lerp(hip[1], knee[1], 0.74) + 0.13,
        lerp(hip[2], knee[2], 0.74) + 0.06,
      ];
      const t = rest;
      return {
        wrist: mixed(free, on, t),
        pole: mixed(pole, [sign * 0.8, 0.1, -0.6], t),
        fingers: mixed(fingers, [-sign * 0.25, -0.85, 0.45], t),
        back: mixed(outward, [sign * 0.25, 0.45, 0.85], t),
      };
    };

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
        breath,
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

const mixed = (a: Triple, b: Triple, t: number): Triple => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

/** Direction of a limb that hangs down, is swung forward, and is held away from the body. */
function limb(turn: number, out: number, forward: number): Triple {
  const x = Math.sin(out);
  const y = -Math.cos(out) * Math.cos(forward);
  const z = Math.cos(out) * Math.sin(forward);
  const [s, c] = [Math.sin(turn), Math.cos(turn)];
  return [x * c + z * s, y, z * c - x * s];
}

type Matrix = readonly number[];
/** Turn around y, then tilt around x, then lean around z, as rows. The skeleton uses the same order. */
function turnMatrix([x, y, z]: Triple): Matrix {
  const [a, b] = [Math.cos(x), Math.sin(x)];
  const [c, d] = [Math.cos(y), Math.sin(y)];
  const [e, f] = [Math.cos(z), Math.sin(z)];
  return [
    c * e + d * b * f,
    d * b * e - c * f,
    a * d,
    a * f,
    a * e,
    -b,
    c * b * f - d * e,
    d * f + c * b * e,
    a * c,
  ];
}
const moved = (origin: Triple, m: Matrix, x: number, y: number, z: number): Triple => [
  origin[0] + m[0]! * x + m[1]! * y + m[2]! * z,
  origin[1] + m[3]! * x + m[4]! * y + m[5]! * z,
  origin[2] + m[6]! * x + m[7]! * y + m[8]! * z,
];
