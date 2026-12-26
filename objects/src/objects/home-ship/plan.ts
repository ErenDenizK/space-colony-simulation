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

const deck = (floor: number, cabins: number, height = 2.38): Deck => ({ floor, height, cabins });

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

/** Rooms for everybody, with the kitchen, below the cabins. The ring at their foot carries all. */
export const COMMONS = {
  /** Below the wide cabins. */
  large: { from: -8.55, to: -5.4, lobes: 32, decks: [deck(0.12, 0, 2.82)] },
  /** Below the narrow ones. */
  small: { from: -3.1, to: 0, lobes: 24, decks: [deck(0.12, 0, 2.76)] },
} as const satisfies Record<string, Cloak>;
export type CommonName = keyof typeof COMMONS;

/** The whole cloak of the ship for 12: one room for all, and three cabins above it. */
export const TENT = {
  from: 2.65,
  to: 10.9,
  lobes: 18,
  decks: [deck(0.12, 0), deck(0.12 + PITCH_METERS, 3)],
} as const satisfies Cloak;

export interface HoldPlan {
  width: number;
  depth: number;
  bottom: number;
  top: number;
  floor: number;
  radius: number;
  /** The wide door. Its leaf is the ramp, so both have one size. */
  door: { x: number; width: number; height: number; radius: number };
  /** Where people walk in and out, unless they do that elsewhere. */
  lock: { x: number; width: number; height: number } | null;
  /** How far the wall with the doors stands behind the front lip. */
  set: number;
}

/** The hard crates that hold what a colony begins with. All measures but the width are the same. */
export const HOLD = {
  width: 9.4,
  depth: 9.4,
  bottom: 1.15,
  top: 6.2,
  floor: 1.4,
  radius: 0.9,
  door: { x: -1.25, width: 4.2, height: 4.2, radius: 0.5 },
  lock: { x: 2.55, width: 1.02, height: 1.96 },
  set: 0.4,
} as const satisfies HoldPlan;
export const NARROW_HOLD = {
  ...HOLD,
  width: 6.5,
  door: { ...HOLD.door, x: 0.3 },
  lock: null,
} as const satisfies HoldPlan;
/** The stair at the door that people use. */
export const STAIR = { landing: 1.25, treads: 7, run: 0.27, width: 1.2 } as const;
/**
 * Where ropes leave the masthead, from the middle of its top: across, up, and toward the cloak. The
 * jib and the arm hold them clear of the cloth and of its windows.
 */
export const JIB = { across: -0.2, up: 1.3, out: 5.4 } as const;
export const ARM = { across: -1.8, up: -0.2, out: 0.25 } as const;
export const POD_RADIUS = 0.76;

/** Height of the ring of a cloak that stands on the ground. Its floor is that of a hold. */
export const LOW_RING_METERS = HOLD.floor - 0.12;

/** One mast with its cloak. */
export interface TowerPlace {
  /** Middle of the mast. */
  x: number;
  z: number;
  /** Top of the mast. */
  top: number;
  /** Height of the ring at the foot of the cloak. */
  ring: number;
  common: CommonName;
  /** Pieces with cabins on the common room, from below. */
  cloaks: readonly CloakName[];
}

export interface ShipPlan {
  /** Middle of the hold. A ship without one carries its load below its umbrella. */
  hold: { x: number } | null;
  towers: readonly TowerPlace[];
}

/** Height of the mast above the point of its cloak. */
const HEAD_METERS = 2.3;

function tower(
  [x, z]: readonly [number, number],
  ring: number,
  common: CommonName,
  cloaks: readonly CloakName[],
): TowerPlace {
  const tall = [COMMONS[common], ...cloaks.map((name) => CLOAKS[name])];
  const top = tall.reduce((sum, cloak) => sum + cloakHeight(cloak), ring + HEAD_METERS);
  return { x, z, top, ring, common, cloaks };
}

const TALL = tower([-5.2, -2.41], 6.55, 'large', ['wide', 'narrow']);

/**
 * How the ship grows. What a crew needs more is not a wider room but one more mast, and where the
 * cloak stands gives each ship its own outline: for 12 it is the ship, for 36 it stands beside the
 * hold as a house beside its crate, for 80 on it, and for 200 two lower ones lean against that.
 */
export const SHIPS = {
  12: {
    hold: null,
    towers: [
      { x: -4.083, z: -1.892, top: 11.85, ring: LOW_RING_METERS, common: 'small', cloaks: [] },
    ],
  },
  36: { hold: { x: -4.6 }, towers: [tower([-0.75, -1], LOW_RING_METERS, 'small', ['narrow'])] },
  80: { hold: { x: 0 }, towers: [TALL] },
  200: {
    hold: { x: 0 },
    towers: [
      TALL,
      tower([9.185, -3.88], LOW_RING_METERS, 'large', ['wide', 'narrow']),
      tower([23.27, -1.29], LOW_RING_METERS, 'small', ['narrow']),
    ],
  },
} as const satisfies Record<number, ShipPlan>;
export type ShipSize = keyof typeof SHIPS;
export const SHIP_SIZES: readonly ShipSize[] = [12, 36, 80, 200];

