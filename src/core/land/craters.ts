/**
 * Craters: where they are, how old, and how deep.
 *
 * One definition serves the ground that is really dug out (`Terrain`) and the shader
 * (`shaders/craters.ts`), which draws what the triangles are too coarse for, and all light and
 * shadow. Nothing is stored: each of the six sides of a cube around the planet has a stack of grids,
 * and a number drawn from the cell says whether a crater lies in it, where, how large, and how old.
 * So the same crater is found from orbit and from its rim.
 *
 * Lengths of a crater are in shares of its radius. A place is a direction from the planet's center.
 */

import { RandomStream } from '../random.ts';
import { PI, clamp, cos, exp, hypot, lerp, power, sin, smoothstep, squared } from '../math.ts';
import type { LandShape } from './shape.ts';
import type { Vector } from './terrain.ts';

/** How many grids lie over each other, and how much finer each one is than the one before. */
export const LAYERS = 20;
export const FINER = 1.5;
/** Cells along each side of the cube, for each layer. */
export const SIDES: readonly number[] = Array.from({ length: LAYERS }, (_, i) => {
  // Multiplied out, because half a cell more or less would lay every crater anew.
  let cells = 2;
  for (let k = 0; k < i; k += 1) cells *= FINER;
  return Math.round(cells);
});
/** Radius of the largest crater in a cell, in radii of the planet, times the number of cells. */
export const LARGEST = 0.3;
/** A crater changes the ground out to this many of its radii. It never leaves its cell. */
export const REACH = 1.7;
/** The most by which an outline that is not quite round stands out. */
export const BULGE = 1.065;
/** Bends the grid of a cube's side so that its cells are nearly alike on the planet. */
export const BEND = [0.7854, 0.2146] as const;

/**
 * The shape of a young crater: slope of its wall, height of its rim, and depth of its floor below
 * the plain. From rim to floor this is 0.19 of its width, and the wall stands at 30 degrees.
 */
export const SHAPE = { wall: 0.6, rim: 0.08, floor: 0.32 } as const;
/** Radius from which a crater on the Moon is flatter than a bowl, in meters of the picture. */
const FLATTER_ON_THE_MOON = 900;
const MOON_GRAVITY = 1.62;

/** Triangles of the ground grow with the distance from the town by this share, and start so small. */
export const MESH_GROWTH = (PI * 2) / 560;
export const MESH_LEAST = 2;
/** The mesh begins to have a crater, and has all of it, at so many of its triangles per radius. */
export const MESH_FROM = 1.8;
export const MESH_ALL = 3.2;

/** Radius from which a crater breaks rock below the dust, and from which it always does, in meters. */
export const ROCK_FROM = 12;
export const ROCK_ALL = 45;

/** Of the craters that overlap at one place, so many can wipe out smaller ones. */
export const MOST_AROUND = 8;

/**
 * Small craters gather, and large ones do not. What a large impact throws out falls in swarms, and
 * the land is of different ages. Cells in blocks of these sizes share how likely a crater is, times
 * from `least` to `most` (invented, so that squares of ground differ more than by chance).
 */
export const CROWDS = [
  { cells: 4, least: 0.2, most: 1.8 },
  { cells: 13, least: 0.3, most: 1.7 },
] as const;
/** Between these radii, craters go from the ways of small ones to those of large ones, in meters. */
export const SMALL_TO_LARGE = [150, 500] as const;
/** What is left of the height of the oldest craters: of small ones, and of large ones. */
export const WORN_LEAST = [0.1, 0.2] as const;
/**
 * The age of a small crater is a lot from 0 to 1, raised to this. On the Moon, craters 20 to 50 m in
 * radius are about 0.13 as deep as they are wide, worn ones less than 0.08, and new ones up to 0.2.
 */
export const MOSTLY_OLD = 0.7;

/** How many young craters may have rays. */
export const RAYS = 5;
/** A crater with rays is at most so old, and at least so wide, in radii of the planet. */
const RAYS_FADE = 0.09;
const RAYS_FROM = 0.011;

export interface Crater {
  direction: Vector;
  /** In meters. */
  radius: number;
  /** 0 is new, 1 has nearly been worn away. */
  age: number;
  /** 0 where people have filled it, 1 elsewhere. */
  kept: number;
  /** Turns its outline, which is never quite round. */
  turn: number;
}

