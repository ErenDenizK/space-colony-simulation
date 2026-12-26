import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import {
  frameFrom,
  type Side,
  SIDES,
  signOf,
  type Triple,
} from '../../objects/src/objects/person/rig';
import type { Build } from '../../src/view/objects/people.ts';

/**
 * Sizes in meters. The figure looks along +z, so its own left is +x. Everything hangs from the
 * middle between the hips, as in the skeleton of the suit, but each kind of person has sizes of
 * their own, because a child is not a small adult.
 */
export interface Body {
  hipHalf: number;
  /** From the hips to the waist, and from the waist to the shoulders and to the neck. */
  waistUp: number;
  shoulderUp: number;
  neckUp: number;
  shoulderHalf: number;
  thigh: number;
  shin: number;
  /** Height of the ankle over the floor, with a soft sole below it. */
  ankle: number;
  upperArm: number;
  foreArm: number;
  /** Size of head, hands, and limbs, next to those of a woman. */
  head: number;
  hand: number;
  limb: number;
  /** Half the width and half the depth of the body below the clothes. */
  chest: readonly [number, number];
  waist: readonly [number, number];
  hips: readonly [number, number];
  /** How far the belly stands forward, in meters. Small children have not got the muscles to hold it in. */
  belly?: number;
  /** 1 for a small child, 0 for an adult: how round the face is. */
  young: number;
  /** 0 is 25 years, 1 is 75. */
  old: number;
  /** 0 is a narrow face with a fine jaw, 1 a broad one. */
  jaw: number;
}

const WOMAN: Body = {
  hipHalf: 0.083,
  waistUp: 0.115,
  shoulderUp: 0.333,
  neckUp: 0.4,
  shoulderHalf: 0.145,
  thigh: 0.4,
  shin: 0.4,
  ankle: 0.07,
  upperArm: 0.262,
  foreArm: 0.235,
  head: 1.14,
  hand: 0.96,
  limb: 1,
  chest: [0.143, 0.102],
  waist: [0.13, 0.096],
  hips: [0.155, 0.112],
  young: 0,
  old: 0.15,
  jaw: 0.2,
};

const MAN: Body = {
  ...WOMAN,
  hipHalf: 0.086,
  waistUp: 0.12,
  shoulderUp: 0.354,
  neckUp: 0.424,
  shoulderHalf: 0.166,
  thigh: 0.425,
  shin: 0.42,
  ankle: 0.075,
  upperArm: 0.282,
  foreArm: 0.252,
  head: 1.17,
  hand: 1.03,
  limb: 1.1,
  chest: [0.162, 0.112],
  waist: [0.15, 0.108],
  hips: [0.158, 0.114],
  old: 0.3,
  jaw: 0.8,
};

export const BODIES: Record<Build, Body> = {
  woman: WOMAN,
  man: MAN,
  'old woman': {
    ...WOMAN,
    waistUp: 0.108,
    shoulderUp: 0.314,
    neckUp: 0.372,
    shoulderHalf: 0.139,
    thigh: 0.385,
    shin: 0.38,
    chest: [0.145, 0.108],
    waist: [0.145, 0.112],
    hips: [0.162, 0.122],
    old: 1,
    jaw: 0.3,
  },
  'old man': {
    ...MAN,
    waistUp: 0.112,
    shoulderUp: 0.335,
    neckUp: 0.396,
    shoulderHalf: 0.156,
    thigh: 0.408,
    shin: 0.4,
    limb: 1.02,
    waist: [0.156, 0.124],
    old: 1,
    jaw: 0.75,
  },
  // About ten years old.
  child: {
    hipHalf: 0.067,
    waistUp: 0.092,
    shoulderUp: 0.268,
    neckUp: 0.318,
    shoulderHalf: 0.111,
    thigh: 0.322,
    shin: 0.32,
    ankle: 0.06,
    upperArm: 0.212,
    foreArm: 0.19,
    head: 1.04,
    hand: 0.77,
    limb: 0.8,
    chest: [0.115, 0.085],
    waist: [0.108, 0.083],
    hips: [0.118, 0.09],
    young: 0.6,
    old: 0,
    jaw: 0.25,
  },
  // About five years old: 1.13 m, and 5.7 heads high. Legs and arms are short, the shoulders
  // narrow, the neck hardly shows, and the belly is the widest part of the trunk.
  'small child': {
    hipHalf: 0.053,
    waistUp: 0.088,
    shoulderUp: 0.248,
    neckUp: 0.288,
    shoulderHalf: 0.083,
    thigh: 0.25,
    shin: 0.24,
    ankle: 0.05,
    upperArm: 0.162,
    foreArm: 0.14,
    head: 0.95,
    hand: 0.67,
    limb: 0.72,
    chest: [0.092, 0.077],
    waist: [0.101, 0.089],
    hips: [0.1, 0.084],
    belly: 0.016,
    young: 1,
    old: 0,
    jaw: 0.1,
  },
};

/** 1 for the short, full hands and feet of a small child, and 0 for everybody else. */
export const fullOf = ({ young }: Body): number => (young > 0.9 ? 1 : 0);

