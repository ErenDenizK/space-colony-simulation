/** What the arms and the back of somebody do who works, whatever their legs do. */

import type { ArmPose, Triple } from '../../objects/src/body/skeleton.ts';
import type { Pose } from '../../objects/src/objects/person/rig.ts';
import { lerp, smoothstep } from '../core/math.ts';

export type Side = 'L' | 'R';
const SIDES = ['L', 'R'] as const;

/**
 * What the hands of somebody hold, as places in the world, or null for an arm that swings as they
 * walk. The hands are where the thing is, so nobody carries anything beside their hands.
 */
export interface Handling {
  grips: Record<Side, Triple | null>;
  /** How deep they bend down, from 0 to 1. */
  stoop: number;
  /** Their arms are behind them, for what they pull. */
  isBehind?: boolean;
  /** Their arm hangs beside them, in the hand of somebody else. */
  isBeside?: boolean;
}

/** How far somebody has taken hold of something. */
export interface Hold {
  arms: Record<Side, { pose: ArmPose; share: number } | null>;
  stoop: number;
  /** When that was, in seconds. */
  at: number;
}
export const freeHands = (at: number): Hold => ({ arms: { L: null, R: null }, stoop: 0, at });

/** Seconds in which hands take hold of something, or let go, and in which they follow it. */
const TAKES = 0.6;
const FOLLOWS = 0.09;
const BENDS = 0.45;
/** From the wrist to the palm: along the fingers, and away from the back of the hand, in meters. */
const PALM = { along: 0.078, in: 0.024 };
/** How somebody bends down: the hips sink and go back, and the back leans forward, in radians. */
const STOOP = { down: 0.3, back: 0.13, hips: 0.5, chest: 1.15 };
/** Height of the shoulders, how far they are apart, and how far an arm reaches, in meters. */
const SHOULDER = { up: 1.36, half: 0.2, reach: 0.55 };

/** Where somebody stands, and how large they are. */
interface Standing {
  x: number;
  y: number;
  z: number;
  heading: number;
  scale: number;
}

const unit = (v: Triple): Triple => {
  const long = Math.hypot(...v) || 1;
  return [v[0] / long, v[1] / long, v[2] / long];
};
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

/** An arm that hangs down to the hand of somebody beside it, with the elbow behind. */
function hangingTo(sign: number, shoulder: Triple, along: Triple, far: number): ArmPose {
  const reach = Math.min(SHOULDER.reach, far) - PALM.along;
  return {
    wrist: [
      shoulder[0] + along[0] * reach,
      shoulder[1] + along[1] * reach,
      shoulder[2] + along[2] * reach,
    ],
    pole: [sign * 0.1, 0, -1],
    ...{ fingers: along, back: [-sign * 0.3, 0, 0.95] },
  };
}

/** An arm whose palm lies at a place in the world, in the space of a figure that looks along z. */
function armTo(
  side: Side,
  grip: Triple,
  { x, y, z, heading, scale }: Standing,
  { stoop, isBehind = false, isBeside = false }: Handling,
): ArmPose {
  const sign = side === 'L' ? 1 : -1;
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const [dx, dz] = [grip[0] - x, grip[2] - z];
  const at: Triple = [
    (cos * dx - sin * dz) / scale,
    (grip[1] - y) / scale,
    (sin * dx + cos * dz) / scale,
  ];
  const shoulder: Triple = [
    sign * SHOULDER.half,
    SHOULDER.up - 0.45 * stoop,
    (isBehind ? 0 : 0.04) + 0.42 * stoop,
  ];
  const out: Triple = [at[0] - shoulder[0], at[1] - shoulder[1], at[2] - shoulder[2]];
  const far = Math.hypot(...out);
  const along = unit(out);
  if (isBeside) return hangingTo(sign, shoulder, along, far);
  // Fingers go on in the direction of the arm and close around what is there.
  const fingers = unit([
    along[0] - sign * 0.35,
    along[1] * 0.6,
    along[2] + (isBehind ? -0.2 : 0.3),
  ]);
  const back = unit(isBehind ? [sign, 0.2, 0] : [sign * 0.75, 0.65, -0.1]);
  const reach = Math.min(1, SHOULDER.reach / Math.max(far, 1e-3));
  const palm: Triple = [
    shoulder[0] + out[0] * reach,
    shoulder[1] + out[1] * reach,
    shoulder[2] + out[2] * reach,
  ];
  const wristAt = (k: 0 | 1 | 2): number => palm[k] - PALM.along * fingers[k] + PALM.in * back[k];
  return {
    wrist: [wristAt(0), wristAt(1), wristAt(2)],
    pole: isBehind ? [sign * 0.5, 0, -0.9] : [sign * 0.8, -0.7, -0.35],
    ...{ fingers, back },
  };
}

/** Brings somebody nearer to what they do now, and returns their pose with that. */
export function withHands(
  hold: Hold,
  wanted: Handling | null,
  pose: Pose,
  standing: Standing,
  seconds: number,
): Pose {
  const passed = Math.max(0, seconds - hold.at);
  hold.at = seconds;
  const arms = { ...pose.arms };
  const stoop = wanted?.stoop ?? 0;
  const step = passed / BENDS;
  hold.stoop += Math.min(step, Math.max(-step, stoop - hold.stoop));
  for (const side of SIDES) {
    const grip = wanted?.grips[side];
    const held = hold.arms[side];
    if (grip) {
      const target = armTo(side, grip, standing, { ...wanted!, stoop: hold.stoop });
      hold.arms[side] = held
        ? {
            pose: mixedArm(held.pose, target, 1 - Math.exp(-passed / FOLLOWS)),
            share: Math.min(1, held.share + passed / TAKES),
          }
        : { pose: target, share: Math.min(1, passed / TAKES) };
    } else if (held) {
      held.share -= passed / TAKES;
      if (held.share <= 0) hold.arms[side] = null;
    }
    const now = hold.arms[side];
    if (now) arms[side] = mixedArm(pose.arms[side], now.pose, smoothstep(0, 1, now.share));
  }
  const bent = smoothstep(0, 1, hold.stoop);
  if (bent === 0) return { ...pose, arms };
  const { pelvis, pelvisTurn, chestTurn } = pose;
  return {
    ...{ ...pose, arms },
    pelvis: [pelvis[0], pelvis[1] - STOOP.down * bent, pelvis[2] - STOOP.back * bent],
    pelvisTurn: [pelvisTurn[0] + STOOP.hips * bent, pelvisTurn[1], pelvisTurn[2]],
    chestTurn: [chestTurn[0] + STOOP.chest * bent, chestTurn[1], chestTurn[2]],
  };
}