/** Mixes three whole numbers into three that look like chance (Jarzynski and Olano 2020, pcg3d). */
export function scramble(x: number, y: number, z: number): [number, number, number] {
  let a = (Math.imul(x, 1664525) + 1013904223) >>> 0;
  let b = (Math.imul(y, 1664525) + 1013904223) >>> 0;
  let c = (Math.imul(z, 1664525) + 1013904223) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0;
  b = (b + Math.imul(c, a)) >>> 0;
  c = (c + Math.imul(a, b)) >>> 0;
  a = (a ^ (a >>> 16)) >>> 0;
  b = (b ^ (b >>> 16)) >>> 0;
  c = (c ^ (c >>> 16)) >>> 0;
  a = (a + Math.imul(b, c)) >>> 0;
  b = (b + Math.imul(c, a)) >>> 0;
  c = (c + Math.imul(a, b)) >>> 0;
  return [a, b, c];
}

/** Place on a side of the cube, from -1 to 1, for a slope from its middle. Undoes `BEND`. */
export function unbend(slope: number): number {
  let w = slope * (1.27 - 0.27 * slope * slope);
  for (let i = 0; i < 3; i += 1)
    w -= (w * (BEND[0] + BEND[1] * w * w) - slope) / (BEND[0] + 3 * BEND[1] * w * w);
  return w;
}

/** 0 for a crater that small impacts wear away in a short time, 1 for one that outlasts them. */
export function largeness(radius: number): number {
  return smoothstep(SMALL_TO_LARGE[0], SMALL_TO_LARGE[1], radius);
}

/**
 * Age of a crater, from 0 to 1, for a lot from 0 to 1. Slopes creep, and the time that this takes
 * grows with the square of the radius. So a large crater looks nearly as it did when it fell, and
 * most of the small ones are old: 1 in 7 of them has kept more than two thirds of its height.
 */
export function ageOf(lot: number, radius: number): number {
  return power(lot, lerp(MOSTLY_OLD, 1, largeness(radius)));
}

/** What wear leaves of the height of a crater. Without a radius, it is a large one. */
export function worn(age: number, radius = Infinity): number {
  const young = 1 - age;
  const least = lerp(WORN_LEAST[0], WORN_LEAST[1], largeness(radius));
  return least + (1 - least) * young * Math.sqrt(young);
}

/** How round the edge of its rim has become, as a share of its radius. */
export function rounded(age: number): number {
  return 0.03 + 0.35 * age;
}

let slopeThere = 0;

/**
 * Height of the ground in a crater, `r` radii from its middle, before `worn`. The wall is a cone with
 * a blunt tip, a floor cuts it off, and what was thrown out thins with the cube of the distance.
 * `wide` is 1 for craters so large that they caved in: the ground springs back to a peak in their
 * middle, and their wall slides down in steps. `lump` makes both uneven.
 */
export function profile(r: number, floor: number, round: number, wide = 0, lump = 1): number {
  const { wall, rim } = SHAPE;
  const root = Math.sqrt(r * r + 0.04);
  const cone = wall * (root - 1.0198) + rim;
  const onWall = clamp(0.5 + (0.5 * (cone + floor)) / 0.2, 0, 1);
  const inside = lerp(-floor, cone, onWall) + 0.2 * onWall * (1 - onWall);
  const insideSlope = (onWall * wall * r) / root;
  const s = Math.max(r, 0.3);
  const past = Math.max(s - 1, 0) / (REACH - 1);
  const ends = Math.max(1 - past * past, 0);
  const thin = rim / (s * s * s);
  const outside = thin * ends * ends;
  const outsideSlope = (-3 * outside) / s - (thin * ends * 4 * past) / (REACH - 1);
  const within = clamp(0.5 + (0.5 * (outside - inside)) / round, 0, 1);
  slopeThere = lerp(outsideSlope, insideSlope, within);
  const height = lerp(outside, inside, within) - round * within * (1 - within);
  if (wide <= 0) return height;
  const q = (r * lump) / 0.2;
  const peak = 0.45 * floor * wide * exp(-q * q);
  // Only parts of a wall slide, so no step runs all the way around.
  const slid = 0.01 * wide * smoothstep(0.9, 1.18, lump);
  const steps = slid * smoothstep(0.58, 0.72, r) * smoothstep(1, 0.92, r);
  const turn = 30 * r * lump;
  slopeThere += ((-2 * q * lump) / 0.2) * peak + steps * 30 * lump * cos(turn);
  return height + peak + steps * sin(turn);
}

/** Slope of `profile` at the place that it was last asked for. */
export function profileSlope(): number {
  return slopeThere;
}

