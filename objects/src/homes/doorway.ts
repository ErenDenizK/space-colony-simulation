import type { Point } from './description';

/**
 * How people walk through the door of a home: straight in, from the ground, over the last of its
 * steps, across the floor before the leaf, and into the lock. It has the shape of `Doorway` in
 * `src/view/objects/manifest.ts`. A design gives it from the numbers that it builds with. Nothing is
 * felt out on the finished mesh, because reeds, rails, and curtains stand in the way of every ray.
 */
export interface HomeDoorway {
  /** The motion that opens it. */
  motion: 'door';
  /** Middle of the threshold, on the floor in front of the leaf. */
  at: Point;
  /** Direction in which the closed leaf looks, as an angle around y. */
  heading: number;
  /** From the threshold out to where the floor ends, and to where the ground begins, in meters. */
  floorMeters: number;
  outMeters: number;
  /** From the threshold in to where nobody outside sees them once the door is closed. */
  inMeters: number;
  /** How much higher the floor of the lock is than the one in front, where one steps over a sill. */
  sillMeters?: number;
}

/** From the middle of a body to its back, and to its shoulder on the side of a leaf. */
const BODY = { back: 0.22, side: 0.2 } as const;

/**
 * How far from a hinged leaf somebody has to stand so that it passes them. The path is in the middle
 * of the opening, and the edge of the leaf turns around one side of it.
 */
export const clearOfLeaf = (widthMeters: number): number =>
  Math.sqrt((widthMeters + BODY.side) ** 2 - (widthMeters / 2) ** 2);

/** How far in one can go before the back of a lock of this depth is in the way. */
export const intoLock = (depthMeters: number, wantedMeters = 1.2): number =>
  Math.min(wantedMeters, depthMeters - BODY.back);

/** The same doorway in a home with its sides changed. */
export const mirrorDoorway = ({ at: [x, y, z], heading, ...rest }: HomeDoorway): HomeDoorway => ({
  ...rest,
  at: [-x, y, z],
  heading: -heading,
});
