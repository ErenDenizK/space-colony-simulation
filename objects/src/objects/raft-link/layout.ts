/** Where a bridge and its joints touch the two rafts, and how each variant has aged. */
import { Color, Vector3 } from 'three';
import { blend, PALETTE, shade } from '../../kit/palette';
import { RAFT, SEA, type SeaPlace } from '../../kit/sea';

/**
 * Heights above the still water and distances from the middle of the gap, in meters. Raft A lies
 * toward -z and raft B toward +z.
 */
export const GAP = {
  deck: RAFT.deck,
  /** The beam: its top, its underside, its outer face, and its inner face. */
  beam: RAFT.deck + RAFT.beam.top,
  under: RAFT.deck + RAFT.beam.bottom,
  face: RAFT.gap / 2,
  inner: RAFT.gap / 2 + RAFT.beam.depth,
  /** The line on which the rail stands, and the posts of the gate. */
  rail: RAFT.gap / 2 - RAFT.rail.z,
  post: RAFT.gate.half,
  /** The pipe that carries the side of a raft: its middle and its radius. */
  pipe: { y: RAFT.deck + RAFT.pipe.y, z: RAFT.gap / 2 - RAFT.pipe.z, radius: RAFT.pipe.radius },
} as const;

/** People step on the bridge at this height. The page lets them walk at 2.32 m. */
export const FLOOR = 2.335;
/** A joint lies on each side of the bridge, this far from its middle. */
export const JOINT = { x: 8.6, y: 1.2 } as const;

/** Between two rafts, the wind blows along the lane more than across it. */
export const LANE: SeaPlace = { water: 0, windward: new Vector3(0.8, 0, 0.6), spray: 0.45 };

/** Fat from the sea, dark with worn steel. */
export const GREASE = shade(blend(PALETTE.webbing, PALETTE.fitting, 0.7), 0.62);
/** The arms and sleeves were the legs of the ship, and still wear its paint. */
export const SHIP_PAINT = blend(PALETTE.shell, PALETTE.steel, 0.25);
/** Steel that slides stays bare under its grease. */
export const BARE = shade(blend(PALETTE.steel, PALETTE.shellInside, 0.3), 1.05);

/** White hydroxide, into which cast magnesium turns where steel touches it in salt water. */
export const EATEN = shade(blend(SEA.chalk, PALETTE.linen, 0.6), 1.12);

/** Fresh metal where a casting broke. The sea has not touched it yet. */
export const BROKEN = shade(blend(SEA.magnesium, PALETTE.linen, 0.8), 1.25);

export interface Age {
  rope: Color;
  board: Color;
  /** Boards that somebody replaced with split bamboo, by their number from raft A. */
  bamboo: readonly number[];
  /** The side on which the sleeve has cracked and is wound with rope from end to end. */
  wound?: -1 | 1;
  /** How far the metal around the pins is eaten away, from 0 to 1. Brackets die of it. */
  eaten: number;
  /** Cloth where hands or posts wear the ropes. */
  cloth: boolean;
  /** Where somebody leaves the pot of grease. */
  pot: boolean;
  /** Turns of rope around each sleeve. */
  turns: number;
}

export const AGES: readonly [Age, Age, Age, Age] = [
  {
    rope: SEA.rope,
    board: shade(blend(SEA.board, PALETTE.ballast, 0.34), 1.12),
    bamboo: [],
    eaten: 0,
    cloth: false,
    pot: true,
    turns: 4,
  },
  {
    rope: blend(SEA.rope, SEA.oldRope, 0.45),
    board: shade(blend(SEA.board, PALETTE.steel, 0.2), 0.95),
    bamboo: [3, 4],
    eaten: 0.45,
    cloth: true,
    pot: false,
    turns: 5,
  },
  {
    rope: SEA.oldRope,
    board: shade(blend(SEA.board, PALETTE.steel, 0.42), 0.85),
    bamboo: [],
    wound: 1,
    eaten: 1,
    cloth: true,
    pot: false,
    turns: 5,
  },
  {
    rope: blend(SEA.rope, SEA.oldRope, 0.7),
    board: shade(blend(SEA.board, PALETTE.steel, 0.3), 0.85),
    bamboo: [2],
    eaten: 0.8,
    cloth: true,
    pot: false,
    turns: 5,
  },
];