/**
 * How much more or less likely a crater is in this part of the ground. Each cell looks up its block
 * from a place that chance has moved by up to a block, so that no edge of a block can be seen. The
 * number `sheet` is the one that stands beside the cell when it draws its `lots`.
 */
export function crowdAt(
  seed: readonly [number, number],
  column: number,
  row: number,
  sheet: number,
  lots: number,
): number {
  let crowd = 1;
  for (const [i, { cells, least, most }] of CROWDS.entries()) {
    const across = Math.floor((column + (((lots >>> 16) & 255) / 256) * cells) / cells);
    const along = Math.floor((row + ((lots >>> 24) / 256) * cells) / cells);
    const [lot] = scramble(across + seed[0], along + seed[1], sheet + 1024 * (i + 1));
    crowd *= lerp(least, most, (lot & 65535) / 65536);
  }
  return crowd;
}

/** The most that `CROWDS` can make of a share. */
const MOST_CROWDED = CROWDS.reduce((product, { most }) => product * most, 1);

/** With a smaller share than this, a planet has a handful of craters that nobody would ever find. */
const FEW = 0.002;

/** Everything that the shader needs to find the same craters. */
export interface CraterNumbers {
  /** Share of the cells with a crater, for large and for small ones, and the smallest radius. */
  shares: [large: number, small: number, smallest: number];
  /** Radius from which craters are flatter, in meters, and how full of sand they are. */
  flatter: number;
  filled: number;
  seed: [number, number];
}

/** Craters that the air of a planet lets through, and what its gravity makes of them. */
export function craterNumbers(look: LandShape): CraterNumbers {
  const random = new RandomStream(look.key, 'craters', 5);
  const { pits } = look.grain;
  const craters = look.craters < FEW ? 0 : look.craters;
  return {
    // Without air, the ground holds as many as it can: a new one wipes out an old one. Where there
    // is some air, wind and dust have buried many of the old ones.
    shares: [
      craters * (lerp(0.36, 0.6, pits) + 0.3 * smoothstep(0.6, 1, pits)),
      craters * (0.6 * pits + 0.3 * smoothstep(0.6, 1, pits)),
      look.smallestCrater / 2,
    ],
    flatter: FLATTER_ON_THE_MOON * (MOON_GRAVITY / look.gravity),
    filled: 0.55 * (1 - pits),
    seed: [random.integer(0, 65535), random.integer(0, 65535)],
  };
}

/** Depth of the floor of a new crater below the plain. Wide ones cave in and end up flatter. */
export function floorOf(radius: number, { flatter, filled }: CraterNumbers): number {
  return SHAPE.floor * (1 - filled) * Math.min(1, power(flatter / radius, 0.7));
}

/** More than any layer has along a side. */
const MOST_CELLS = 8192;
/** How many cells are remembered. */
const KEPT = 4096;

export class Craters {
  readonly numbers: CraterNumbers;
  /** How much craters shape the land, from 0 where air stops small ones to 1 on a world like the Moon. */
  readonly share: number;
  private readonly planet: number;
  private readonly most: number[];
  private town: Vector | null = null;
  private fills = true;
  // Set by `look` and `around`, which run half a million times for one world.
  private face = 0;
  private u = 0;
  private v = 0;
  private r = 0;
  private bulge = 0;
  // The larger craters that reach a place: how much they cover, and the time since they fell.
  private readonly covers = new Float64Array(MOST_AROUND);
  private readonly since = new Float64Array(MOST_AROUND);
  // The craters that were asked for last, by their cells.
  private readonly keptKeys = new Float64Array(KEPT).fill(-1);
  private readonly keptCraters: (Crater | null)[] = [];

  constructor(look: LandShape) {
    this.numbers = craterNumbers(look);
    this.planet = look.radius;
    this.share = look.craters * smoothstep(0.6, 1, look.grain.pits);
    this.most = SIDES.map((side) => (LARGEST * look.radius) / side);
  }

  /**
   * From now on, people live here. They have filled the small craters around them, unless they only
   * stand there and look.
   */
  settle(town: Vector, fills = true): void {
    this.town = town;
    this.fills = fills;
    this.keptKeys.fill(-1);
  }

  /** Share of the cells with a crater, for craters of a radius in meters. */
  private shareOf(radius: number): number {
    const [large, small, smallest] = this.numbers.shares;
    return (
      lerp(small, large, smoothstep(40, 400, radius)) *
      smoothstep(smallest * 0.8, smallest * 1.6, radius)
    );
  }

