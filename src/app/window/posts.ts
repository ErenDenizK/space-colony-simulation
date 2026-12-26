/** Where the eye of the small window stands, like a camera on a tripod. */

import type { ColonyState } from '../../core/colony/types.ts';
import type { PlanetFacts } from '../../core/planet/physics.ts';

/** A place for a free eye, as `ColonyCamera.place` takes it. */
export interface Post {
  /** The spot of the ground in the middle of the picture, in meters east and south of the town. */
  x: number;
  z: number;
  /** Height of the picture there, in meters. */
  size: number;
  /** Degrees clockwise from north. */
  heading: number;
  /** Degrees by which it looks down more steeply than usual. */
  lean: number;
}

export function postOf(state: ColonyState, facts: PlanetFacts): Post {
  void state;
  void facts;
  return { x: 0, z: 0, size: 120, heading: 0, lean: 0 };
}
