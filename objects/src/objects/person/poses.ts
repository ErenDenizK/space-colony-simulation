import { Vector3 } from 'three';
import { treadOf } from '../../body/walk.ts';
import {
  chestFrame,
  frameFrom,
  SIZE,
  thighFrame,
  type ArmPose,
  type LegPose,
  type Pose,
  type Triple,
} from './rig';
import { HOLD, SASH_SLOPE } from './suit';

export const POSES = ['stand', 'walk', 'work', 'sit'] as const;
export type PoseName = (typeof POSES)[number];
export type Grip = 'rest' | 'strap' | 'tool' | 'steady' | 'edge' | 'thigh';

export interface Stance {
  /** The pose at a moment in time. */
  at: (timeSeconds: number) => Pose;
  /** The moment whose pose is sculpted; everything else is bent from it. */
  sculptAt: Pose;
  grips: { L: Grip; R: Grip };
}

const triple = (v: Vector3): Triple => [v.x, v.y, v.z];

/** Where the wrist has to be so that a point of the hand's own space lies on a target. */
function wristFor(target: Vector3, point: Vector3, fingers: Vector3, back: Vector3): Triple {
  const turn = frameFrom(new Vector3(), fingers.clone().negate(), back);
  return triple(target.clone().sub(point.clone().applyMatrix4(turn)));
}

/** The left hand on the sash. It hangs from the chest, so it never slips on the cloth. */
function holdSash(pose: Omit<Pose, 'arms' | 'legs'>): ArmPose {
  const chest = chestFrame(pose);
  const fingers = new Vector3(-SASH_SLOPE.y, SASH_SLOPE.x, -0.06).transformDirection(chest);
  const back = new Vector3(0, 0, 1).transformDirection(chest);
  return {
    wrist: wristFor(
      HOLD.clone().applyMatrix4(chest),
      new Vector3(0, -0.078, -0.0235),
      fingers,
      back,
    ),
    pole: [0.95, -0.55, 0.1],
    fingers: triple(fingers),
    back: triple(back),
  };
}

/** The left hand on the thigh, a little inward, with the palm on the cloth. */
function restOnThigh(pose: Omit<Pose, 'arms'>): ArmPose {
  const thigh = thighFrame(pose, 'L');
  const top = new Vector3(-0.012, -0.29, 0.1).applyMatrix4(thigh);
  const fingers = new Vector3(-0.3, -1, -0.06).transformDirection(thigh);
  const back = new Vector3(-0.12, 0, 1).transformDirection(thigh);
  return {
    wrist: wristFor(top, new Vector3(0, -0.062, -0.021), fingers, back),
    pole: [0.9, -0.35, -0.5],
    fingers: triple(fingers),
    back: triple(back),
  };
}

const wave = (time: number, period: number, phase = 0): number =>
  Math.sin((time / period + phase) * Math.PI * 2);

/** Seconds after which work, sitting, and standing repeat: every sway below fits into it. */
export const ROUND_SECONDS = 18.4;
const round = (times: number): number => ROUND_SECONDS / times;

/** Breath in is quicker than breath out. */
const breathAt = (time: number, phase: number): number => {
  const w = wave(time, round(4), phase);
  return 0.012 * (w + 0.25 * wave(time, round(8), phase));
};

/** The middle of the driver's barrel where the left hand holds it, in the space of the right. */
export const DRIVER_REST: Triple = [0.079, -0.186, -0.038];

/** The height of the edge that the sitting figure expects. */
export const SEAT_METERS = 0.45;

const flat = (ankle: Triple, pole: Triple, yaw: number): LegPose => ({
  ankle,
  pole,
  yaw,
  pitch: 0,
});

const hanging = (x: number, z: number): ArmPose => ({
  wrist: [x, 0.83, z],
  pole: [x * 0.35, 0, -1],
  fingers: [-x * 0.25, -1, 0.16],
  back: [x, 0, 0.12],
});