  /** The crater of a cell, or null. `face` counts the sides of the cube: x, y, z, and then -x. */
  at(layer: number, face: number, column: number, row: number): Crater | null {
    const { seed } = this.numbers;
    const side = SIDES[layer]!;
    const [a, b, c] = scramble(column + seed[0], row + seed[1], face + 6 * layer);
    const most = this.most[layer]!;
    const share = this.shareOf(most);
    const lot = (c & 65535) / 65536;
    const large = largeness(most);
    if (lot >= share * lerp(MOST_CROWDED, 1, large)) return null;
    if (large < 1 && lot >= share * lerp(crowdAt(seed, column, row, face + 6 * layer, c), 1, large))
      return null;
    // Twice as small means four times as many.
    const radius = most / Math.sqrt(1 + ((b & 65535) / 65536) * (FINER * FINER - 1));
    const middle = (at: number): number => ((at + 0.5) / side) * 2 - 1;
    const u = middle(column);
    const v = middle(row);
    const [p, q] = BEND;
    const x = u * (p + q * u * u);
    const y = v * (p + q * v * v);
    const far = 1 + x * x + y * y;
    // How far it can be from the middle of its cell without reaching over the border.
    const room = (stretch: number, own: number): number => {
      // Near the corners of the cube, cells lean. What counts is the way straight across.
      const width = ((2 / side) * stretch * this.planet) / Math.sqrt((1 + own * own) * far);
      return Math.max(0, 0.5 - (REACH * BULGE * radius) / width);
    };
    const place = (from: number, chance: number, free: number): number => {
      const w = from + (((chance / 65536) * 2 - 1) * free * 2) / side;
      return w * (p + q * w * w);
    };
    const cx = place(u, a & 65535, room(p + 3 * q * u * u, x));
    const cy = place(v, a >>> 16, room(p + 3 * q * v * v, y));
    const sign = face < 3 ? 1 : -1;
    const length = Math.sqrt(1 + cx * cx + cy * cy);
    const own: Vector = [cx / length, cy / length, sign / length];
    const axis = face % 3;
    const direction: Vector =
      axis === 0 ? [own[2], own[0], own[1]] : axis === 1 ? [own[1], own[2], own[0]] : own;
    return {
      direction,
      radius,
      age: ageOf((b >>> 16) / 65536, radius),
      kept: this.keptOf(direction, radius, ((c >>> 16) & 255) / 256),
      turn: (c >>> 24) / 256,
    };
  }

  /**
   * People looked for level ground, filled what a few machines can fill, and left the rest. So the
   * small craters thin out toward the town. Nobody fills a hole half a kilometer wide.
   */
  private keptOf(direction: Vector, radius: number, chance: number): number {
    const { town } = this;
    if (!town) return 1;
    const dx = direction[0] - town[0];
    const dy = direction[1] - town[1];
    const dz = direction[2] - town[2];
    const away = Math.sqrt(dx * dx + dy * dy + dz * dz) * this.planet - 1.3 * radius;
    const filled = this.fills ? 1.05 * (1 - smoothstep(TOWN_FILLS[0], TOWN_FILLS[1], away)) : 0;
    const kept = Math.max(smoothstep(filled - 0.05, filled, chance), smoothstep(200, 300, radius));
    // Where people walk and build, only craters are left that the mesh has in full.
    const step = Math.max((away + 1.3 * radius) * MESH_GROWTH, MESH_LEAST);
    return (
      kept *
      Math.max(
        smoothstep(WALKED[0], WALKED[1], away),
        smoothstep(MESH_ALL * 0.8, MESH_ALL, radius / step),
      )
    );
  }

  /**
   * The youngest of the large craters. What they threw out is still bright, because rays and dust
   * from space have had no time to darken it. Where there is air, wind has long covered it.
   */
  withRays(): Crater[] {
    if (this.numbers.filled > 0.05) return [];
    const found: Crater[] = [];
    for (let layer = 0; this.most[layer]! > RAYS_FROM * this.planet; layer += 1)
      for (let face = 0; face < 6; face += 1)
        for (let i = 0; i < squared(SIDES[layer]!); i += 1) {
          const crater = this.at(layer, face, i % SIDES[layer]!, Math.floor(i / SIDES[layer]!));
          if (crater && crater.age < RAYS_FADE && crater.radius > RAYS_FROM * this.planet)
            found.push(crater);
        }
    return found.sort((a, b) => b.radius - a.radius).slice(0, RAYS);
  }

