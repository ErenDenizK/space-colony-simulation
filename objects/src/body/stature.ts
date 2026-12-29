/**
 * How a body is built at an age, and which figure outside shows it.
 *
 * A child is not a small adult: its skull is nearly full grown while arms and legs are not. In a suit
 * that is told by two sizes. The joints of all figures keep the proportions of `SIZE`, so every pose,
 * step, and act that somebody plans for the grown figure fits a child as well. Around those joints,
 * helmet, gloves, and pack have sizes of their own, and the cloth is thicker.
 *
 * Sources: growth charts of the WHO and the CDC for height, and Bogin 1999 (Patterns of Human Growth)
 * for the share of head and legs in it. The rest is our own estimate, tuned by eye.
 */
import { clamp, ease, lerp, lot, type Triple } from './skeleton.ts';
import type { BodySelf } from './traits.ts';

/** Meters of the grown figure from the sole to the top of the hood, and what the helmet has of it. */
const GROWN_METERS = 1.75;
const HELMET_METERS = 0.325;

/** The build of one figure. Sizes are compared with the same part of the grown one. */
export interface Stature {
  /** Version of the figure, as a place in `STATURES`. */
  version: number;
  /** Height of the figure as it was sculpted, in a suit. */
  meters: number;
  /** 0 is grown, 1 a child of about five. */
  young: number;
  /** All distances between joints. Lengths of a pose times this are meters of the figure. */
  joints: number;
  helmet: number;
  hands: number;
  /** Width, height, and depth of the pack. */
  pack: Triple;
}

function build(version: number, meters: number, helmet: number, hands: number): Stature {
  // What the helmet leaves of the height belongs to trunk and legs.
  const joints = (meters - HELMET_METERS * helmet) / (GROWN_METERS - HELMET_METERS);
  const young = clamp((1 - joints) / 0.429, 0, 1);
  const pack = (five: number): number => lerp(1, five, young);
  return { version, meters, young, joints, helmet, hands, pack: [pack(0.7), pack(0.6), pack(0.7)] };
}

export const GROWN = build(0, GROWN_METERS, 1, 1);
/** Girth of the head at five years: 51 cm, against 57. Length of the hand: 12.5 cm, against 18.5. */
export const FIVE = build(1, 1.1, 0.88, 0.72);
/** About ten years old. */
export const TEN = build(2, 1.38, 0.94, 0.84);
/** The figures of the walker, in the order of their versions. New ones go to the end. */
export const STATURES: readonly Stature[] = [GROWN, FIVE, TEN];

export function statureAt(ageYears: number): Stature {
  if (ageYears < 7.5) return FIVE;
  return ageYears < 14 ? TEN : GROWN;
}

/**
 * Children who grow up under little weight become a little longer and thinner. Nobody has seen it: an
 * astronaut's spine gets about 3 percent longer within weeks, and bones that carry little grow thin.
 * Our estimate stays below that, and it is 0 for whoever grew up on Earth or under more weight.
 */
const LONGER = 0.035;
const THINNER = 0.06;
const EARTH = 9.81;
const lightlyGrown = ({ bornHere, ageYears }: BodySelf, gravity: number): number =>
  bornHere ? clamp(1 - gravity / EARTH, 0, 1) * ease(0, 5, ageYears) : 0;

/** Girth of trunk and limbs, compared with somebody who grew up on Earth. */
export const girthOf = (self: BodySelf, gravity: number): number =>
  1 - THINNER * lightlyGrown(self, gravity);

/** Height at an age, as a share of the height that somebody grows to. Rounded curve of both sexes. */
export const growthAt = (ageYears: number): number =>
  0.42 + 0.58 * clamp((ageYears + 0.6) / 17.5, 0, 1) ** 0.82;

/** Height of a person compared with 1.75 m. */
export function heightOf(self: BodySelf, gravity = EARTH): number {
  const { key, female, ageYears } = self;
  const grown = (female ? 0.945 : 1.005) * (0.965 + 0.07 * lot(key, 1));
  const shrunk = 1 - 0.025 * ease(60, 90, ageYears);
  return grown * growthAt(ageYears) * shrunk * (1 + LONGER * lightlyGrown(self, gravity));
}

/** What a picture needs to show somebody outside. */
export interface Outline {
  stature: Stature;
  /** Size of the copy: 1 is the figure as it was sculpted. */
  size: number;
  /** Meters for each unit of a pose, for whoever moves the feet. `Tread.scale` is the same number. */
  scale: number;
  girth: number;
}

export function outlineOf(self: BodySelf, gravity: number): Outline {
  const stature = statureAt(self.ageYears);
  const size = (heightOf(self, gravity) * GROWN_METERS) / stature.meters;
  return { stature, size, scale: size * stature.joints, girth: girthOf(self, gravity) };
}

/**
 * The same for a figure in a crowd of which only the height is known, compared with 1.75 m. It grows
 * from one figure into the next at the heights of the ages at which `statureAt` changes.
 */
export function outlineFor(height: number): Pick<Outline, 'stature' | 'size' | 'scale'> {
  const stature = height < growthAt(7.5) ? FIVE : height < growthAt(14) ? TEN : GROWN;
  const size = (height * GROWN_METERS) / stature.meters;
  return { stature, size, scale: size * stature.joints };
}
