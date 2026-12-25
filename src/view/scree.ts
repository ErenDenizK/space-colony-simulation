/**
 * Blocks of rock that have fallen from the walls around a town and lie on the slope below them.
 *
 * They are part of the ground, in its mesh and its shader, so they share its light and its shadows,
 * and thousands of them cost little. A drawn stone would look like a dash at the low angle from
 * which people see a plain. Blocks between the houses belong to the town, which clears them away.
 */

import { RandomStream } from '../core/random.ts';
import {
  BOULDER_VARIANTS,
  restOn,
  rockForm,
  rockNormal,
  type Rest,
  type RockForm,
} from './objects/rock-form.ts';
import { directionFromSite, type SiteFrame, type Terrain } from './terrain.ts';

/** One fallen block. Around the eye, a finer body takes its place. See `near-stones.ts`. */
export interface FallenBlock extends Rest {
  x: number;
  z: number;
  /** How large it is in meters. Its form has a width of about 1. */
  size: number;
  variant: number;
  /** From 0 to 1. Decides which layer of rock it comes from. */
  chance: number;
}

export interface Scree {
  /**
   * `BLOCK_CORNERS` for each block. The height is above the ground below its middle, because only
   * the finished mesh knows where it draws that ground.
   */
  positions: number[];
  /** One normal for each corner, from -1 to 1. */
  normals: number[];
  /** For each corner, the chance of its block. */
  shades: number[];
  /** For each corner, how high it is above the foot of its block, as a share of its size. */
  above: number[];
  /** For each corner, how much craters add to the height of the ground there, in meters. */
  holes: number[];
  /** Corners of all triangles, and where the blocks of each part of the circle begin. */
  indices: number[];
  starts: number[];
  blocks: FallenBlock[];
}

/** Where blocks are bodies, in meters from the town. Closer in, the town places its own. */
const FROM = 420;
export const FARTHEST_BLOCK = 2600;
/** Parts of the circle that are drawn or left out together, and how finely each is looked at. */
const PARTS = 12;
const TURNS = 18;
const RINGS = 60;
/** The most blocks around one town. Where more would lie, all grounds get their share. */
const MOST = 5000;
/** Blocks wider than a meter on 1000 square meters of a heap of nothing else. */
const DENSITY = 60;
/** How much rarer blocks of twice the width are, as a power of the width. */
const RARER = 2.1;
/** A block has to look at least this wide, in radians. Smaller ones are a color of the ground. */
const LEAST_ANGLE = 0.0015;
/** Rings of corners from the top of a block down into the ground, and corners in each of them. */
const DOWN = [0.62, 1.15, 1.7, 2.5];
const SIDES = 6;
/** Corners of one block. */
export const BLOCK_CORNERS = 1 + DOWN.length * SIDES;

export function layScree(terrain: Terrain, frame: SiteFrame): Scree {
  const scree: Scree = {
    positions: [],
    normals: [],
    shades: [],
    above: [],
    holes: [],
    indices: [],
    starts: [],
    blocks: [],
  };
  const at = (angle: number, r: number) =>
    directionFromSite(frame, Math.sin(angle) * r, 0, Math.cos(angle) * r);
  const radius = (ring: number): number => FROM * Math.pow(FARTHEST_BLOCK / FROM, ring / RINGS);
  const turn = (Math.PI * 2) / (PARTS * TURNS);

  // How many blocks each small piece of ground should have.
  const wanted: { ring: number; side: number; count: number; least: number }[] = [];
  let all = 0;
  for (let side = 0; side < PARTS * TURNS; side += 1)
    for (let ring = 0; ring < RINGS; ring += 1) {
      const r = radius(ring + 0.5);
      const { likely, meters } = terrain.blocksAt(at((side + 0.5) * turn, r));
      if (likely < 0.02) continue;
      const least = r * LEAST_ANGLE;
      const area = turn * r * (radius(ring + 1) - radius(ring));
      const count = (area / 1000) * DENSITY * likely * Math.pow(meters / least, RARER);
      wanted.push({ ring, side, count, least });
      all += count;
    }

  const share = Math.min(1, MOST / Math.max(all, 1));
  const random = new RandomStream(terrain.look.key, 'scree');
  let part = 0;
  scree.starts.push(0);
  for (const { ring, side, count, least } of wanted) {
    while (part < Math.floor(side / TURNS)) {
      part += 1;
      scree.starts.push(scree.indices.length);
    }
    for (let i = count * share; i > 0; i -= 1) {
      if (i < 1 && !random.chance(i)) break;
      const angle = (side + random.uniform()) * turn;
      const r = radius(ring + random.uniform());
      const wide = Math.min(11, least * Math.pow(1 - random.uniform(), -1 / RARER));
      // A block that falls on a wall rolls on until it reaches the heap below.
      const spacing = r * 0.012;
      const { height, crater } = terrain.sample(at(angle, r), spacing);
      const out = terrain.sample(at(angle, r + spacing), spacing).height - height;
      const aside = terrain.sample(at(angle + 0.012, r), spacing).height - height;
      const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
      const rest = restOn(
        [(out * sin + aside * cos) / spacing, (out * cos - aside * sin) / spacing],
        random,
      );
      if (!rest) continue;
      const [x, z] = [sin * r, cos * r];
      const block = {
        ...rest,
        x,
        z,
        size: wide,
        variant: random.integer(0, BOULDER_VARIANTS - 1),
        // As exact as the mesh stores it, so that its body gets the same color.
        chance: random.integer(0, 255) / 255,
      };
      scree.blocks.push(block);
      addBlock(scree, block);
      while (scree.holes.length < scree.shades.length) scree.holes.push(crater);
    }
  }
  return scree;
}

