/** Sizes and angles that describe a body at one moment, shared by the motion and by the figure. */

export type Triple = readonly [number, number, number];
export type Side = 'L' | 'R';

/** Bone lengths in meters. They add up to 1.75 m from sole to the top of the hood. */
export const SIZE = {
  hipHalf: 0.088,
  waistUp: 0.115,
  shoulderHalf: 0.194,
  shoulderUp: 0.304,
  neckUp: 0.405,
  /** The head nods around this point above the collar. */
  napeUp: 0.08,
  thigh: 0.415,
  shin: 0.4,
  ankle: 0.09,
  upperArm: 0.275,
  foreArm: 0.25,
  /** The boot rolls over these lines on the ground, seen from the ankle: heel edge, ball, tip. */
  heel: -0.088,
  ball: 0.106,
  toe: 0.185,
} as const;

export interface ArmPose {
  /** Wrist in figure space. */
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
  /** How far the toes are bent up against the foot, in radians. */
  toe?: number;
}

export interface Pose {
  pelvis: Triple;
  /** Euler angles in the order pitch (x), turn (y), lean (z), all in figure space. */
  pelvisTurn: Triple;
  chestTurn: Triple;
  headTurn: Triple;
  /** Share by which the chest widens with a breath. */
  breath: number;
  /** Meters by which the spine is pressed together, and by which the pack has sunk in its straps. */
  sag?: number;
  packSag?: number;
  /** Meters by which the shoulders are drawn up, or hang when this is negative. */
  shrug?: number;
  /** Fingers of each hand: 0 is loose, 1 a fist, -1 stretched out. */
  curl?: Record<Side, number>;
  /** Where each piece of the loose ribbon on the pack points, from the pack outward. */
  ribbon?: readonly Triple[];
  arms: Record<Side, ArmPose>;
  legs: Record<Side, LegPose>;
}

export const clamp = (value: number, low: number, high: number): number =>
  value < low ? low : value > high ? high : value;
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** From 0 to 1 between two values, with no speed at either end. */
export const ease = (from: number, to: number, value: number): number => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** From one mark to the next without a corner. */
export const glide = (t: number): number => (1 - Math.cos(Math.PI * t)) / 2;

/** A number from 0 to 1 that belongs to a person and a place in their life. Always the same. */
export function lot(key: number, place: number): number {
  let h = Math.imul(key ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(place + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4_294_967_296;
}
/** The same from -1 to 1. */
export const chance = (key: number, place: number): number => lot(key, place) * 2 - 1;

/** A curve from `a` to `b` that begins and ends with the given slopes. */
export function hermite(a: number, slopeA: number, b: number, slopeB: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    a * (2 * t3 - 3 * t2 + 1) +
    slopeA * (t3 - 2 * t2 + t) +
    b * (3 * t2 - 2 * t3) +
    slopeB * (t3 - t2)
  );
}

/** Where a loaded ankle in a boot stops to bend, about 34 degrees. An estimate. */
export const DEEPEST = 0.6;
/** How far a boot lets the toes point away from the shin, about 32 degrees. A bare foot does 50. */
export const POINTED = -0.56;

/** The knee, found the same way as in the skeleton of the figure. */
export function kneeOf(hip: Triple, ankle: Triple, pole: Triple): Triple {
  const [x, y, z] = [ankle[0] - hip[0], ankle[1] - hip[1], ankle[2] - hip[2]];
  const size = Math.hypot(x, y, z);
  const [ux, uy, uz] = [x / size, y / size, z / size];
  const { thigh, shin } = SIZE;
  const distance = Math.min(size, (thigh + shin) * 0.9995);
  const share = (distance * distance + thigh * thigh - shin * shin) / (2 * distance);
  const along = pole[0] * ux + pole[1] * uy + pole[2] * uz;
  const [px, py, pz] = [pole[0] - along * ux, pole[1] - along * uy, pole[2] - along * uz];
  const out = Math.sqrt(Math.max(0, thigh * thigh - share * share)) / Math.hypot(px, py, pz);
  return [
    hip[0] + ux * share + px * out,
    hip[1] + uy * share + py * out,
    hip[2] + uz * share + pz * out,
  ];
}

/** A turn as its three rows. */
export type Matrix = readonly number[];
/** Turn around y, then tilt around x, then lean around z, for angles in the order x, y, z. */
export function turnMatrix([x, y, z]: Triple): Matrix {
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
/** A place given in the space of a bone. */
export const moved = (origin: Triple, m: Matrix, x: number, y: number, z: number): Triple => [
  origin[0] + m[0]! * x + m[1]! * y + m[2]! * z,
  origin[1] + m[3]! * x + m[4]! * y + m[5]! * z,
  origin[2] + m[6]! * x + m[7]! * y + m[8]! * z,
];
