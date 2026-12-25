/**
 * Lets a body walk along behind a place that something else moves, without its feet sliding.
 *
 * `treadOf` in `objects/src/body/` knows the stride of a person on a world: when each foot comes down, how
 * it rolls, and what the trunk does. Here that stride meets a real way, with bends, slopes, and
 * stops. A foot that is down stays where it is, whatever the body does, and only a foot in the air
 * goes where the body needs it next. Whoever stops takes as many steps as it takes to stand.
 *
 * Lengths of a pose are those of the figure of 1.75 m. A figure of another size is scaled as a whole.
 */

import { leanAgainst, type Wind } from '../../objects/src/body/gusts.ts';
import {
  SIZE,
  type ArmPose,
  type LegPose,
  type Pose,
  type Side,
  type Triple,
} from '../../objects/src/body/skeleton.ts';
import type { Tread } from '../../objects/src/body/walk.ts';
import { clamp, lerp, smoothstep } from '../core/math.ts';

const SIDES = ['L', 'R'] as const;
const signOf = (side: Side): 1 | -1 => (side === 'L' ? 1 : -1);

/** Moments of a stride that are looked at to find out when a foot is down. */
const SAMPLES = 64;
/** A sole this low that moves slower than this share of the body is on the ground. */
const LOW_METERS = 0.025;
const SLOW = 0.32;
/** Height of the hips over the ground, standing, and half the distance between the feet. */
const STANDING = 0.885;
const FEET_APART = 0.105;
/** A leg is never quite straight in a suit. */
const LONGEST_LEG = (SIZE.thigh + SIZE.shin) * 0.985;
/** Slower than this, in shares of the usual speed, somebody stands. */
const STANDS_BELOW = 0.04;
/** How far a foot may be from where it should stand, in meters and radians. */
const NEAR_ENOUGH = 0.06;
const TURNED_ENOUGH = 0.22;
/** No foot points farther aside from the body than this, in radians. It turns on its ball instead. */
const MOST_ASIDE = 0.75;
/** Seconds in which a change of speed shows in the steps. */
const SPEED_LAG = 0.1;
/** Whoever moves faster than this, in meters per second, was put somewhere else. */
const JUMP = 12;
const LONGEST_FRAME = 0.4;

/** The stride of one person, with the times at which each foot is on the ground. */
export interface Stride {
  tread: Tread;
  /** Meters of one stride, for the figure of 1.75 m. */
  meters: number;
  /** For each foot, the share of the stride at which it comes down, and for how long it stays. */
  down: Readonly<Record<Side, { from: number; lasts: number }>>;
  /** How the trunk and the arms are held on average, for whoever stands still. */
  calm: Pose;
}

const wrapped = (share: number): number => share - Math.floor(share);
const turnTo = (from: number, to: number): number => {
  const turn = to - from;
  return turn - Math.PI * 2 * Math.round(turn / (Math.PI * 2));
};

/** Where the ankle is over a flat foot, once the foot rolls over its heel or its ball. */
function rolled(pitch: number): { ahead: number; up: number } {
  const [s, c] = [Math.sin(pitch), Math.cos(pitch)];
  const over = pitch < 0 ? SIZE.ball : SIZE.heel;
  return { ahead: over - (SIZE.ankle * s + over * c), up: SIZE.ankle * c - over * s };
}

const mixed = (a: Triple, b: Triple, t: number): Triple => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
const mixedArm = (a: ArmPose, b: ArmPose, t: number): ArmPose => ({
  wrist: mixed(a.wrist, b.wrist, t),
  pole: mixed(a.pole, b.pole, t),
  fingers: mixed(a.fingers, b.fingers, t),
  back: mixed(a.back, b.back, t),
});
/** Everything but the legs. */
const mixedTrunk = (a: Pose, b: Pose, t: number): Pose => ({
  pelvis: mixed(a.pelvis, b.pelvis, t),
  pelvisTurn: mixed(a.pelvisTurn, b.pelvisTurn, t),
  chestTurn: mixed(a.chestTurn, b.chestTurn, t),
  headTurn: mixed(a.headTurn, b.headTurn, t),
  breath: lerp(a.breath, b.breath, t),
  arms: { L: mixedArm(a.arms.L, b.arms.L, t), R: mixedArm(a.arms.R, b.arms.R, t) },
  legs: a.legs,
});

