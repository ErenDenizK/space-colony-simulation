/**
 * The one interface between the picture and the things that stand in it.
 *
 * An object is a function that returns an `ObjectModel`. The picture places
 * copies of it, lights its windows, and shades it like everything else. To
 * replace a stand-in, change its entry in `src/view/objects/catalog.ts`.
 * `docs/objects.md` describes the interface for designers.
 */

import type { BufferGeometry } from 'three';

/** How a surface responds to light. Stored per vertex, so one model needs one draw call. */
export const FINISH = {
  /** Painted or bare solid surface. */
  solid: 0,
  /** Soil banked against a wall. It takes the color of the planet's ground. */
  soil: 1,
  /** Inside a room. It is lit by the lamp of its window slot. */
  room: 2,
  /** Glows when its window slot is lit, such as a small porthole or a door lamp. */
  lamp: 3,
  /** Thin skin that light shines through, such as a greenhouse cover. */
  membrane: 4,
  /** Bare rock. It takes the colors of the planet's layered walls. */
  rock: 5,
} as const;
export type Finish = (typeof FINISH)[keyof typeof FINISH];

/** A window that can be lit on its own. One lit window means one person awake. */
export interface WindowSlot {
  /** Middle of the glass, in the object's own space, in meters. */
  center: readonly [number, number, number];
  /** Direction the window faces, as an angle around y. 0 looks along +z. */
  heading: number;
  width: number;
  height: number;
  /** Position of the lamp behind the window. */
  lamp: readonly [number, number, number];
}

/** A place for someone in a room, in the space of the house. */
export interface Stand {
  /** On the floor below them, also when they sit. */
  at: readonly [number, number, number];
  /** Direction they face, as an angle around y. */
  heading: number;
  seated: boolean;
}

export interface ObjectModel {
  /**
   * Meters, y up, origin on the ground in the middle, front toward +z.
   * Attributes: `position`, `normal`, `paint` (linear color and finish), and
   * `trait` (gloss, window slot, height above the ground where soil stops
   * sticking, and the radius of a thin bar, or 0). From afar, thin bars keep the
   * width of a pixel and turn faint, so that they do not break into dashes.
   */
  geometry: BufferGeometry;
  /** Space on the ground, in meters. */
  width: number;
  depth: number;
  height: number;
  windows: readonly WindowSlot[];
  /** For the things in a room: where its people stand or sit, the most visible place first. */
  stands?: readonly Stand[];
  /** For things that stand inside a lit room, such as a person: the lamp in their own space. */
  lamp?: readonly [number, number, number];
}

/** Most windows that one model can light separately. */
export const MAX_WINDOW_SLOTS = 8;
