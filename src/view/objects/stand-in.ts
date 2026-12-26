/** Plain shapes made on the page itself, for things that have no design yet. */

import type { Point, Stand } from './manifest.ts';
import type { ObjectMesh, ObjectModel } from './model.ts';

/** A window with a lamp of its own behind it. */
export interface StandInWindow {
  /** Middle of the glass, in the object's own space, in meters. */
  center: Point;
  /** Direction the window faces, as an angle around y. 0 looks along +z. */
  heading: number;
  width: number;
  height: number;
  /** Position of the lamp behind the window. */
  lamp: Point;
}

export interface StandIn {
  mesh: ObjectMesh;
  width: number;
  depth: number;
  height: number;
  windows: readonly StandInWindow[];
  stands?: readonly Stand[];
  /** Row of the window whose lamp hangs outdoors and shines on the thing itself. */
  outside?: number;
}

export function modelOf(standIn: StandIn): ObjectModel {
  const { mesh, width, depth, height, windows, stands = [], outside = null } = standIn;
  return {
    width,
    depth,
    height,
    levels: [{ error: 0, mesh, request: () => {} }],
    lamps: windows.map(({ lamp }, room) => ({ at: lamp, room })),
    windows: windows.map(({ center, heading, width: w, height: h }, room) => ({
      center,
      heading,
      width: w,
      height: h,
      room,
    })),
    stands,
    outside,
    hosted: false,
    joints: null,
    door: null,
  };
}
