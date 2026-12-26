import { Vector3 } from 'three';
import { FIVE, GROWN, type Stature } from '../../objects/src/body/stature.ts';
import type { Grip } from '../../objects/src/objects/person/poses';
import {
  type ArmPose,
  chestFrame,
  frameFrom,
  type LegPose,
  type Pose,
  type Side,
  signOf,
  SIZE,
  thighFrame,
  type Triple,
} from '../../objects/src/objects/person/rig';
import { v } from '../power-kit/plain';

/** Middle of the pelvis above whatever it rests on. The cloth is pressed flat below it. */
const REST = 0.098;

export interface Sitting {
  pose: Pose;
  grips: Record<Side, Grip>;
  /** The figure that sits. The pose is in the lengths of a grown one, whoever it is. */
  stature: Stature;
  /** Whether the soles stand on the ground, and whether they have sunk in with their whole length. */
  stands: boolean;
  flat: boolean;
}

type Trunk = Omit<Pose, 'arms' | 'legs'>;

const triple = ({ x, y, z }: Vector3): Triple => [x, y, z];

const flat = (ankle: Triple, pole: Triple, yaw: number, pitch = 0): LegPose => ({
  ankle,
  pole,
  yaw,
  pitch,
});

function shoulderOf(trunk: Trunk, side: Side): Vector3 {
  return v(signOf(side) * SIZE.shoulderHalf, SIZE.shoulderUp, -0.008).applyMatrix4(
    chestFrame(trunk),
  );
}

/** An arm whose elbow comes to lie where it can rest, with the forearm in a given direction. */
function armOver(
  trunk: Trunk,
  side: Side,
  elbow: Vector3,
  forward: Vector3,
  hand: Pick<ArmPose, 'fingers' | 'back'>,
): ArmPose {
  const shoulder = shoulderOf(trunk, side);
  const bent = elbow.clone().sub(shoulder).setLength(SIZE.upperArm).add(shoulder);
  const wrist = bent.clone().addScaledVector(forward.clone().normalize(), SIZE.foreArm);
  const pole = bent.clone().sub(shoulder.clone().lerp(wrist, SIZE.upperArm / 0.525));
  return { wrist: triple(wrist), pole: triple(pole), ...hand };
}

/** A hand on the thigh, a little inward, with the palm on the cloth. */
function onThigh(trunk: Trunk & Pick<Pose, 'legs'>, side: Side, down: number): ArmPose {
  const thigh = thighFrame(trunk, side);
  const sign = signOf(side);
  const top = v(-0.012 * sign, -down, 0.1).applyMatrix4(thigh);
  const fingers = v(-0.3 * sign, -1, -0.06).transformDirection(thigh);
  const back = v(-0.12 * sign, 0, 1).transformDirection(thigh);
  const turn = frameFrom(new Vector3(), fingers.clone().negate(), back);
  return {
    wrist: triple(top.sub(v(0, -0.062, -0.021).applyMatrix4(turn))),
    pole: [0.9 * sign, -0.35, -0.5],
    fingers: triple(fingers),
    back: triple(back),
  };
}

/** Leans back on both hands, whose fingers reach over the back edge of the seat. */
function leaning(seat: number, sole: number): Sitting {
  const trunk: Trunk = {
    pelvis: [0, seat + REST, 0],
    pelvisTurn: [-0.42, 0, 0.02],
    chestTurn: [-0.33, 0.05, -0.03],
    headTurn: [-0.05, 0.16, 0.07],
    breath: 0,
  };
  const prop = (side: Side): ArmPose => {
    const sign = signOf(side);
    return {
      wrist: [sign * 0.34, seat + 0.058, side === 'L' ? -0.232 : -0.212],
      pole: [sign * 0.7, 0.1, -0.8],
      fingers: [sign * 0.24, -0.42, -0.88],
      back: [sign * 0.1, 0.88, -0.45],
    };
  };
  return {
    pose: {
      ...trunk,
      legs: {
        L: flat([0.14, sole + 0.012, 0.66], [0.1, 1, 0.3], 0.24, 0.32),
        R: flat([-0.13, sole, 0.4], [-0.16, 1, 0.5], -0.2),
      },
      arms: { L: prop('L'), R: prop('R') },
    },
    grips: { L: 'edge', R: 'edge' },
    stature: GROWN,
    stands: true,
    flat: false,
  };
}

