import { Vector3 } from 'three';

/** Where the crate stands, and where its door is. Its walls and its lock are built from these. */
export const CRATE = { left: 3.2, right: 5.78, back: -1.98, front: 1.98, bottom: 0.18, top: 3.1 };
export const WIDTH = CRATE.right - CRATE.left;
export const HEIGHT = CRATE.top - CRATE.bottom;
export const MIDDLE = new Vector3(
  (CRATE.left + CRATE.right) / 2,
  (CRATE.bottom + CRATE.top) / 2,
  (CRATE.back + CRATE.front) / 2,
);
export const WALL = 0.13;
export const FLOOR = 0.36;
export const DOOR = { x: MIDDLE.x, width: 1.02, height: 1.91, z: 1.28 };
export const DOOR_MIDDLE = FLOOR + 0.1 + DOOR.height / 2;
export const EYE_METERS = FLOOR + 1.5;
/** How far the deck in front of the crate reaches, and the ground at the foot of its steps. */
export const WAY = { deck: 2.18, ground: 2.75 } as const;