/** Corners of each form around the origin, as x, y, and z, and their normals. */
const plain = new Map<RockForm, { places: Point[]; normals: Point[] }>();
type Point = readonly [x: number, y: number, z: number];

function plainOf(variant: number): { places: Point[]; normals: Point[] } {
  const form = rockForm(variant);
  const known = plain.get(form);
  if (known) return known;
  const angles = [
    [0, 0] as const,
    ...DOWN.flatMap((down, ring) =>
      Array.from(
        { length: SIDES },
        (_, i) => [down, ((i + 0.5 * (ring % 2)) / SIDES) * Math.PI * 2] as const,
      ),
    ),
  ];
  const made = {
    places: angles.map(([a, b]) => form(a, b)),
    normals: angles.map(([a, b]) => {
      const n = rockNormal(form, a, b);
      const length = Math.hypot(...n) || 1;
      return [n[0] / length, n[1] / length, n[2] / length] as const;
    }),
  };
  plain.set(form, made);
  return made;
}

/** Adds a block with few corners. */
function addBlock(scree: Scree, block: FallenBlock): void {
  const { size, deep, heading, roll, chance } = block;
  const [sinH, cosH, sinR, cosR] = [
    Math.sin(heading),
    Math.cos(heading),
    Math.sin(roll),
    Math.cos(roll),
  ];
  // First around its own axis ahead, then around the upright one, as for a `Placement`.
  const turned = ([px, py, pz]: Point): Point => {
    const [ax, ay] = [px * cosR - py * sinR, px * sinR + py * cosR];
    return [ax * cosH + pz * sinH, ay, pz * cosH - ax * sinH];
  };
  const first = scree.positions.length / 3;
  const { places, normals } = plainOf(block.variant);
  places.forEach((place, i) => {
    const at = turned(place);
    scree.positions.push(block.x + at[0] * size, (at[1] - deep) * size, block.z + at[2] * size);
    scree.normals.push(...turned(normals[i]!));
    scree.shades.push(chance);
    scree.above.push(at[1] - deep);
  });
  const corner = (ring: number, i: number): number =>
    ring < 0 ? first : first + 1 + ring * SIDES + (i % SIDES);
  for (let ring = 0; ring < DOWN.length; ring += 1)
    for (let i = 0; i < SIDES; i += 1) {
      // Every other ring is turned by half a step.
      const shift = ring % 2 === 0 ? 0 : 1;
      if (ring === 0) scree.indices.push(corner(-1, 0), corner(0, i + 1), corner(0, i));
      else
        scree.indices.push(
          ...[corner(ring - 1, i), corner(ring - 1, i + 1), corner(ring, i + 1 - shift)],
          ...[corner(ring - 1, i + shift), corner(ring, i + 1), corner(ring, i)],
        );
    }
}
