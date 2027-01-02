import { v } from '../../../../buildings/power-kit/plain';

/** Height of the axis of the rotor above the ground, in meters. The rotor reaches 14 m further. */
export const HUB_HEIGHT = 25.8;
/** The hub stands this far in front of the mast, so that a bent blade never touches it. */
export const HUB = v(0, HUB_HEIGHT, 2.35);
/** The pin on which the mast was raised. It runs along z, so the mast came up from the left. */
export const PIN = v(0, 0.92, 0);
/** Top of the mast, below the ring on which the head turns with the wind. */
export const MAST_TOP = 24.55;
/** Here the guys take hold: as high as they can, and still below the sweep of the rotor. */
export const GUYS_AT = 14.4;
export const LOW_GUYS_AT = 8.1;
/** Where the guys meet the ground, from the foot of the mast. */
export const ANCHOR_METERS = 11.4;

/** Lengths that slid into each other for the journey. Each is thinner than the one below. */
export const LENGTHS = [
  { from: 0.9, to: 7.1, width: 0.76 },
  { from: 7.1, to: 13.2, width: 0.65 },
  { from: 13.2, to: 19, width: 0.54 },
  { from: 19, to: MAST_TOP, width: 0.43 },
] as const;

export const widthAt = (y: number): number =>
  (LENGTHS.find(({ to }) => y <= to) ?? LENGTHS[3]).width;

/** The crate that everything came in. Full of batteries, it now holds the main guy. */
export const CRATE = { x: 11.7, z: 0.5, width: 1.9, height: 1.55, depth: 6.6, lift: 0.12 } as const;

/** Top of the blocks that the guys pull at. */
export const ANCHOR_TOP = 0.14;
/** How far the blocks below the crate reach out beside it, where its bags lie. */
export const BAG_LEDGE = 0.53;