export interface ArmPose {
  /** Wrist in the space of the figure. */
  wrist: Triple;
  /** Where the elbow points. */
  pole: Triple;
  /** Direction of the outstretched fingers, and of the back of the hand. */
  fingers: Triple;
  back: Triple;
}

export interface LegPose {
  ankle: Triple;
  /** Where the knee points. */
  pole: Triple;
  /** Turn of the foot around the vertical, and lift of the toe, in radians. */
  yaw: number;
  pitch: number;
}

export interface Trunk {
  pelvis: Triple;
  /** Angles in the order pitch (x), turn (y), lean (z), all in the space of the figure. */
  pelvisTurn: Triple;
  chestTurn: Triple;
  headTurn: Triple;
  /** How far the shoulders are drawn up, in meters. */
  shrug?: number;
}

export interface Pose extends Trunk {
  arms: Record<Side, ArmPose>;
  legs: Record<Side, LegPose>;
}

type Limb = readonly [Vector3, Vector3, Vector3];

export interface Frames {
  pelvis: Matrix4;
  chest: Matrix4;
  /** Turns around the place where the skull sits on the neck, and carries the size of the head. */
  head: Matrix4;
  hand: Record<Side, Matrix4>;
  foot: Record<Side, Matrix4>;
  /** Shoulder, elbow, and wrist. */
  arm: Record<Side, Limb>;
  /** Hip, knee, and ankle. */
  leg: Record<Side, Limb>;
}

const ONE = new Vector3(1, 1, 1);
export const vector = (value: Triple): Vector3 => new Vector3(...value);
const turnOf = ([x, y, z]: Triple): Quaternion =>
  new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ'));

/** Pelvis and chest alone, for hands that are placed before the arms are known. */
export function trunkFrames(body: Body, trunk: Trunk): Pick<Frames, 'pelvis' | 'chest'> {
  const pelvis = new Matrix4().compose(vector(trunk.pelvis), turnOf(trunk.pelvisTurn), ONE);
  const waist = new Vector3(0, body.waistUp, 0).applyMatrix4(pelvis);
  return { pelvis, chest: new Matrix4().compose(waist, turnOf(trunk.chestTurn), ONE) };
}

/** The middle joint of a limb of two parts that has to reach `end`. */
function bend(start: Vector3, end: Vector3, upper: number, lower: number, pole: Vector3): Vector3 {
  const reach = end.clone().sub(start);
  const distance = Math.min(reach.length(), (upper + lower) * 0.9995);
  const along = reach.normalize();
  const share = (distance * distance + upper * upper - lower * lower) / (2 * distance);
  const out = pole.clone().addScaledVector(along, -pole.dot(along)).normalize();
  return start
    .clone()
    .addScaledVector(along, share)
    .addScaledVector(out, Math.sqrt(Math.max(0, upper * upper - share * share)));
}

/** Ends a limb where it can reach, which is short of a target that is too far away. */
function limb(start: Vector3, end: Vector3, upper: number, lower: number, pole: Vector3): Limb {
  const middle = bend(start, end, upper, lower, pole);
  const tip = end.clone().sub(middle).normalize().multiplyScalar(lower).add(middle);
  return [start, middle, tip];
}

const both = <T>(make: (side: Side) => T): Record<Side, T> => ({ L: make('L'), R: make('R') });

export function solve(body: Body, pose: Pose): Frames {
  const { pelvis, chest } = trunkFrames(body, pose);
  const nape = new Vector3(0, body.neckUp + 0.052 * body.head, 0.012).applyMatrix4(chest);
  const head = new Matrix4().compose(
    nape,
    turnOf(pose.headTurn),
    new Vector3().setScalar(body.head),
  );
  const arm = both((side) =>
    limb(
      new Vector3(
        signOf(side) * body.shoulderHalf,
        body.shoulderUp + (pose.shrug ?? 0),
        -0.006,
      ).applyMatrix4(chest),
      vector(pose.arms[side].wrist),
      body.upperArm,
      body.foreArm,
      vector(pose.arms[side].pole),
    ),
  );
  const leg = both((side) =>
    limb(
      new Vector3(signOf(side) * body.hipHalf, 0, 0).applyMatrix4(pelvis),
      vector(pose.legs[side].ankle),
      body.thigh,
      body.shin,
      vector(pose.legs[side].pole),
    ),
  );
  return {
    pelvis,
    chest,
    head,
    arm,
    leg,
    hand: both((side) => {
      const { fingers, back } = pose.arms[side];
      const frame = frameFrom(arm[side][2], vector(fingers).negate(), vector(back));
      return frame.scale(new Vector3().setScalar(body.hand));
    }),
    foot: both((side) => {
      const { yaw, pitch } = pose.legs[side];
      return new Matrix4().compose(
        leg[side][2],
        new Quaternion().setFromEuler(new Euler(-pitch, yaw, 0, 'YXZ')),
        ONE,
      );
    }),
  };
}

export { SIDES, signOf, type Side, type Triple };