/** Looks through a stride once. It is the same for as long as the person and the world are. */
export function strideOf(tread: Tread): Stride {
  const meters = tread.meters / tread.scale;
  const poses = Array.from({ length: SAMPLES }, (_, i) => tread.at((i / SAMPLES) * tread.seconds));
  /** Height of heel or ball over the ground, and how far ahead of its first place it is. */
  const sole = (side: Side, i: number, part: number): [up: number, ahead: number] => {
    const { ankle, pitch } = poses[i % SAMPLES]!.legs[side];
    const [s, c] = [Math.sin(pitch), Math.cos(pitch)];
    return [
      ankle[1] - SIZE.ankle * c + part * s,
      ankle[2] + SIZE.ankle * s + part * c + (i / SAMPLES) * meters,
    ];
  };
  const downOf = (side: Side): { from: number; lasts: number } => {
    const isDown = poses.map((_, i) =>
      [SIZE.heel, SIZE.ball].some((part) => {
        const [up, ahead] = sole(side, i, part);
        const [upNext, aheadNext] = sole(side, i + 1, part);
        const moves = Math.hypot(upNext - up, aheadNext - ahead) * (SAMPLES / meters);
        return up < LOW_METERS && moves < SLOW;
      }),
    );
    const from = isDown.findIndex((down, i) => down && !isDown.at(i - 1));
    if (from < 0) return { from: side === 'L' ? 0 : 0.5, lasts: 0.6 };
    let lasts = 0;
    while (lasts < SAMPLES && isDown[(from + lasts) % SAMPLES]) lasts += 1;
    return { from: from / SAMPLES, lasts: lasts / SAMPLES };
  };
  const mean = poses.reduce((sum, pose, i) => mixedTrunk(sum, pose, 1 / (i + 1)));
  return {
    tread,
    meters,
    down: { L: downOf('L'), R: downOf('R') },
    calm: {
      ...mean,
      pelvis: [0, STANDING, mean.pelvis[2] * 0.5],
      chestTurn: [mean.chestTurn[0] * 0.6, 0, 0],
      pelvisTurn: [mean.pelvisTurn[0] * 0.6, 0, 0],
      breath: 0,
    },
  };
}

/** Where a body is at one moment, and what surrounds it. */
export interface Footing {
  seconds: number;
  x: number;
  y: number;
  z: number;
  /** Where the body faces, as an angle around y. */
  heading: number;
  scale: number;
  /** Height of the ground in the world, in meters. */
  height: (x: number, z: number) => number;
  wind: Wind | null;
  /** Share of the usual speed, for a body that was not seen a moment ago. */
  pace: number;
}

interface Foot {
  isDown: boolean;
  /** Where the flat foot stands in the world, or where its last step began. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** How far beside its goal the foot was as it left the ground, and since which share. */
  offX: number;
  offY: number;
  offZ: number;
  offYaw: number;
  left: number;
}

const newFoot = (): Foot => ({
  ...{ isDown: true, x: 0, y: 0, z: 0, yaw: 0 },
  ...{ offX: 0, offY: 0, offZ: 0, offYaw: 0, left: 0 },
});

/** One walking body. It remembers where its feet are. */
export class Walker {
  private stride: Stride;
  private share: number;
  private last: Footing | null = null;
  /** Speed as a share of the usual one, and radians that the body turns in a second. */
  private pace = 0;
  private turning = 0;
  private readonly feet: Record<Side, Foot> = { L: newFoot(), R: newFoot() };

  constructor(stride: Stride, share = 0) {
    this.stride = stride;
    this.share = wrapped(share);
  }

