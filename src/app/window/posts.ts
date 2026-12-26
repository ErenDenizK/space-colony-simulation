/** Where the eye of the small window stands, like a camera on a tripod. */

/** The town as its lookout shows it. See `ColonyView.outlook`. */
export interface Outlook {
  /** Direction of the view, as an angle around y. */
  heading: number;
  /** Middle of the homes, in meters. */
  x: number;
  z: number;
  /** How far the homes reach to each side of it, in meters. */
  half: number;
}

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

/** Heights of the picture between which a post may lie, in meters. A tall window may go higher. */
const SIZES = { least: 70, most: 190 };
/** Room around the homes, so that a town can grow in the picture. */
const ROOM = 1.25;
/**
 * The eye stands high enough to see one street behind the other, and low enough for a strip of sky.
 * From above, a town is a map, and there is neither weather nor distance.
 */
const LEAN = -27;

/**
 * The lookout of a town already faces the windows, the last light, and the sea if there is one. The
 * post looks the same way from higher up and farther back.
 */
export function postOf(outlook: Outlook | null, aspect: number): Post {
  const { heading, x, z, half } = outlook ?? { heading: Math.PI, x: 0, z: 0, half: 0 };
  // The size is a height, and the homes have to fit into the width.
  const size = (2 * half * ROOM) / aspect;
  return {
    x,
    z,
    size: Math.min(SIZES.most / Math.min(1, aspect), Math.max(SIZES.least, size)),
    heading: ((180 - (heading * 180) / Math.PI) % 360) + 0,
    lean: LEAN,
  };
}