  /**
   * Height that craters add to the ground, in meters. Before anybody has settled, `spacing` is the
   * distance between two samples. Afterward the distance from the town decides, so that everything
   * that stands on the ground meets the same ground, and the shader knows what is left for it.
   */
  heightAt(d: Vector, spacing: number): number {
    const { town, planet, numbers } = this;
    if (numbers.shares[0] <= 0) return 0;
    let step = spacing;
    if (town) {
      const away = hypot(d[0] - town[0], d[1] - town[1], d[2] - town[2]);
      step = Math.max(Math.min(away, 1.3) * planet * MESH_GROWTH, MESH_LEAST);
    }
    if (this.most[0]! < MESH_FROM * step) return 0;

    this.look(d);
    let height = 0;
    let around = 0;
    for (let layer = 0; layer < LAYERS; layer += 1) {
      if (this.most[layer]! < MESH_FROM * step) break;
      const crater = this.around(layer, d);
      if (!crater) continue;
      const { radius, age, kept } = crater;
      const { r, bulge } = this;
      const inMesh = smoothstep(MESH_FROM, MESH_ALL, radius / step);
      // An old crater under a young one is gone. A young one in an old one is a hole in a hole.
      const fell = age * radius;
      let left = kept;
      for (let i = 0; i < around; i += 1)
        left *= 1 - this.covers[i]! * smoothstep(1, 1.5, fell / this.since[i]!);
      if (left > 0 && inMesh > 0 && r < REACH)
        height +=
          radius *
          worn(age, radius) *
          left *
          inMesh *
          profile(
            r,
            floorOf(radius, numbers),
            rounded(age),
            smoothstep(1.1, 2.4, radius / numbers.flatter) * (1 - age),
            1 + 4 * bulge,
          );
      if (around < MOST_AROUND) {
        this.covers[around] = kept * smoothstep(REACH, 1, r);
        this.since[around] = Math.max(fell, 1e-3);
        around += 1;
      }
    }
    return height;
  }

  /**
   * How many blocks of rock lie at a place because of craters, from 0 to 1, and how wide the larger
   * ones are, in meters. An impact breaks rock only where it goes through the dust. The blocks lie
   * thickest on the rim, fewer farther out, and some have rolled to the foot of the wall. With time
   * small impacts grind them to dust, so only young craters have any.
   */
  blocksAt(d: Vector): { likely: number; meters: number } {
    const most = { likely: 0, meters: 0 };
    if (this.numbers.shares[0] <= 0) return most;
    this.look(d);
    for (let layer = 0; this.most[layer]! > ROCK_FROM; layer += 1) {
      const crater = this.around(layer, d);
      if (!crater) continue;
      const { radius, age, kept } = crater;
      const { r } = this;
      const lies = r > 1 ? squared(smoothstep(REACH, 1, r)) : 0.6 * smoothstep(0.8, 0.4, r);
      const likely =
        0.5 * kept * squared(1 - age) * (1 - age) * smoothstep(ROCK_FROM, ROCK_ALL, radius) * lies;
      if (likely > most.likely) {
        most.likely = likely;
        most.meters = Math.min(4, 0.1 * power(2 * radius, 2 / 3));
      }
    }
    return most;
  }