  /** Goes on with the stride of somebody else, or of the same person on another day. */
  take(stride: Stride): void {
    this.stride = stride;
  }

  /** Whether a foot stands on the ground. */
  isDown(side: Side): boolean {
    return this.feet[side].isDown;
  }

  /** Where a foot is in its step: down for so long already, or in the air for that share. */
  private phaseOf(side: Side): { isDown: boolean; share: number } {
    const { from, lasts } = this.stride.down[side];
    const since = wrapped(this.share - from);
    return since < lasts
      ? { isDown: true, share: since / lasts }
      : { isDown: false, share: (since - lasts) / (1 - lasts) };
  }

  /** The body at the moment `now`. Moments come one after the other. */
  at(now: Footing): Pose {
    const { last, stride } = this;
    const passed = last ? now.seconds - last.seconds : 0;
    const gone = last ? Math.hypot(now.x - last.x, now.z - last.z) : 0;
    const { seconds: strideSeconds } = stride.tread;
    const isNew = !last || passed < 0 || passed > LONGEST_FRAME || gone > JUMP * passed + 0.05;
    if (isNew) {
      this.pace = now.pace;
      this.turning = 0;
    } else if (passed > 0) {
      const usual = (stride.meters * now.scale) / strideSeconds;
      const lag = 1 - Math.exp(-passed / SPEED_LAG);
      const wasStanding = this.pace < STANDS_BELOW;
      this.pace = lerp(this.pace, Math.min(2, gone / passed / usual), lag);
      this.turning = lerp(this.turning, turnTo(last.heading, now.heading) / passed, lag);
      if (wasStanding && this.pace >= STANDS_BELOW) this.setOff(now);
    }
    this.last = { ...now };

    const isWalking = this.pace >= STANDS_BELOW;
    const isSettled =
      !isWalking && SIDES.every((side) => this.feet[side].isDown && this.missOf(side, now) <= 1);
    // Slow people take shorter and fewer steps. Whoever turns on the spot takes quick, small ones.
    const least = isSettled ? 0 : 0.75 + 0.9 * Math.min(1, Math.abs(this.turning) / 2);
    const quick = Math.max(isWalking ? this.pace ** 0.45 : 0, least);
    const wide = quick > 0 ? Math.min(1.2, this.pace / quick) : 0;
    if (!isNew) this.share = wrapped(this.share + (quick * passed) / strideSeconds);

    const pose = stride.tread.at(this.share * strideSeconds);
    const trunk = mixedTrunk(stride.calm, pose, Math.min(1, wide));
    const { pelvis, breath } = this.idle(trunk, now.seconds, 1 - Math.min(1, wide));
    const body = { ...trunk, pelvis, breath };
    const leaning = now.wind ? leant(body, now.wind, now) : { pose: body, x: 0, z: 0 };
    const legs = {
      L: this.leg('L', pose, wide, isNew, now, leaning),
      R: this.leg('R', pose, wide, isNew, now, leaning),
    };
    return within({ ...leaning.pose, legs });
  }

  /** Begins with the foot that is farther behind, just before it leaves the ground. */
  private setOff(now: Footing): void {
    const behind = (side: Side): number => {
      const { x, z } = this.feet[side];
      return (x - now.x) * Math.sin(now.heading) + (z - now.z) * Math.cos(now.heading);
    };
    const first: Side = behind('L') <= behind('R') ? 'L' : 'R';
    if (!this.feet.L.isDown || !this.feet.R.isDown) return;
    const { from, lasts } = this.stride.down[first];
    this.share = wrapped(from + lasts - 0.03);
  }

  /** How far a foot is from where it would stand, against what nobody would mind. */
  private missOf(side: Side, { x, z, heading, scale }: Footing): number {
    const foot = this.feet[side];
    const aside = signOf(side) * FEET_APART * scale;
    const away = Math.hypot(
      foot.x - x - Math.cos(heading) * aside,
      foot.z - z + Math.sin(heading) * aside,
    );
    const turned = Math.abs(turnTo(heading + signOf(side) * 0.12, foot.yaw));
    return Math.max(away / (NEAR_ENOUGH * scale), turned / TURNED_ENOUGH);
  }

