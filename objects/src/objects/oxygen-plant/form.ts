import { Vector3 } from 'three';
import { v } from '../../../../buildings/power-kit/plain';

/** Three balls of cloth hold what was won. How full each is can be seen from afar. */
export const BALLS = { xs: [-4.85, 0, 4.85], z: -2.65, radius: 2.12, low: 1.3 } as const;

/** The long crate in which water is split. Its front is one window. */
export const CELLS = {
  x: -2.85,
  z: 2.65,
  length: 5.7,
  width: 2.7,
  height: 2.6,
  lift: 0.2,
} as const;
export const FRONT = CELLS.z + CELLS.width / 2;
export const WINDOW = { x: -2.95, y: 1.56, width: 4.5, height: 1.72, radius: 0.36 } as const;

export const DOOR = {
  x: 1.35,
  front: 4.55,
  depth: 3.3,
  width: 2.5,
  bottom: 0.18,
  top: 2.95,
} as const;

/**
 * What is left of the water leaves here, far above everybody. It stands at the rear corner, because
 * the whole left end swings open and what lies behind it is drawn out toward the left.
 */
export const VENT = { x: -5.45, z: 1.12, height: 6.6 } as const;

export const alongCrate = (x: number, y: number, z: number): Vector3 =>
  v(CELLS.x + x, CELLS.lift + CELLS.height / 2 + y, CELLS.z + z);
