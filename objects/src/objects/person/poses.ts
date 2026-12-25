import { Vector3 } from 'three';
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
    pole: [0.95, -0.55, -0.25],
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

/** Breath in is quicker than breath out. */
const breathAt = (time: number, phase: number): number => {
  const w = wave(time, 4.6, phase);
  return 0.012 * (w + 0.25 * wave(time, 2.3, phase));
};

/** The middle of the driver's barrel where the left hand holds it, in the space of the right. */
export const DRIVER_REST: Triple = [0.079, -0.186, -0.038];

/** The height of the edge that the sitting figure expects. */
export const SEAT_METERS = 0.45;

/** How fast the walking figure has to be moved so that its feet do not slip. */
export const WALK_METERS_PER_SECOND = 1.05;
const STEP_SECONDS = 1.18;
const STANCE_SHARE = 0.62;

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

/** `sink` is how deep the sole stands in the ground. */
export function createStance(name: PoseName, sink: number, random: () => number): Stance {
  const phase = random();
  const nod = (random() - 0.5) * 0.1;
  const glance = (random() - 0.5) * 0.24;
  const ground = SIZE.ankle - sink;

  if (name === 'walk') {
    const reach = WALK_METERS_PER_SECOND * STEP_SECONDS * STANCE_SHARE;
    const legAt = (share: number, sign: number): LegPose => {
      const s = share - Math.floor(share);
      const x = sign * 0.082;
      const pole: Triple = [sign * 0.1, 0, 1];
      if (s < STANCE_SHARE) {
        const t = s / STANCE_SHARE;
        const z = reach * (0.5 - t);
        // Heel first, flat in the middle, and off over the toe.
        const heel = Math.max(0, 1 - t / 0.16);
        const toe = Math.max(0, (t - 0.66) / 0.34) ** 1.5;
        return {
          ankle: [x, ground + heel * 0.018 + toe * 0.085, z + toe * 0.045],
          pole,
          yaw: sign * 0.1,
          pitch: heel * 0.3 - toe * 0.62,
        };
      }
      const t = (s - STANCE_SHARE) / (1 - STANCE_SHARE);
      const ease = t * t * (3 - 2 * t);
      const lift = Math.sin(Math.PI * t);
      return {
        ankle: [
          x - sign * 0.012 * lift,
          ground + (1 - t) ** 2 * 0.085 + t * t * 0.018 + lift * 0.075,
          -reach / 2 + 0.045 * (1 - ease) + reach * ease,
        ],
        pole,
        yaw: sign * 0.1,
        pitch: -0.62 * (1 - t) ** 1.6 + 0.3 * t ** 2,
      };
    };
    const armAt = (swing: number, sign: number): ArmPose => {
      const forward = Math.max(0, swing);
      return {
        wrist: [sign * (0.288 - 0.04 * forward), 0.86 + 0.05 * forward, 0.07 + swing * 0.21],
        pole: [sign * 0.35, 0, -1],
        fingers: [-sign * 0.1, -1, 0.3 + swing * 0.45],
        back: [sign, 0, 0.25],
      };
    };
    const at = (time: number): Pose => {
      const share = time / STEP_SECONDS + phase;
      const turn = Math.cos(share * Math.PI * 2);
      const bob = Math.cos(share * Math.PI * 4);
      const over = Math.sin((share + 0.02) * Math.PI * 2);
      return {
        pelvis: [over * 0.022, 0.884 - sink - bob * 0.014, 0],
        pelvisTurn: [0.03, turn * -0.1, over * -0.035],
        chestTurn: [0.085, turn * 0.09, over * 0.02],
        headTurn: [0.03 + nod * 0.5, turn * 0.02, 0],
        breath: breathAt(time, phase) * 1.4,
        legs: { L: legAt(share, 1), R: legAt(share + 0.5, -1) },
        arms: { L: armAt(-turn, 1), R: armAt(turn, -1) },
      };
    };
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
        arms: { L: armAt(0.15, 1), R: armAt(0.15, -1) },
      },
      grips: { L: 'rest', R: 'rest' },
    };
  }

  const swaying = (build: (sway: number, lean: number, time: number) => Pose): Stance['at'] => {
    return (time) => {
      const sway = 0.005 * wave(time, 7.1, phase) + 0.002 * wave(time, 3.3, phase);
      const lean = 0.004 * wave(time, 9.3, phase + 0.3);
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
      const press = 0.004 * wave(time, 2.1, phase);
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