/** Bent forward, the arms on the knees, as people sit who have worked all day. */
function resting(seat: number, sole: number): Sitting {
  const trunk: Trunk = {
    pelvis: [0, seat + REST, 0],
    pelvisTurn: [0.3, 0.03, 0],
    chestTurn: [0.72, 0.05, 0.03],
    headTurn: [0.2, -0.08, 0],
    breath: 0,
  };
  const legs = {
    L: flat([0.21, sole, 0.4], [0.32, 1, 0.5], 0.3),
    R: flat([-0.2, sole, 0.35], [-0.32, 1, 0.5], -0.26),
  };
  const over = (side: Side, reach: number): ArmPose => {
    const sign = signOf(side);
    const thigh = thighFrame({ ...trunk, legs }, side);
    const elbow = v(-0.004 * sign, -0.315, 0.142).applyMatrix4(thigh);
    return armOver(trunk, side, elbow, v(-0.62 * sign, -0.22, 0.75 + reach), {
      fingers: [-0.5 * sign, -0.72, 0.5],
      back: [0.45 * sign, 0.4, 0.8],
    });
  };
  return {
    pose: { ...trunk, legs, arms: { L: over('L', 0.12), R: over('R', -0.1) } },
    grips: { L: 'rest', R: 'rest' },
    stature: GROWN,
    stands: true,
    flat: true,
  };
}

/** Turned to somebody on the right, with the weight on the hand between the two. */
function talking(seat: number, sole: number): Sitting {
  const trunk: Trunk = {
    pelvis: [0, seat + REST, 0],
    pelvisTurn: [-0.1, -0.2, 0.06],
    chestTurn: [0.02, -0.5, 0.15],
    headTurn: [0.05, -1.12, 0],
    breath: 0,
  };
  const legs = {
    L: flat([0.08, sole, 0.43], [0.05, 1, 0.5], 0.02),
    R: flat([-0.2, sole, 0.34], [-0.3, 1, 0.5], -0.42),
  };
  return {
    pose: {
      ...trunk,
      legs,
      arms: {
        L: onThigh({ ...trunk, legs }, 'L', 0.27),
        R: {
          wrist: [-0.3, seat + 0.05, -0.12],
          pole: [-0.5, 0, -0.9],
          fingers: [-0.75, -0.16, -0.55],
          back: [-0.1, 1, -0.12],
        },
      },
    },
    grips: { L: 'thigh', R: 'thigh' },
    stature: GROWN,
    stands: true,
    flat: true,
  };
}

/** A child of about five, whose feet do not reach the ground. */
function dangling(seatMeters: number): Sitting {
  const seat = seatMeters / FIVE.joints;
  const hip = seat + REST;
  const trunk: Trunk = {
    pelvis: [0, hip, 0],
    pelvisTurn: [-0.06, 0.04, 0],
    chestTurn: [0.14, 0.1, 0.03],
    headTurn: [-0.04, 0.5, 0],
    breath: 0,
  };
  const hold = (side: Side): ArmPose => {
    const sign = signOf(side);
    return {
      wrist: [sign * 0.285, seat + 0.085, 0.13],
      pole: [sign * 0.7, 0, -0.7],
      fingers: [sign * 0.05, -0.55, 0.8],
      back: [sign * 0.15, 0.85, 0.5],
    };
  };
  return {
    pose: {
      ...trunk,
      legs: {
        L: flat([0.13, hip - 0.36, 0.56], [0.05, 0.5, 1], 0.12, 0.05),
        R: flat([-0.12, hip - 0.41, 0.36], [-0.05, 0.5, 1], -0.1, -0.35),
      },
      arms: { L: hold('L'), R: hold('R') },
    },
    grips: { L: 'edge', R: 'edge' },
    stature: FIVE,
    stands: false,
    flat: false,
  };
}

export const SITTINGS = ['leaning', 'resting', 'talking', 'dangling'] as const;

export function sittingOf(kind: number, seat: number, sink: number): Sitting {
  const sole = SIZE.ankle - sink;
  const make = [leaning, resting, talking, dangling][Math.round(kind)] ?? leaning;
  return make(seat, sole);
}
