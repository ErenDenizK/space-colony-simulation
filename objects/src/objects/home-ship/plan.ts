/**
 * The sizes of the ship, and which parts of it stand where.
 *
 * The ship is a cloak hung from a mast. What people sleep in is quilted cloth, held by air and by
 * straps that run up to the masthead. The mast stands plumb at its back, and the cloth sweeps away
 * from it, wide where it meets the ship and narrow at the top, so that wind finds little to push up
 * there. The roofs of the houses have the same sweep, lying down.
 *
 * Everything is in meters, y is up, and the front with the ramp faces +z. This file has no imports,
 * so that the simulation's side can use it as it is.
 */

/** Direction from the mast to the middle of the cloak, in plan. */
export const BELLY = { x: 0.9073, z: 0.4205 };
/** The same as an angle around y, with 0 toward +z. */
export const BELLY_ANGLE = Math.atan2(BELLY.x, BELLY.z);
/** Angle at which the mast stands, seen from the middle of the cloak. */
export const MAST_ANGLE = BELLY_ANGLE - Math.PI;
/** From the middle of the mast to the cloth. */
export const MAST_GAP = 0.55;

/**
 * Radius of the cloak at heights from the foot of the upper cabins. All cloaks are pieces of this
 * one line, so whatever stands on each other fits.
 */
const LINE: readonly (readonly [height: number, radius: number])[] = [
  [-8.7, 6.3],
  [-7.7, 6.0],
  [-5.4, 5.42],
  [-2.7, 4.8],
  [0, 4.3],
  [2.65, 3.95],
  [5.3, 3.68],
  [7.9, 3.3],
  [9.1, 2.45],
  [10.2, 1.4],
  [10.9, 0.85],
];

/** Radius of the cloak at a height from the foot of the upper cabins. */
export function radiusAt(height: number): number {
  let i = 0;
  while (i < LINE.length - 2 && height > LINE[i + 1]![0]) i += 1;
  const [[y0, r0], [y1, r1]] = [LINE[i]!, LINE[i + 1]!];
  const [before, after] = [LINE[Math.max(0, i - 1)]!, LINE[Math.min(LINE.length - 1, i + 2)]!];
  const step = y1 - y0;
  const rise0 = ((r1 - before[1]) / (y1 - before[0])) * step;
  const rise1 = ((after[1] - r0) / (after[0] - y0)) * step;
  const t = Math.min(1, Math.max(0, (height - y0) / step));
  return (
    r0 * (2 * t ** 3 - 3 * t * t + 1) +
    rise0 * (t ** 3 - 2 * t * t + t) +
    r1 * (3 * t * t - 2 * t ** 3) +
    rise1 * (t ** 3 - t * t)
  );
}

/** Distance between two floors. */
export const PITCH_METERS = 2.65;
/** What the quilt, its frame, and the lining take from the radius. */
export const WALL_METERS = 0.38;
/** Radius of the well in the middle, with the stairs and the pipes. */
export const WELL_METERS = 1.05;
/** People in one cabin. When a house is ready, a cabin moves out. */
export const CABIN_PEOPLE = 5;
/** Below this, somebody who lives in a room for months begins to suffer. */
export const AIR_PER_PERSON = 10;

/** One deck of a cloak. */
export interface Deck {
  /** Its floor, from the foot of its cloak. */
  floor: number;
  /** Clear height below the next floor. */
  height: number;
  /** Cabins on it. 0 is a room for everybody. */
  cabins: number;
}

export interface Cloak {
  /** Its foot on the line of the cloak. */
  from: number;
  /** Its upper edge on that line. */
  to: number;
  /** Cushions around it. */
  lobes: number;
  decks: readonly Deck[];
}

const deck = (floor: number, cabins: number): Deck => ({ floor, height: 2.38, cabins });

/** The cabins that every ship is made of. Each piece has eight, one for each of its lamps. */
export const CLOAKS = {
  /** Two decks with four cabins each. */
  wide: { from: -5.4, to: 0, lobes: 28, decks: [deck(0.12, 4), deck(0.12 + PITCH_METERS, 4)] },
  /** Three decks, and the drinking water in the point above them, so that it runs by itself. */
  narrow: {
    from: 0,
    to: 10.9,
    lobes: 20,
    decks: [deck(0.12, 3), deck(0.12 + PITCH_METERS, 3), deck(0.12 + PITCH_METERS * 2, 2)],
  },
} as const satisfies Record<string, Cloak>;
export type CloakName = keyof typeof CLOAKS;
export const cloakHeight = ({ from, to }: Cloak): number => to - from;

/** The room for everybody, with the kitchen, below the cabins. */
export const COMMON = {
  /** Its foot is the ring that the whole cloak hangs on. */
  from: -8.55,
  to: -5.4,
  lobes: 32,
  decks: [{ floor: 0.12, height: 2.82, cabins: 0 }],
} as const satisfies Cloak;

/** The hold of the ship for 80: a hard crate on four legs. */
export const HOLD = {
  width: 9.4,
  depth: 9.4,
  bottom: 1.15,
  top: 6.2,
  floor: 1.4,
  radius: 0.9,
  /** The wide door. Its leaf is the ramp, so both have one size. */
  door: { x: -1.25, width: 4.2, height: 4.2, radius: 0.5 },
  /** Where people walk in and out. */
  lock: { x: 2.55, width: 1.02, height: 1.96 },
  /** How far the wall with both doors stands behind the front lip. */
  set: 0.4,
} as const;
/** The stair at the door that people use. */
export const STAIR = { landing: 1.25, treads: 7, run: 0.27, width: 1.2 } as const;
/** Middle of the mast of the ship for 80, and its top. */
export const MAST = { x: -5.2, z: -2.41, top: 28.3 } as const;
/**
 * Where ropes leave the masthead, from the middle of its top: across, up, and toward the cloak. The
 * jib and the arm hold them clear of the cloth and of its windows.
 */
export const JIB = { across: -0.2, up: 1.3, out: 5.4 } as const;
export const ARM = { across: -1.8, up: -0.2, out: 0.25 } as const;
/** Height of the ring that the cloak hangs from. */
export const RING_METERS = 6.55;
/** Four tanks beside the hold. Each has its engine below it and its leg on the outside. */
export const PODS = { x: 5.54, z: 3.75, radius: 0.76, bottom: 1.75, top: 6.05 } as const;
/** Where the feet stand. */
export const FEET = { x: 8.5, z: 7.1 } as const;