  /** Nobody stands like a statue: weight goes from one leg to the other, and the chest breathes. */
  private idle(
    { pelvis: [x, y, z], breath }: Pose,
    seconds: number,
    still: number,
  ): Pick<Pose, 'pelvis' | 'breath'> {
    const phase = this.stride.tread.meters * 37;
    const sway = Math.sin(seconds * 0.55 + phase) * Math.min(1, 1.4 + Math.sin(seconds * 0.23));
    return {
      pelvis: [x + 0.028 * sway * still, y - 0.006 * sway * sway * still, z],
      breath: breath + 0.012 * Math.sin(seconds * 1.6 + phase) * still,
    };
  }

  /** One leg: a foot that stays where it stands, or one on its way to the next place. */
  private leg(
    side: Side,
    pose: Pose,
    wide: number,
    isNew: boolean,
    now: Footing,
    lean: { x: number; z: number },
  ): LegPose {
    const foot = this.feet[side];
    const { scale, heading } = now;
    const sign = signOf(side);
    const own = pose.legs[side];
    const phase = this.phaseOf(side);
    const strength = Math.min(1, wide);
    const pitch = own.pitch * strength;
    const roll = rolled(pitch);
    const rest = sign * Math.max(FEET_APART, Math.abs(own.ankle[0]));
    // The flat foot below the ankle, in the space of the body.
    const flatX = lerp(rest, own.ankle[0], strength) + lean.x;
    const flatZ = (own.ankle[2] - rolled(own.pitch).ahead) * wide + lean.z;
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    const goalX = now.x + scale * (cos * flatX + sin * flatZ);
    const goalZ = now.z + scale * (cos * flatZ - sin * flatX);
    const goalYaw = heading + lerp(sign * 0.12, own.yaw, strength) + this.turning * 0.2;
    // Under a roof or on a stair the way knows the floor, and the ground does not.
    const isOnFloor = Math.abs(now.height(now.x, now.z) - now.y) > 0.06;
    const groundAt = (x: number, z: number): number => (isOnFloor ? now.y : now.height(x, z));

    if (isNew) Object.assign(foot, { ...newFoot(), isDown: phase.isDown });
    if (isNew || (!foot.isDown && phase.isDown)) {
      Object.assign(foot, { isDown: phase.isDown, x: goalX, z: goalZ, yaw: goalYaw });
      foot.y = groundAt(goalX, goalZ);
    } else if (foot.isDown && !phase.isDown && phase.share < 0.35) {
      // Whoever stands lifts only a foot that is in the wrong place.
      if (this.pace >= STANDS_BELOW || this.missOf(side, now) > 1)
        Object.assign(foot, {
          isDown: false,
          offX: foot.x - goalX,
          offY: foot.y - groundAt(goalX, goalZ),
          offZ: foot.z - goalZ,
          offYaw: turnTo(goalYaw, foot.yaw),
          left: phase.share,
        });
    }

    let [x, y, z, yaw] = [foot.x, foot.y, foot.z, foot.yaw];
    let tilt = pitch;
    let up = roll.up;
    if (foot.isDown) {
      const aside = turnTo(heading, yaw);
      if (Math.abs(aside) > MOST_ASIDE) foot.yaw = yaw = heading + Math.sign(aside) * MOST_ASIDE;
      // A foot that waits for the other one stands flat, whatever the stride does meanwhile.
      if (!phase.isDown) {
        tilt = 0;
        up = SIZE.ankle;
      }
    } else {
      const way = clamp((phase.share - foot.left) / Math.max(1e-3, 1 - foot.left), 0, 1);
      const kept = 1 - smoothstep(0, 0.92, way);
      x = goalX + foot.offX * kept;
      z = goalZ + foot.offZ * kept;
      y = groundAt(goalX, goalZ) + foot.offY * kept;
      yaw = goalYaw + foot.offYaw * kept;
      const clear = Math.max(0, own.ankle[1] - rolled(own.pitch).up);
      up += clear * Math.max(0.45, strength);
    }
    const ahead = tilt === 0 ? 0 : roll.ahead;
    const worldX = x + Math.sin(yaw) * ahead * scale;
    const worldZ = z + Math.cos(yaw) * ahead * scale;
    const [dx, dz] = [(worldX - now.x) / scale, (worldZ - now.z) / scale];
    const facing = turnTo(heading, yaw);
    return {
      ankle: [dx * cos - dz * sin, (y - now.y) / scale + up, dx * sin + dz * cos],
      pole: [Math.sin(facing * 0.7) + sign * 0.04, 0.15, 1],
      yaw: facing,
      pitch: tilt,
      toe: foot.isDown ? Math.max(0, -tilt) : (own.toe ?? 0) * strength,
    };
  }
}

