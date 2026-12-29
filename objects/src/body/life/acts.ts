/**
 * What somebody at home does beyond what their figure holds in its hands. Any figure can do any of
 * these, so whoever drank tea in the evening is the same person, in the same clothes, at night.
 */

/** Something to lie on. Its origin is on the floor below its middle, and its foot end lies along +z. */
export interface Bed {
  /** Height of the mattress over the floor, with nobody on it. */
  topMeters: number;
  longMeters: number;
  wideMeters: number;
  /** Thickness of the pillow, and slope of the head end in radians. */
  pillowMeters: number;
  raised: number;
}

/** The light folding bed of `src/objects/cot`. One can sit on its edge as on a stool. */
export const COT: Bed = {
  topMeters: 0.46,
  longMeters: 1.98,
  wideMeters: 0.8,
  pillowMeters: 0.1,
  raised: 0,
};

/** The numbers below are places in the list of those who are in the room. */
export type HomeAct =
  | { kind: 'asleep'; bed: Bed }
  /** Awake or not, but too ill to get up. `sickness` goes from 0 to 1, as `1 - health` does. */
  | { kind: 'ill'; bed: Bed; sickness: number }
  /** On a stool beside the bed of somebody. */
  | { kind: 'beside'; whom: number }
  /** At one table with somebody to whom they do not speak. */
  | { kind: 'apart'; from: number }
  /** A child asleep against somebody who sits next to it. */
  | { kind: 'nestled'; against: number }
  /** A child on the floor, busy with what it holds. */
  | { kind: 'playing' };

export type ActKind = HomeAct['kind'];

/** What is done in bed. */
export type AbedAct = Extract<HomeAct, { bed: Bed }>;

export const liesDown = (act: HomeAct | undefined): act is AbedAct =>
  act?.kind === 'asleep' || act?.kind === 'ill';
