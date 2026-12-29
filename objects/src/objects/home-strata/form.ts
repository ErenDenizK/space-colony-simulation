import { type BufferGeometry, Color, Vector3 } from 'three';
import type { ParameterValues } from '../../contract';
import { blend, shade } from '../../kit/palette';
import { createBornForm } from './form-born';
import { createLandedForm, type Front } from './form-landed';
import type { Hole } from './openings';
import type { Wall } from './wall';

export type WeightName = 'light' | 'usual' | 'heavy';

/** What the house is, in words, taken from the numbers of its parameters. */
export interface Case {
  isBorn: boolean;
  isIce: boolean;
  isFrigid: boolean;
  weight: WeightName;
  isHome: boolean;
  /**
   * Which of two plans a household chose. For the born, one long arc with its tail to the right, or
   * two arcs around one court with the tail to the left. For the landed, a gable with the door in its
   * middle, or a low front below one slope, with an open shed at its end.
   */
  plan: 0 | 1;
}

export function caseOf(values: ParameterValues, plan: Case['plan']): Case {
  const { hands = 0, matter = 0, weight = 1, frigid = 0, lit = 1 } = values;
  const isBorn = hands >= 0.5;
  // Settlers ram soil only where all of it is dry, so they never build this house on frozen ground.
  const isIce = isBorn && matter >= 0.5;
  return {
    isBorn,
    isIce,
    isFrigid: isBorn && (frigid >= 0.5 || isIce),
    weight: weight < 0.5 ? 'light' : weight > 1.5 ? 'heavy' : 'usual',
    isHome: lit > 0,
    plan,
  };
}

/** Takes a plan from the seed. The number of steps is one that gives seeds close together both plans. */
export const planFrom = (random: () => number): Case['plan'] =>
  Math.floor(random() * 208) % 2 === 0 ? 0 : 1;

/** Every measure that the parts share. Heights count from the ground, in meters. */
export interface Form {
  about: Case;
  wall: Wall;
  /** Height of the floor of the rooms. */
  floor: number;
  ceiling: number;
  /** The large window, the first of the holes, and how far its glass lies behind the face. */
  window: Hole;
  glassDepth: number;
  small: Hole[];
  /** The openings as the wall is cut for them, the large window first, without the door. */
  mouths: Hole[];
  door: Hole;
  /** Height of the doorsill, and the outline of the leaf behind the deep porch. */
  sill: number;
  leaf: Hole;
  porchDepth: number;
  /** Low arches at the foot of the wall, through which cold air passes below the floor. */
  vents: Hole[];
  /** Middle of the glass. */
  glass: Vector3;
  /** Pieces of ice besides the wall, which say in `uv` how much light they let through. */
  glowing: BufferGeometry[];
}

/** A house of the born also has a wall that holds the land back behind it, with a niche for a lamp. */
export interface BornForm extends Form {
  /** Both ends of the front, where the wall turns around itself. */
  ends: { left: number; right: number };
  back: Wall;
  backEnds: { left: number; right: number };
  niche: Hole;
}

export interface LandedForm extends Form {
  front: Front;
}

export const createForm = (about: Case): BornForm | LandedForm =>
  about.isBorn ? createBornForm(about) : createLandedForm(about);

/** Picks the measure for the weight of a world. */
export const byWeight =
  (weight: WeightName) =>
  <T>(light: T, usual: T, heavy: T): T =>
    ({ light, usual, heavy })[weight];

/** Middle of a pane that lies this far behind the face of the wall. */
export function glassOf(wall: Wall, window: Hole, depth: number): Vector3 {
  return wall.atHeight(window.s, window.y).addScaledVector(wall.station(window.s).out, -depth);
}

/** Loam, for the tool of the page, which does not know a planet when it builds. */
const LOAM = new Color(0x9a6a48);
const isUnknown = ({ r, g, b }: Color): boolean => Math.min(r, g, b) > 0.95;

export interface Colors {
  /** Tones of the lifts, dark to pale. */
  strata: readonly Color[];
  ice: readonly Color[];
  /** Fired clay of the same ground. */
  clay: Color;
  /** Soil that hands and feet have polished. */
  worn: Color;
  /** Limewash and plaster of the rooms. */
  plaster: Color;
}

export function colorsOf(dust: Color, isIce: boolean): Colors {
  const soil = isUnknown(dust) || isIce ? LOAM.clone() : dust.clone();
  const pale = new Color(0.78, 0.68, 0.54);
  const deep = shade(soil, 0.42).lerp(new Color(0.2, 0.07, 0.03), 0.25);
  const rust = blend(soil, new Color(0.36, 0.13, 0.06), 0.5);
  return {
    strata: [
      blend(soil, deep, 0.72),
      rust,
      shade(soil, 0.72),
      shade(blend(soil, pale, 0.1), 0.88),
      blend(soil, pale, 0.42),
    ],
    ice: [
      new Color(0x86b3c4),
      new Color(0x90bccb),
      new Color(0x9ac4d1),
      new Color(0xb9d8df),
      new Color(0x78a9be),
    ],
    clay: isIce ? new Color(0xb9826a) : blend(rust, new Color(0.5, 0.2, 0.1), 0.45),
    worn: blend(soil, pale, 0.4),
    plaster: blend(new Color(0xe6d5b4), soil, isIce ? 0.05 : 0.14),
  };
}