/** An arm half on its way forward, so that the sleeve gives as little as possible in a swing. */
const bent = (sign: number): ArmPose => ({
  wrist: [sign * 0.3, 0.885, 0.13],
  pole: [sign * 0.35, 0, -1],
  fingers: [-sign * 0.1, -1, 0.42],
  back: [sign, 0, 0.25],
});

/** The same pose with the soles pressed into the ground. */
export function sunk(pose: Pose, sink: number): Pose {
  if (sink === 0) return pose;
  const lower = ([x, y, z]: Triple): Triple => [x, y - sink, z];
  const arm = (one: ArmPose): ArmPose => ({ ...one, wrist: lower(one.wrist) });
  const leg = (one: LegPose): LegPose => ({ ...one, ankle: lower(one.ankle) });
  return {
    ...pose,
    pelvis: lower(pose.pelvis),
    arms: { L: arm(pose.arms.L), R: arm(pose.arms.R) },
    legs: { L: leg(pose.legs.L), R: leg(pose.legs.R) },
  };
}

/**
 * One walk for everybody, for a recipe that does not know the world yet: a grown settler on Mars,
 * two steps in `PLAIN_SECONDS`. Take `motions` of the design instead where that is possible.
 */
const PLAIN_SECONDS = 1.18;
const plain = treadOf(
  {
    key: 3,
    female: false,
    ageYears: 34,
    bornHere: false,
    yearsHere: 8,
    health: 1,
    morale: 0.7,
    tired: 0.1,
    suitKilograms: 40,
  },
  { gravity: 3.7, airDensity: 0.015, windSpeed: 7, windHeading: 0, storm: 0, footing: 'soil' },
);
const plainWalk = (seconds: number): Pose => plain.at((seconds * plain.seconds) / PLAIN_SECONDS);
export const WALK_METERS_PER_SECOND = plain.meters / PLAIN_SECONDS;