/** Air for one deck, in cubic meters: what is between the well and the lining. */
function airOf({ from, decks }: Cloak): number {
  let air = 0;
  for (const { floor, height } of decks) {
    const steps = 12;
    for (let i = 0; i < steps; i += 1) {
      const radius = radiusAt(from + floor + ((i + 0.5) / steps) * height) - WALL_METERS;
      air += (Math.PI * (radius ** 2 - WELL_METERS ** 2) * height) / steps;
    }
  }
  return air;
}

/** People that a ship has beds for. */
export function bedsOf(size: ShipSize): number {
  if (size === 12) return 12;
  const cabins = SHIPS[size].towers.flatMap(({ cloaks }) =>
    cloaks.flatMap((name) => CLOAKS[name].decks.map((one) => one.cabins)),
  );
  return cabins.reduce((sum, count) => sum + count, 0) * CABIN_PEOPLE;
}

/** Air in the rooms that people live in, in cubic meters. The hold is not one of them. */
export function airIn(size: ShipSize): number {
  if (size === 12) return airOf(TENT);
  return SHIPS[size].towers.reduce(
    (sum, { common, cloaks }) =>
      sum + airOf(COMMONS[common]) + cloaks.reduce((more, name) => more + airOf(CLOAKS[name]), 0),
    0,
  );
}

/** The smallest ship with a bed for everybody, or the largest one. */
export const shipFor = (people: number): ShipSize =>
  SHIP_SIZES.find((size) => bedsOf(size) >= people) ?? 200;

/** Where the room with the load stands along x. It was drawn for the ship for 80. */
export function cargoAside(size: ShipSize): number {
  const { hold } = SHIPS[size];
  if (!hold || size !== 36) return 0;
  return hold.x + NARROW_HOLD.door.x - HOLD.door.x;
}

export interface LoadingPlace {
  /** Middle of the way for the load: where it leaves the floor, and where it reaches the ground. */
  from: Place;
  to: Place;
  /** Where crates are put down first, clear of the ramp, of the stair, and of the legs. */
  crates: readonly Place[];
}
type Place = readonly [x: number, y: number, z: number];

/** Where people work who unload a ship, in its own space. */
export function loadingOf(size: ShipSize): LoadingPlace {
  if (size === 12)
    // Its load has stood on the ground since the landing, below the umbrella behind the door.
    return {
      from: [5.4, 0, -2],
      to: [7.9, 0, -2],
      crates: [
        [9.6, 0, -1.2],
        [9.6, 0, -3],
        [11.3, 0, -2],
      ],
    };
  const [front, x] = [
    HOLD.depth / 2,
    size === 36 ? SHIPS[36].hold.x + NARROW_HOLD.door.x : HOLD.door.x,
  ];
  const reach = Math.sqrt(HOLD.door.height ** 2 - HOLD.floor ** 2);
  const foot = front + reach + 0.1;
  return {
    from: [x, HOLD.floor, front],
    to: [x, 0, foot],
    crates: [
      [x - 1.1, 0, foot + 1.9],
      [x - 3, 0, foot + 1.4],
      [x - 2.2, 0, foot + 3.5],
    ],
  };
}

/** One object that a ship is made of, and where it stands in the space of the whole. */
export interface ShipPart {
  id: string;
  at: Place;
}

/** Steps from a full hold to an empty one, and of the load that stands below the smallest ship. */
export const CARGO_STEPS = 6;
export const YARD_STEPS = 4;

/**
 * All objects of a ship. `unloaded` goes from 0 to 1. Every one of them faces the same way, and each
 * keeps its place when the load goes or when the cloth has been patched.
 */
export function shipParts(
  size: ShipSize,
  { unloaded = 0, worn = false }: { unloaded?: number; worn?: boolean } = {},
): ShipPart[] {
  const cloth = (id: string): string => (worn ? `${id}-worn` : id);
  const step = (steps: number): number =>
    Math.round(Math.min(1, Math.max(0, unloaded)) * (steps - 1));
  const parts: ShipPart[] =
    size === 200
      ? [80, 'wings'].map((name) => ({ id: cloth(`home-ship-${name}`), at: [0, 0, 0] }))
      : [{ id: cloth(`home-ship-${size}`), at: [0, 0, 0] }];
  for (const { x, z, ring, common, cloaks } of SHIPS[size].towers) {
    let foot = ring + cloakHeight(COMMONS[common]);
    for (const name of cloaks) {
      parts.push({ id: cloth(`home-ship-${name}`), at: [x, foot, z] });
      foot += cloakHeight(CLOAKS[name]);
    }
  }
  if (size !== 12)
    parts.push({
      id: `home-ship-hold-${step(CARGO_STEPS)}`,
      at: [cargoAside(size), HOLD.floor, 0],
    });
  else if (step(YARD_STEPS) < YARD_STEPS - 1)
    parts.push({ id: `home-ship-yard-${step(YARD_STEPS)}`, at: [0, 0, 0] });
  return parts;
}
