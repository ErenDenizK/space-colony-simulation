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
  /** Where the homes stand, the oldest first. */
  homes: readonly { x: number; z: number }[];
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
 * The street among the oldest homes. Later homes go to the ends of the rows and beside them, but
 * never into this street, so an eye above it is not built in while the town grows.
 */
const STREET = {
  /** So many of the oldest homes say where it runs. */
  homes: 12,
  /** How far it may turn away from the view of the lookout, in degrees, and in what steps. */
  turn: 40,
  step: 2,
  /** Homes so close to its edge stand along it, in meters. */
  row: 12,
  /** Less than this is a gap between neighbors, and more than this a square, in meters. */
  narrow: 12,
  wide: 30,
  /** A street needs so many homes on each side. */
  least: 3,
};
/** Height of the picture above the street of a young town, in a window of this shape. */
const CLOSE = { size: 52, half: 46, aspect: 1.6 };
/**
 * The eye hangs back and a little to the left, in shares of that height. So the roof of the nearest
 * home fills the lower left corner, and the street runs from there into the picture.
 */
const ASIDE = { left: 0.07, back: 0.2 };

interface Street {
  /** Degrees clockwise from the view of the lookout. */
  turn: number;
  /** A spot in its middle, halfway between the first home and the last. */
  x: number;
  z: number;
}

/** Looks for the widest gap that runs away from the eye with homes on both sides. */
export function streetOf({ heading, homes }: Outlook): Street | null {
  const oldest = homes.slice(0, STREET.homes);
  let best = 0;
  let street: Street | null = null;
  for (let turn = -STREET.turn; turn <= STREET.turn; turn += STREET.step) {
    const angle = heading - (turn * Math.PI) / 180;
    const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
    const right = oldest.map(({ x, z }) => z * sin - x * cos).sort((a, b) => a - b);
    const ahead = oldest.map(({ x, z }) => x * sin + z * cos);
    const far = (Math.min(...ahead) + Math.max(...ahead)) / 2;
    for (let i = 1; i < right.length; i++) {
      const [from, to] = [right[i - 1]!, right[i]!];
      const near = right.filter((at) => at <= from && at >= from - STREET.row).length;
      const beyond = right.filter((at) => at >= to && at <= to + STREET.row).length;
      const lined = Math.min(near, beyond);
      const worth = Math.min(to - from, STREET.wide) * lined;
      if (to - from < STREET.narrow || lined < STREET.least || worth <= best) continue;
      best = worth;
      const middle = (from + to) / 2;
      street = { turn, x: far * sin - middle * cos, z: far * cos + middle * sin };
    }
  }
  return street;
}

/**
 * The lookout of a town already faces the windows, the last light, and the sea if there is one. The
 * post looks nearly the same way, down the oldest street, so that its homes stand large on both
 * sides. As the town spreads, the eye moves back along the street. Without a street, it looks at
 * the middle of the homes from farther back.
 */
export function postOf(outlook: Outlook | null, aspect: number): Post {
  const { heading, x, z, half } = outlook ?? { heading: Math.PI, x: 0, z: 0, half: 0 };
  const compass = 180 - (heading * 180) / Math.PI;
  const tall = Math.min(1, aspect);
  const street = outlook && streetOf(outlook);
  if (street) {
    const spread = Math.sqrt(Math.max(1, half / CLOSE.half));
    const wide = CLOSE.size * spread * Math.max(1, CLOSE.aspect / aspect);
    const size = Math.min(SIZES.most / tall, wide);
    const angle = heading - (street.turn * Math.PI) / 180;
    const [left, back] = [ASIDE.left * size, ASIDE.back * size];
    return {
      x: street.x + Math.cos(angle) * left - Math.sin(angle) * back,
      z: street.z - Math.sin(angle) * left - Math.cos(angle) * back,
      size,
      heading: (compass + street.turn) % 360,
      lean: LEAN,
    };
  }
  // The size is a height, and the homes have to fit into the width.
  const size = (2 * half * ROOM) / aspect;
  return {
    x,
    z,
    size: Math.min(SIZES.most / tall, Math.max(SIZES.least, size)),
    heading: (compass % 360) + 0,
    lean: LEAN,
  };
}