/** `sink` is how deep the sole stands in the ground, and `walk` the steps of a walking figure. */
export function createStance(
  name: PoseName,
  sink: number,
  random: () => number,
  walk: (timeSeconds: number) => Pose = plainWalk,
): Stance {
  const phase = random();
  const nod = (random() - 0.5) * 0.1;
  const glance = (random() - 0.5) * 0.24;
  const ground = SIZE.ankle - sink;

  if (name === 'walk') {
    const at = (time: number): Pose => sunk(walk(time), sink);
    const rest = at(0);
    return {
      at,
      // Sculpted almost straight, so that the cloth has to give as little as possible, and with the
      // feet apart: thighs that touch would be cast as one piece, and tear a web when they part.
      sculptAt: {
        ...rest,
        pelvis: [0, 0.878 - sink, 0],
        pelvisTurn: [0, 0, 0],
        chestTurn: [0.04, 0, 0],
        headTurn: [0.02, 0, 0],
        breath: 0,
        legs: {
          L: flat([0.195, ground, -0.02], [0.1, 0, 1], 0.1),
          R: flat([-0.195, ground, -0.02], [-0.1, 0, 1], -0.1),
        },
        arms: { L: bent(1), R: bent(-1) },
      },
      grips: { L: 'rest', R: 'rest' },
    };
  }

  const swaying = (build: (sway: number, lean: number, time: number) => Pose): Stance['at'] => {
    return (time) => {
      const sway = 0.005 * wave(time, round(3), phase) + 0.002 * wave(time, round(5), phase);
      const lean = 0.004 * wave(time, round(2), phase + 0.3);
      return build(sway, lean, time);
    };
  };

  if (name === 'work') {
    const aim = new Vector3(0.16, 0.03, 1).normalize();
    // The left hand carries the barrel from below and closes around its far side.
    const steady = (tool: Triple): ArmPose => {
      const right = frameFrom(
        new Vector3(...tool),
        aim.clone().negate(),
        new Vector3(-1, 0.05, 0.16),
      );
      const barrel = new Vector3(...DRIVER_REST).applyMatrix4(right);
      const back = new Vector3(0.5, -0.85, 0);
      const fingers = back.clone().cross(aim).normalize();
      return {
        wrist: wristFor(barrel, new Vector3(0, -0.078, -0.0475), fingers, back),
        pole: [0.8, -0.8, 0],
        fingers: triple(fingers),
        back: triple(back),
      };
    };
    const at = swaying((sway, lean, time) => {
      const press = 0.004 * wave(time, round(9), phase);
      const tool: Triple = [-0.105 + sway, 1.2, 0.27 + press];
      return {
        pelvis: [-0.012 + sway, 0.868 - sink, -0.035 + lean],
        pelvisTurn: [0.05, 0.12, 0.02],
        chestTurn: [0.15, -0.1 + sway, -0.02],
        headTurn: [0.27 + nod * 0.4, -0.02 + glance * 0.2, 0.05],
        breath: breathAt(time, phase),
        legs: {
          L: flat([0.135, ground, 0.15], [0.22, 0, 1], 0.16),
          R: flat([-0.125, ground, -0.15], [-0.35, 0, 1], -0.38),
        },
        arms: {
          R: {
            wrist: tool,
            pole: [-0.75, -0.75, -0.2],
            fingers: triple(aim),
            back: [-1, 0.05, 0.16],
          },
          L: steady(tool),
        },
      };
    });
    return { at, sculptAt: at(0), grips: { L: 'steady', R: 'tool' } };
  }

  if (name === 'sit') {
    const seat = SEAT_METERS;
    const legs = {
      L: flat([0.15, ground, 0.5], [0.12, 1, 0.5], 0.2),
      R: flat([-0.13, ground, 0.31], [-0.2, 1, 0.5], -0.16),
    };
    const at = swaying((sway, lean, time) => {
      const trunk = {
        pelvis: [0, seat + 0.098, -0.05],
        pelvisTurn: [-0.12, 0.05, 0.02],
        chestTurn: [0.2 + lean * 2, 0.02 + sway, -0.05 + sway],
        headTurn: [0.06 + nod, 0.3 + glance, 0.03],
        breath: breathAt(time, phase),
      } satisfies Omit<Pose, 'arms' | 'legs'>;
      return {
        ...trunk,
        legs,
        arms: {
          // One hand lies on the thigh, the other holds the edge.
          L: restOnThigh({ ...trunk, legs }),
          R: {
            wrist: [-0.285, seat + 0.085, -0.01],
            pole: [-0.7, 0, -0.7],
            fingers: [-0.05, -0.55, 0.8],
            back: [-0.15, 0.85, 0.5],
          },
        },
      };
    });
    return { at, sculptAt: at(0), grips: { L: 'thigh', R: 'edge' } };
  }

  const at = swaying((sway, lean, time) => {
    const trunk = {
      // The weight stands over the right foot: that hip is high, and the shoulder above it is low.
      pelvis: [-0.058 + sway, 0.8855 - sink, -0.008 + lean],
      pelvisTurn: [0, 0.12, -0.122],
      chestTurn: [-0.02, -0.02 + sway * 2, 0.082 + sway],
      headTurn: [0.03 + nod, 0.2 + glance, -0.03],
      breath: breathAt(time, phase),
    } satisfies Omit<Pose, 'arms' | 'legs'>;
    return {
      ...trunk,
      legs: {
        R: flat([-0.092, ground, -0.03], [-0.16, 0, 1], -0.16),
        // The free leg only balances: its knee falls forward and its foot turns out.
        L: flat([0.112, ground, 0.075], [0.5, 0, 1], 0.62),
      },
      arms: { R: hanging(-0.335, 0.035), L: holdSash(trunk) },
    };
  });
  return { at, sculptAt: at(0), grips: { L: 'strap', R: 'rest' } };
}