  /** Whether a crater of any size that is drawn reaches the ground within so many meters of a place. */
  reaches(d: Vector, meters: number): boolean {
    const { town, planet, most } = this;
    const [large, , smallest] = this.numbers.shares;
    if (large <= 0) return false;
    // Two directions across, to look around the place.
    const flat = hypot(d[0], d[2]);
    const [ax, az] = flat > 0.01 ? [d[2] / flat, -d[0] / flat] : [1, 0];
    const b: Vector = [d[1] * az, d[2] * ax - d[0] * az, -d[1] * ax];
    const far = town
      ? hypot(d[0] - town[0], d[1] - town[1], d[2] - town[2]) * planet + meters
      : Infinity;
    for (let layer = 0; layer < LAYERS && most[layer]! >= smallest * 0.8; layer += 1) {
      const radius = most[layer]!;
      // People have filled those of this size around their town. See `keptOf`.
      const isWalked = radius < MESH_ALL * 0.8 * MESH_LEAST && far + radius < WALKED[0];
      if (isWalked || (this.fills && radius < 200 && far + radius < TOWN_FILLS[0])) continue;
      const around = meters + REACH * BULGE * radius;
      // No cell is narrower than about 0.6 of what it would be on a plane.
      const step = (0.5 * planet) / SIDES[layer]!;
      const steps = Math.ceil(meters / step);
      for (let i = -steps; i <= steps; i += 1)
        for (let k = -steps; k <= steps; k += 1) {
          const [u, v] = [(i * meters) / (steps * planet), (k * meters) / (steps * planet)];
          const near: Vector = [
            d[0] + ax * u + b[0] * v,
            d[1] + b[1] * v,
            d[2] + az * u + b[2] * v,
          ];
          this.look(near);
          const side = SIDES[layer]!;
          const column = Math.min(Math.floor(this.u * side), side - 1);
          const crater = this.at(
            layer,
            this.face,
            column,
            Math.min(Math.floor(this.v * side), side - 1),
          );
          if (!crater || crater.kept <= 0) continue;
          const { direction: c } = crater;
          if (hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]) * planet < around) return true;
        }
    }
    return false;
  }

  /** Whether a place lies in a hole that is more than half a meter deep, or on its rim. */
  isHollow(d: Vector): boolean {
    if (this.numbers.shares[0] <= 0) return false;
    this.look(d);
    for (let layer = 0; this.most[layer]! > MESH_FROM * MESH_LEAST; layer += 1) {
      const crater = this.around(layer, d);
      if (!crater || this.r > 1.15) continue;
      const { radius, age, kept } = crater;
      // Large ones are land of their own, and only their slope counts.
      const deep = radius * floorOf(radius, this.numbers) * worn(age, radius) * kept;
      if (radius < 150 && deep > 0.5) return true;
    }
    return false;
  }

  /** The side of the cube over a place, and where on it the place is, for `around`. */
  private look(d: Vector): void {
    const [ax, ay, az] = [Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])];
    const axis = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
    // Seen along the axis of its side, the place has two coordinates across and one ahead.
    const px = axis === 0 ? d[1] : axis === 1 ? d[2] : d[0];
    const py = axis === 0 ? d[2] : axis === 1 ? d[0] : d[1];
    const ahead = axis === 0 ? d[0] : axis === 1 ? d[1] : d[2];
    this.face = axis + (ahead < 0 ? 3 : 0);
    this.u = unbend(px / Math.abs(ahead)) * 0.5 + 0.5;
    this.v = unbend(py / Math.abs(ahead)) * 0.5 + 0.5;
  }

  /** The crater of one grid that reaches the place given to `look`. Leaves its distance in `r`. */
  private around(layer: number, d: Vector): Crater | null {
    const side = SIDES[layer]!;
    const column = Math.min(Math.floor(this.u * side), side - 1);
    const row = Math.min(Math.floor(this.v * side), side - 1);
    const key = ((layer * 6 + this.face) * MOST_CELLS + column) * MOST_CELLS + row;
    const slot = (layer * 977 + this.face * 389 + column * 31 + row) % KEPT;
    // Whoever looks around asks for the same few craters again and again.
    if (this.keptKeys[slot] !== key) {
      this.keptKeys[slot] = key;
      this.keptCraters[slot] = this.at(layer, this.face, column, row);
    }
    const crater = this.keptCraters[slot]!;
    if (!crater) return null;
    const { direction, radius, turn } = crater;
    const x = (d[0] - direction[0]) * this.planet;
    const y = (d[1] - direction[1]) * this.planet;
    const z = (d[2] - direction[2]) * this.planet;
    const away = Math.sqrt(x * x + y * y + z * z);
    if (away > REACH * BULGE * radius) return null;
    const axis = this.face % 3;
    this.bulge = outline(
      axis === 0 ? y : axis === 1 ? z : x,
      axis === 0 ? z : axis === 1 ? x : y,
      turn,
    );
    this.r = away / (radius * (1 + this.bulge));
    return crater;
  }
}

/** Between these distances from the middle of a town, small craters begin to appear, in meters. */
export const TOWN_FILLS = [120, 420] as const;
/** So far from the middle of a town, people level even the smallest holes, in meters. */
export const WALKED = [340, 460] as const;

/** How far the outline of a crater stands out from a circle at one place around it, as a share. */
export function outline(x: number, y: number, turn: number): number {
  const angle = turn * PI * 2;
  const c = cos(angle);
  const s = sin(angle);
  const r2 = x * x + y * y + 1e-6;
  const two = ((x * x - y * y) * c + 2 * x * y * s) / r2;
  const three = (x * (x * x - 3 * y * y) * s + y * (3 * x * x - y * y) * c) / (r2 * Math.sqrt(r2));
  return 0.035 * two + 0.03 * three;
}
