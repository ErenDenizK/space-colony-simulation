import type { Vector3 } from 'three';
import { v } from '../../../../buildings/power-kit/plain';

/** Everything stands a little behind the middle, so that the drill rods still lie inside. */
export const SHIFT_Z = 0.85;

/** Middle of the well, in the space of the design before the shift. */
export const WELL = v(-4.5, 0, -0.1);
/** Feet of the three legs of the drill mast, and the point where they meet. */
export const FEET: readonly [Vector3, Vector3, Vector3] = [
  v(-6.75, 0, 1.25),
  v(-2.45, 0, 1.25),
  v(-4.75, 0, -3.05),
];
export const CROWN = v(-4.62, 13.4, -0.25);
/** Half of the width of the crown, where the front legs end. */
export const CROWN_HALF = 0.3;

/** The crate with the turbine lies along x. */
export const CRATE = { x: 3.75, z: 0, length: 4.7, width: 2.3, height: 2.25, lift: 0.14 } as const;
/** The opening in its front wall, from the middle of the wall. */
export const OPENING = { x: -0.35, y: 0.1, width: 2.7, height: 1.2, radius: 0.3 } as const;

/** Where the hot pipe leaves the well, and where it enters the crate. */
export const HOT_FROM = v(WELL.x + 0.62, 1.42, WELL.z);
export const HOT_TO = v(CRATE.x - CRATE.length / 2, 1.5, 0);
/** Foot of the vent on the roof of the crate. */
export const VENT = v(CRATE.x + 1.62, CRATE.lift + CRATE.height, -0.35);