/** Lowers the hips until both legs reach the ground, and never by a jerk: legs bend first. */
function within(pose: Pose): Pose {
  const [x, y, z] = pose.pelvis;
  let most = y;
  for (const side of SIDES) {
    const [ax, ay, az] = pose.legs[side].ankle;
    const away = Math.hypot(ax - x - signOf(side) * SIZE.hipHalf, az - z);
    const reach = Math.sqrt(Math.max(0, LONGEST_LEG * LONGEST_LEG - away * away));
    most = Math.min(most, ay + reach);
  }
  const drop = y - Math.max(most, y - 0.3);
  if (drop <= 0) return pose;
  const lower = ([px, py, pz]: Triple): Triple => [px, py - drop, pz];
  const arm = (one: ArmPose): ArmPose => ({ ...one, wrist: lower(one.wrist) });
  return {
    ...pose,
    pelvis: [x, y - drop, z],
    arms: { L: arm(pose.arms.L), R: arm(pose.arms.R) },
  };
}

/**
 * Leans a body against the wind. The feet stay downwind of the hips, and `x` and `z` say how far.
 * A gust first pushes the chest and is answered a moment later.
 */
function leant(
  pose: Pose,
  wind: Wind,
  { seconds, heading }: Footing,
): { pose: Pose; x: number; z: number } {
  const lean = leanAgainst(wind.answer(seconds));
  const shove = 0.35 * (leanAgainst(wind.push(seconds)) - lean);
  if (lean < 0.004) return { pose, x: 0, z: 0 };
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [wx, wz] = wind.toward;
  const aside = wx * cos - wz * sin;
  const ahead = wx * sin + wz * cos;
  const pitch = -(lean - shove) * ahead;
  const roll = (lean - shove) * aside;
  const [px, py, pz] = pose.pelvis;
  const waist = py + SIZE.waistUp;
  /** Small turns of the trunk around the waist. */
  const tipped = ([x, y, z]: Triple): Triple => [
    x - (y - waist) * Math.sin(roll),
    y + (x - px) * Math.sin(roll) - (z - pz) * Math.sin(pitch),
    z + (y - waist) * Math.sin(pitch),
  ];
  const arm = (one: ArmPose): ArmPose => ({ ...one, wrist: tipped(one.wrist) });
  const add = ([x, y, z]: Triple, share: number, side: number): Triple => [
    x + share * pitch,
    y,
    z + side * roll,
  ];
  const under = Math.tan(lean) * STANDING * 0.8;
  return {
    pose: {
      ...pose,
      pelvisTurn: add(pose.pelvisTurn, 0.35, 0.6),
      chestTurn: add(pose.chestTurn, 1, 1),
      headTurn: add(pose.headTurn, 0.35, 0.25),
      arms: { L: arm(pose.arms.L), R: arm(pose.arms.R) },
    },
    x: under * aside,
    z: under * ahead,
  };
}
